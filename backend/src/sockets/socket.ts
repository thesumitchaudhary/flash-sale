import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../config/env.js";
import type { ProductSnapshot } from "../modules/product/product.repository.js";

export type ReservationEventPayload = {
  id: string;
  userId: string;
  productId: string;
  status: "ACTIVE" | "CONFIRMED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
};

export type OrderEventPayload = {
  id: string;
  reservationId: string;
  userId: string;
  productId: string;
  amount: number;
  createdAt: string;
};

let io: Server | null = null;

export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.frontendOrigins,
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    socket.emit("connection:ready", { connected: true });
  });

  return io;
}

export function getIo(): Server | null {
  return io;
}

export function emitStockUpdated(product: ProductSnapshot): void {
  io?.emit("stock:updated", product);
}

export function emitReservationCreated(
  reservation: ReservationEventPayload,
): void {
  io?.emit("reservation:created", reservation);
}

export function emitReservationExpired(
  reservation: ReservationEventPayload,
): void {
  io?.emit("reservation:expired", reservation);
}

export function emitOrderConfirmed(order: OrderEventPayload): void {
  io?.emit("order:confirmed", order);
}

export async function closeSocket(): Promise<void> {
  if (!io) {
    return;
  }

  await io.close();
  io = null;
}
