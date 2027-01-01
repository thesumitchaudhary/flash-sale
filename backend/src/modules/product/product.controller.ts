import type { Request, Response } from "express";
import { productService } from "./product.service.js";

export const productController = {
  async list(_req: Request, res: Response) {
    const products = await productService.listProducts();
    res.status(200).json({
      success: true,
      data: products,
    });
  },

  async getById(req: Request, res: Response) {
    const product = await productService.getProduct(String(req.params.id));
    res.status(200).json({
      success: true,
      data: product,
    });
  },
};
