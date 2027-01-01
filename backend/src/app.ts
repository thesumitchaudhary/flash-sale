import cors from "cors";
import express from "express";
import prisma from "./config/database.js";
import { env } from "./config/env.js";
import { redis } from "./config/redis.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
import productRoutes from "./modules/product/product.routes.js";
import reservationRoutes from "./modules/reservation/reservation.routes.js";
import userRoutes from "./modules/user/user.routes.js";
import { AppError } from "./utils/AppError.js";

const app = express();

app.use(
  cors({
    origin: env.frontendOrigins,
  }),
);
app.use(express.json());

app.get("/api/health", async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const redisStatus = await redis.ping();

    res.status(200).json({
      success: true,
      data: {
        status: "ok",
        database: "up",
        redis: redisStatus === "PONG" ? "up" : "down",
      },
    });
  } catch (error) {
    next(error);
  }
});

app.use("/api/users", userRoutes);
app.use("/api/products", productRoutes);
app.use("/api/reservations", reservationRoutes);

app.use((_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "Route not found"));
});

app.use(errorMiddleware);

export default app;
