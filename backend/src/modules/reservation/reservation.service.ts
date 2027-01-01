import prisma from "../../config/database.js";
import { env } from "../../config/env.js";
import { Prisma } from "../../generated/prisma/client.js";
import { scheduleReservationExpiration } from "../../queues/reservation.queue.js";
import {
  emitReservationCreated,
  emitReservationExpired,
  emitStockUpdated,
} from "../../sockets/socket.js";
import type { DbClient } from "../../types/db.js";
import { AppError } from "../../utils/AppError.js";
import { productRepository } from "../product/product.repository.js";
import { userRepository } from "../user/user.repository.js";
import { toReservationPayload } from "./reservation.mapper.js";
import { reservationRepository } from "./reservation.repository.js";

type ExpireResult = {
  expired: boolean;
  reservationId: string;
  productId: string;
};

async function expireLockedReservation(
  tx: DbClient,
  reservationId: string,
  productId: string,
): Promise<ExpireResult> {
  await productRepository.lockById(tx, productId);
  const expired = await reservationRepository.markExpired(tx, reservationId);

  if (!expired) {
    return { expired: false, reservationId, productId };
  }

  const restored = await productRepository.incrementAvailable(tx, productId);
  if (!restored) {
    throw new Error("Failed to restore stock for expired reservation");
  }

  return { expired: true, reservationId, productId };
}

async function publishExpiration(result: ExpireResult): Promise<void> {
  if (!result.expired) {
    return;
  }

  const reservation = await reservationRepository.findById(
    result.reservationId,
  );
  const product = await productRepository.getSnapshot(result.productId);

  if (reservation) {
    emitReservationExpired(toReservationPayload(reservation));
  }
  if (product) {
    emitStockUpdated(product);
  }
}

export const reservationService = {
  async createReservation(userId: string, productId: string) {
    const [user, product] = await Promise.all([
      userRepository.findById(userId),
      productRepository.findById(productId),
    ]);

    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }
    if (!product) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
    }

    let expiredDuringCreate: ExpireResult | null = null;

    try {
      const created = await prisma.$transaction(async (tx) => {
        const existing = await reservationRepository.lockActiveByUserId(
          tx,
          userId,
        );

        if (existing) {
          const now = await reservationRepository.dbNow(tx);
          if (existing.expiresAt > now) {
            throw new AppError(
              409,
              "ACTIVE_RESERVATION_EXISTS",
              "User already has an active reservation",
            );
          }

          expiredDuringCreate = await expireLockedReservation(
            tx,
            existing.id,
            existing.productId,
          );
        }

        const lockedProduct = await productRepository.lockById(tx, productId);
        if (!lockedProduct) {
          throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
        }

        const decremented = await productRepository.decrementAvailable(
          tx,
          productId,
        );
        if (!decremented) {
          throw new AppError(409, "SOLD_OUT", "Product is sold out");
        }

        const expiresAt = await reservationRepository.computeExpiry(
          tx,
          env.reservationTtlSeconds,
        );

        const reservation = await reservationRepository.create(tx, {
          userId,
          productId,
          expiresAt,
        });

        const snapshot = await productRepository.getSnapshot(productId, tx);
        if (!snapshot) {
          throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
        }

        return { reservation, product: snapshot };
      });

      if (expiredDuringCreate) {
        await publishExpiration(expiredDuringCreate);
      }

      try {
        await scheduleReservationExpiration(
          created.reservation.id,
          created.reservation.expiresAt,
        );
      } catch (error) {
        console.error(
          "Reservation committed but expiration job scheduling failed:",
          error,
        );
      }

      emitReservationCreated(toReservationPayload(created.reservation));
      emitStockUpdated(created.product);

      return {
        reservation: toReservationPayload(created.reservation),
        product: created.product,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          409,
          "ACTIVE_RESERVATION_EXISTS",
          "User already has an active reservation",
        );
      }
      throw error;
    }
  },

  async getUserReservation(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    const active = await reservationRepository.findActiveByUserId(userId);
    if (active) {
      const nowRows = await prisma.$queryRaw<Array<{ now: Date }>>`
        SELECT NOW() AS now
      `;
      const now = nowRows[0]?.now ?? new Date();

      if (active.expiresAt <= now) {
        await this.expireReservation(active.id);
      } else {
        return {
          reservation: toReservationPayload(active),
          order: active.order
            ? {
                id: active.order.id,
                reservationId: active.order.reservationId,
                amount: Number(active.order.amount),
                createdAt: active.order.createdAt.toISOString(),
              }
            : null,
        };
      }
    }

    const latest = await reservationRepository.findLatestByUserId(userId);
    if (!latest) {
      return { reservation: null, order: null };
    }

    return {
      reservation: toReservationPayload(latest),
      order: latest.order
        ? {
            id: latest.order.id,
            reservationId: latest.order.reservationId,
            amount: Number(latest.order.amount),
            createdAt: latest.order.createdAt.toISOString(),
          }
        : null,
    };
  },

  async expireReservation(reservationId: string): Promise<boolean> {
    const result = await prisma.$transaction(async (tx) => {
      const reservation = await reservationRepository.lockById(
        tx,
        reservationId,
      );

      if (!reservation) {
        return { expired: false, reservationId, productId: "", missing: true };
      }

      if (reservation.status !== "ACTIVE") {
        return {
          expired: false,
          reservationId,
          productId: reservation.productId,
          missing: false,
        };
      }

      const expireResult = await expireLockedReservation(
        tx,
        reservation.id,
        reservation.productId,
      );

      return { ...expireResult, missing: false };
    });

    if (result.missing) {
      return false;
    }

    if (!result.expired) {
      const current = await reservationRepository.findById(reservationId);
      if (current?.status === "ACTIVE") {
        const nowRows = await prisma.$queryRaw<Array<{ now: Date }>>`
          SELECT NOW() AS now
        `;
        const now = nowRows[0]?.now ?? new Date();
        if (current.expiresAt > now) {
          throw new Error("Reservation is not yet expired");
        }
      }
      return false;
    }

    await publishExpiration(result);
    return true;
  },
};
