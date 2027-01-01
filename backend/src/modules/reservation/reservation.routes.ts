import { Router } from "express";
import { validate } from "../../middlewares/validation.middleware.js";
import { reservationController } from "./reservation.controller.js";
import {
  createReservationSchema,
  payReservationSchema,
  userReservationParamsSchema,
} from "./reservation.validation.js";

const reservationRoutes = Router();

reservationRoutes.post(
  "/",
  validate(createReservationSchema),
  reservationController.create,
);
reservationRoutes.get(
  "/user/:userId",
  validate(userReservationParamsSchema),
  reservationController.getByUser,
);
reservationRoutes.post(
  "/:id/pay",
  validate(payReservationSchema),
  reservationController.pay,
);

export default reservationRoutes;
