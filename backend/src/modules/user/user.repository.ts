import prisma from "../../config/database.js";
import type { DbClient } from "../../types/db.js";

export const userRepository = {
  findAll(db: DbClient = prisma) {
    return db.user.findMany({
      orderBy: { id: "asc" },
    });
  },

  findById(id: string, db: DbClient = prisma) {
    return db.user.findUnique({
      where: { id },
    });
  },
};
