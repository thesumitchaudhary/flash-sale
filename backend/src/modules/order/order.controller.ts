import type { Request, Response } from "express";
import { orderService } from "./order.service.js";

export const orderController = {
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
