import { useCallback, useEffect, useState } from "react";
import { getErrorCode, getErrorMessage } from "../services/api";
import { fetchProducts } from "../services/product.service";
import {
  createReservation,
  fetchUserReservation,
  payReservation,
} from "../services/reservation.service";
import { fetchUsers } from "../services/user.service";
import type { Product } from "../types/product.types";
import type { Reservation } from "../types/reservation.types";
import type { User } from "../types/user.types";

const USER_STORAGE_KEY = "flash-sale:selected-user";

function isNewerProduct(current: Product | null, incoming: Product): boolean {
  if (!current) {
    return true;
  }
  return (
    new Date(incoming.updatedAt).getTime() >=
    new Date(current.updatedAt).getTime()
  );
}

export function useReservation() {
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState(
    () => localStorage.getItem(USER_STORAGE_KEY) ?? "user-1",
  );
  const [product, setProduct] = useState<Product | null>(null);
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const applyProduct = useCallback((incoming: Product) => {
    setProduct((current) =>
      isNewerProduct(current, incoming) ? incoming : current,
    );
  }, []);

  const refreshAuthoritativeState = useCallback(
    async (userId: string) => {
      const [products, reservationState] = await Promise.all([
        fetchProducts(),
        fetchUserReservation(userId),
      ]);
      const nextProduct = products[0] ?? null;
      if (nextProduct) {
        applyProduct(nextProduct);
      }
      setReservation(reservationState.reservation);
    },
    [applyProduct],
  );

  useEffect(() => {
    localStorage.setItem(USER_STORAGE_KEY, selectedUserId);
  }, [selectedUserId]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      setSuccess(null);
      try {
        const [loadedUsers] = await Promise.all([
          fetchUsers(),
          refreshAuthoritativeState(selectedUserId),
        ]);
        if (!cancelled) {
          setUsers(loadedUsers);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(getErrorMessage(loadError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshAuthoritativeState, selectedUserId]);

  const reserve = useCallback(async () => {
    if (!product) {
      return;
    }
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await createReservation(selectedUserId, product.id);
      setReservation(result.reservation);
      applyProduct(result.product);
      setSuccess(
        "Unit reserved for 2 minutes. Complete dummy payment before it expires.",
      );
    } catch (reserveError) {
      setError(getErrorMessage(reserveError));
      await refreshAuthoritativeState(selectedUserId);
    } finally {
      setActionLoading(false);
    }
  }, [applyProduct, product, refreshAuthoritativeState, selectedUserId]);

  const pay = useCallback(async () => {
    if (!reservation) {
      return;
    }
    setActionLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await payReservation(reservation.id, selectedUserId);
      setReservation(result.reservation);
      if (result.product) {
        applyProduct(result.product);
      }
      setSuccess(
        result.alreadyPaid
          ? "Payment already confirmed for this reservation."
          : "Dummy payment successful. Your order is confirmed.",
      );
    } catch (payError) {
      const code = getErrorCode(payError);
      setError(getErrorMessage(payError));
      await refreshAuthoritativeState(selectedUserId);
      if (code === "RESERVATION_EXPIRED") {
        setSuccess(null);
      }
    } finally {
      setActionLoading(false);
    }
  }, [applyProduct, refreshAuthoritativeState, reservation, selectedUserId]);

  return {
    users,
    selectedUserId,
    setSelectedUserId,
    product,
    reservation,
    setReservation,
    applyProduct,
    loading,
    actionLoading,
    error,
    success,
    setError,
    setSuccess,
    reserve,
    pay,
    refreshAuthoritativeState,
  };
}
