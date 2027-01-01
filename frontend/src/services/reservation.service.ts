import type { Product } from "../types/product.types";
import type {
  Reservation,
  UserReservationState,
} from "../types/reservation.types";
import type { Order } from "../types/order.types";
import { api, type ApiSuccess } from "./api";

export async function createReservation(
  userId: string,
  productId: string,
): Promise<{ reservation: Reservation; product: Product }> {
  const response = await api.post<
    ApiSuccess<{ reservation: Reservation; product: Product }>
  >("/api/reservations", { userId, productId });
  return response.data.data;
}

export async function fetchUserReservation(
  userId: string,
): Promise<UserReservationState> {
  const response = await api.get<ApiSuccess<UserReservationState>>(
    `/api/reservations/user/${userId}`,
  );
  return response.data.data;
}

export async function payReservation(
  reservationId: string,
  userId: string,
): Promise<{
  order: Order;
  reservation: Reservation;
  product: Product | null;
  alreadyPaid: boolean;
}> {
  const response = await api.post<
    ApiSuccess<{
      order: Order;
      reservation: Reservation;
      product: Product | null;
      alreadyPaid: boolean;
    }>
  >(`/api/reservations/${reservationId}/pay`, { userId });
  return response.data.data;
}
