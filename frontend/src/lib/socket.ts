"use client";

import { io, type Socket } from "socket.io-client";
import { getToken, wsBase } from "./demo";

let socket: Socket | null = null;

export function getSocket() {
  const token = getToken();
  if (!token) return null;
  if (!socket) {
    socket = io(wsBase, {
      auth: { token },
      transports: ["websocket", "polling"],
    });
  }
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}
