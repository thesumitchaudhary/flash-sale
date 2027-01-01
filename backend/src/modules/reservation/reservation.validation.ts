import { z } from "zod";

export const createReservationSchema = {
  body: z.object({
    userId: z.string().min(1, "userId is required"),
    productId: z.string().min(1, "productId is required"),
  }),
};

export const userReservationParamsSchema = {
  params: z.object({
    userId: z.string().min(1, "userId is required"),
  }),
};

export const payReservationSchema = {
  params: z.object({
    id: z.string().min(1, "reservation id is required"),
  }),
  body: z.object({
    userId: z.string().min(1, "userId is required"),
  }),
};
