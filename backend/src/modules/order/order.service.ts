import prisma from "../../config/database.js";
import { Prisma } from "../../generated/prisma/client.js";
import {
  emitOrderConfirmed,
  emitReservationExpired,
  emitStockUpdated,
} from "../../sockets/socket.js";
import { AppError } from "../../utils/AppError.js";
import { productRepository } from "../product/product.repository.js";
import { toReservationPayload } from "../reservation/reservation.mapper.js";
import { reservationRepository } from "../reservation/reservation.repository.js";
import { userRepository } from "../user/user.repository.js";
import { orderRepository } from "./order.repository.js";

function toOrderPayload(order: {
  id: string;
  reservationId: string;
  amount: Prisma.Decimal | number;
  createdAt: Date;
  userId: string;
  productId: string;
}) {
  return {
    id: order.id,
    reservationId: order.reservationId,
    userId: order.userId,
    productId: order.productId,
    amount: Number(order.amount),
    createdAt: order.createdAt.toISOString(),
  };
}

export const orderService = {
  async payReservation(reservationId: string, userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    const result = await prisma.$transaction(async (tx) => {
      const reservation = await reservationRepository.lockById(
        tx,
        reservationId,
      );

      if (!reservation) {
        throw new AppError(
          404,
          "RESERVATION_NOT_FOUND",
          "Reservation not found",
        );
      }

      if (reservation.userId !== userId) {
        throw new AppError(
          403,
          "RESERVATION_FORBIDDEN",
          "Reservation does not belong to this user",
        );
      }

      const product = await productRepository.lockById(
        tx,
        reservation.productId,
      );
      if (!product) {
        throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
      }

      if (reservation.status === "CONFIRMED") {
        const existing = await orderRepository.findByReservationId(
          reservationId,
          tx,
        );
        if (!existing) {
          throw new AppError(
            409,
            "ORDER_MISSING",
            "Confirmed reservation is missing an order",
          );
        }

        const snapshot = await productRepository.getSnapshot(
          reservation.productId,
          tx,
        );

        return {
          type: "paid" as const,
          alreadyPaid: true,
          order: toOrderPayload({
            ...existing,
            userId: reservation.userId,
            productId: reservation.productId,
          }),
          reservation: toReservationPayload({
            ...reservation,
            status: "CONFIRMED",
          }),
          product: snapshot,
        };
      }

      const now = await reservationRepository.dbNow(tx);
      const isExpired =
        reservation.status === "EXPIRED" || reservation.expiresAt <= now;

      if (isExpired) {
        if (reservation.status === "ACTIVE") {
          const expired = await reservationRepository.markExpired(
            tx,
            reservation.id,
          );
          if (expired) {
            const restored = await productRepository.incrementAvailable(
              tx,
              reservation.productId,
            );
            if (!restored) {
              throw new Error(
                "Failed to restore stock for expired reservation",
              );
            }
          }
        }

        const snapshot = await productRepository.getSnapshot(
          reservation.productId,
          tx,
        );
        const latest = await reservationRepository.lockById(tx, reservation.id);

        return {
          type: "expired" as const,
          reservation: latest
            ? toReservationPayload(latest)
            : toReservationPayload({ ...reservation, status: "EXPIRED" }),
          product: snapshot,
        };
      }

      const confirmed = await reservationRepository.markConfirmed(
        tx,
        reservation.id,
      );
      if (!confirmed) {
        throw new AppError(
          409,
          "RESERVATION_NOT_PAYABLE",
          "Reservation could not be confirmed",
        );
      }

      const order = await orderRepository.create(tx, {
        reservationId: reservation.id,
        amount: Number(product.price),
      });

      const snapshot = await productRepository.getSnapshot(
        reservation.productId,
        tx,
      );

      return {
        type: "paid" as const,
        alreadyPaid: false,
        order: toOrderPayload({
          ...order,
          userId: reservation.userId,
          productId: reservation.productId,
        }),
        reservation: toReservationPayload(confirmed),
        product: snapshot,
      };
    });

    if (result.type === "expired") {
      emitReservationExpired(result.reservation);
      if (result.product) {
        emitStockUpdated(result.product);
      }
      throw new AppError(409, "RESERVATION_EXPIRED", "Reservation has expired");
    }

    if (!result.alreadyPaid) {
      emitOrderConfirmed(result.order);
      if (result.product) {
        emitStockUpdated(result.product);
      }
    }

    return {
      order: result.order,
      reservation: result.reservation,
      product: result.product,
      alreadyPaid: result.alreadyPaid,
    };
  },
};
