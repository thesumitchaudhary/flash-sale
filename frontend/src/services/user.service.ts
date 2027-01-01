import type { User } from "../types/user.types";
import { api, type ApiSuccess } from "./api";

export async function fetchUsers(): Promise<User[]> {
  const response = await api.get<ApiSuccess<User[]>>("/api/users");
  return response.data.data;
}
