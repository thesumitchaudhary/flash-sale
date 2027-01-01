import prisma from "../../config/database.js";
import type { DbClient } from "../../types/db.js";

export const orderRepository = {
  findByReservationId(reservationId: string, db: DbClient = prisma) {
    return db.order.findUnique({
      where: { reservationId },
    });
  },

  create(
    db: DbClient,
    data: {
      reservationId: string;
      amount: number;
    },
  ) {
    return db.order.create({
      data: {
        reservationId: data.reservationId,
        amount: data.amount,
      },
    });
  },
};
