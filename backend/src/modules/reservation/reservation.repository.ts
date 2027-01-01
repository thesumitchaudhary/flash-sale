import prisma from "../../config/database.js";
import type { Reservation } from "../../generated/prisma/client.js";
import type { DbClient } from "../../types/db.js";

export const reservationRepository = {
  findById(id: string, db: DbClient = prisma) {
    return db.reservation.findUnique({
      where: { id },
      include: { order: true, product: true },
    });
  },

  findActiveByUserId(userId: string, db: DbClient = prisma) {
    return db.reservation.findFirst({
      where: { userId, status: "ACTIVE" },
      include: { order: true },
    });
  },

  findLatestByUserId(userId: string, db: DbClient = prisma) {
    return db.reservation.findFirst({
      where: { userId },
      include: { order: true },
      orderBy: { createdAt: "desc" },
    });
  },

  findActive(db: DbClient = prisma) {
    return db.reservation.findMany({
      where: { status: "ACTIVE" },
    });
  },

  async dbNow(db: DbClient): Promise<Date> {
    const rows = await db.$queryRaw<Array<{ now: Date }>>`SELECT NOW() AS now`;
    const now = rows[0]?.now;
    if (!now) {
      throw new Error("Failed to read PostgreSQL clock");
    }
    return now;
  },

  async computeExpiry(db: DbClient, ttlSeconds: number): Promise<Date> {
    const rows = await db.$queryRaw<Array<{ expires_at: Date }>>`
      SELECT NOW() + (${ttlSeconds} * INTERVAL '1 second') AS expires_at
    `;
    const expiresAt = rows[0]?.expires_at;
    if (!expiresAt) {
      throw new Error("Failed to compute reservation expiry");
    }
    return expiresAt;
  },

  async lockById(db: DbClient, id: string): Promise<Reservation | null> {
    const rows = await db.$queryRaw<Reservation[]>`
      SELECT *
      FROM "Reservation"
      WHERE id = ${id}
      FOR UPDATE
    `;
    return rows[0] ?? null;
  },

  async lockActiveByUserId(
    db: DbClient,
    userId: string,
  ): Promise<Reservation | null> {
    const rows = await db.$queryRaw<Reservation[]>`
      SELECT *
      FROM "Reservation"
      WHERE "userId" = ${userId}
        AND status = 'ACTIVE'
      FOR UPDATE
    `;
    return rows[0] ?? null;
  },

  async findOverdueActive(db: DbClient = prisma): Promise<Reservation[]> {
    return db.$queryRaw<Reservation[]>`
      SELECT *
      FROM "Reservation"
      WHERE status = 'ACTIVE'
        AND "expiresAt" <= NOW()
      ORDER BY "expiresAt" ASC
    `;
  },

  create(
    db: DbClient,
    data: {
      userId: string;
      productId: string;
      expiresAt: Date;
    },
  ) {
    return db.reservation.create({
      data: {
        userId: data.userId,
        productId: data.productId,
        expiresAt: data.expiresAt,
        status: "ACTIVE",
      },
    });
  },

  async markExpired(db: DbClient, id: string): Promise<Reservation | null> {
    const rows = await db.$queryRaw<Reservation[]>`
      UPDATE "Reservation"
      SET
        status = 'EXPIRED',
        "updatedAt" = NOW()
      WHERE id = ${id}
        AND status = 'ACTIVE'
        AND "expiresAt" <= NOW()
      RETURNING *
    `;
    return rows[0] ?? null;
  },

  async markConfirmed(db: DbClient, id: string): Promise<Reservation | null> {
    const rows = await db.$queryRaw<Reservation[]>`
      UPDATE "Reservation"
      SET
        status = 'CONFIRMED',
        "updatedAt" = NOW()
      WHERE id = ${id}
        AND status = 'ACTIVE'
        AND "expiresAt" > NOW()
      RETURNING *
    `;
    return rows[0] ?? null;
  },
};
