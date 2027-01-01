import type { Product } from "../types/product.types";
import { api, type ApiSuccess } from "./api";

export async function fetchProducts(): Promise<Product[]> {
  const response = await api.get<ApiSuccess<Product[]>>("/api/products");
  return response.data.data;
}

export async function fetchProduct(id: string): Promise<Product> {
  const response = await api.get<ApiSuccess<Product>>(`/api/products/${id}`);
  return response.data.data;
}
