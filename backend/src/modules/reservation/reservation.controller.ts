import type { Request, Response } from "express";
import { orderService } from "../order/order.service.js";
import { reservationService } from "./reservation.service.js";

export const reservationController = {
  async create(req: Request, res: Response) {
    const { userId, productId } = req.body as {
      userId: string;
      productId: string;
    };
    const data = await reservationService.createReservation(userId, productId);
    res.status(201).json({
      success: true,
      data,
    });
  },

  async getByUser(req: Request, res: Response) {
    const data = await reservationService.getUserReservation(
      String(req.params.userId),
    );
    res.status(200).json({
      success: true,
      data,
    });
  },

  async pay(req: Request, res: Response) {
    const { userId } = req.body as { userId: string };
    const data = await orderService.payReservation(
      String(req.params.id),
      userId,
    );
    res.status(200).json({
      success: true,
      data,
    });
  },
};
