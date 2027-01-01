import { Router } from "express";
import { validate } from "../../middlewares/validation.middleware.js";
import { payReservationSchema } from "../reservation/reservation.validation.js";
import { orderController } from "./order.controller.js";

const orderRoutes = Router();

orderRoutes.post(
  "/:id/pay",
  validate(payReservationSchema),
  orderController.pay,
);

export default orderRoutes;
