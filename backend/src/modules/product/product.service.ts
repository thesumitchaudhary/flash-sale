import { AppError } from "../../utils/AppError.js";
import { productRepository } from "./product.repository.js";

export const productService = {
  async listProducts() {
    const products = await productRepository.findAll();
    const snapshots = await Promise.all(
      products.map((product) => productRepository.getSnapshot(product.id)),
    );
    return snapshots.filter((snapshot) => snapshot !== null);
  },

  async getProduct(id: string) {
    const snapshot = await productRepository.getSnapshot(id);
    if (!snapshot) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "Product not found");
    }
    return snapshot;
  },
};
