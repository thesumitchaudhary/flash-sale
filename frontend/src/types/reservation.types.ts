export type ReservationStatus = "ACTIVE" | "CONFIRMED" | "EXPIRED";

export type Reservation = {
  id: string;
  userId: string;
  productId: string;
  status: ReservationStatus;
  expiresAt: string;
  createdAt: string;
};

export type UserReservationState = {
  reservation: Reservation | null;
  order: {
    id: string;
    reservationId: string;
    amount: number;
    createdAt: string;
  } | null;
};
