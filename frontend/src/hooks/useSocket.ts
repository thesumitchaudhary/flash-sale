import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { createSocket } from "../services/socket.service";
import type { Order } from "../types/order.types";
import type { Product } from "../types/product.types";
import type { Reservation } from "../types/reservation.types";

type SocketHandlers = {
  onStockUpdated: (product: Product) => void;
  onReservationCreated: (reservation: Reservation) => void;
  onReservationExpired: (reservation: Reservation) => void;
  onOrderConfirmed: (order: Order) => void;
  onReconnect: () => void;
};

export function useSocket(handlers: SocketHandlers): boolean {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const socket: Socket = createSocket();

    socket.on("connect", () => {
      setConnected(true);
      handlersRef.current.onReconnect();
    });

    socket.on("disconnect", () => {
      setConnected(false);
    });

    socket.on("stock:updated", (product: Product) => {
      handlersRef.current.onStockUpdated(product);
    });

    socket.on("reservation:created", (reservation: Reservation) => {
      handlersRef.current.onReservationCreated(reservation);
    });

    socket.on("reservation:expired", (reservation: Reservation) => {
      handlersRef.current.onReservationExpired(reservation);
    });

    socket.on("order:confirmed", (order: Order) => {
      handlersRef.current.onOrderConfirmed(order);
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return connected;
}
