import type { Reservation } from "../../generated/prisma/client.js";
import type { ReservationEventPayload } from "../../sockets/socket.js";

export function toReservationPayload(
  reservation: Reservation,
): ReservationEventPayload {
  return {
    id: reservation.id,
    userId: reservation.userId,
    productId: reservation.productId,
    status: reservation.status,
    expiresAt: reservation.expiresAt.toISOString(),
    createdAt: reservation.createdAt.toISOString(),
  };
}
