import { Router } from "express";
import { productController } from "./product.controller.js";

const productRoutes = Router();

productRoutes.get("/", productController.list);
productRoutes.get("/:id", productController.getById);

export default productRoutes;
