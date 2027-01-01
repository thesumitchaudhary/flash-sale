import type { Request, Response } from "express";
import { userService } from "./user.service.js";

export const userController = {
  async list(_req: Request, res: Response) {
    const users = await userService.listUsers();
    res.status(200).json({
      success: true,
      data: users,
    });
  },
};
