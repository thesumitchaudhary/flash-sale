import { io, type Socket } from "socket.io-client";

const socketUrl = import.meta.env.VITE_SOCKET_URL ?? window.location.origin;

export function createSocket(): Socket {
  return io(socketUrl, {
    transports: ["websocket", "polling"],
    autoConnect: true,
  });
}
