import prisma from "../../config/database.js";
import type { Product } from "../../generated/prisma/client.js";
import type { DbClient } from "../../types/db.js";

export type ProductSnapshot = {
  id: string;
  name: string;
  price: number;
  totalStock: number;
  availableStock: number;
  reservedStock: number;
  soldStock: number;
  updatedAt: string;
};

function toPrice(price: Product["price"]): number {
  return Number(price);
}

export const productRepository = {
  findAll(db: DbClient = prisma) {
    return db.product.findMany({
      orderBy: { createdAt: "asc" },
    });
  },

  findById(id: string, db: DbClient = prisma) {
    return db.product.findUnique({
      where: { id },
    });
  },

  async lockById(db: DbClient, id: string): Promise<Product | null> {
    const rows = await db.$queryRaw<Product[]>`
      SELECT *
      FROM "Product"
      WHERE id = ${id}
      FOR UPDATE
    `;
    return rows[0] ?? null;
  },

  async decrementAvailable(db: DbClient, id: string): Promise<Product | null> {
    const rows = await db.$queryRaw<Product[]>`
      UPDATE "Product"
      SET
        "availableStock" = "availableStock" - 1,
        "updatedAt" = NOW()
      WHERE id = ${id}
        AND "availableStock" > 0
      RETURNING *
    `;
    return rows[0] ?? null;
  },

  async incrementAvailable(db: DbClient, id: string): Promise<Product | null> {
    const rows = await db.$queryRaw<Product[]>`
      UPDATE "Product"
      SET
        "availableStock" = "availableStock" + 1,
        "updatedAt" = NOW()
      WHERE id = ${id}
        AND "availableStock" < "totalStock"
      RETURNING *
    `;
    return rows[0] ?? null;
  },

  async getSnapshot(
    id: string,
    db: DbClient = prisma,
  ): Promise<ProductSnapshot | null> {
    const product = await db.product.findUnique({
      where: { id },
    });

    if (!product) {
      return null;
    }

    const [reservedStock, soldStock] = await Promise.all([
      db.reservation.count({
        where: { productId: id, status: "ACTIVE" },
      }),
      db.reservation.count({
        where: { productId: id, status: "CONFIRMED" },
      }),
    ]);

    return {
      id: product.id,
      name: product.name,
      price: toPrice(product.price),
      totalStock: product.totalStock,
      availableStock: product.availableStock,
      reservedStock,
      soldStock,
      updatedAt: product.updatedAt.toISOString(),
    };
  },
};
