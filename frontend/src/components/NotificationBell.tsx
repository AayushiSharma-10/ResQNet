"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/demo";
import { getSocket } from "@/lib/socket";

export function NotificationBell() {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    void apiFetch<{ unread: number }>("/notifications")
      .then((payload) => setUnread(payload.unread ?? 0))
      .catch(() => undefined);
    const socket = getSocket();
    socket?.on("notification:new", () => setUnread((value) => value + 1));
    return () => {
      socket?.off("notification:new");
    };
  }, []);

  return (
    <Link href="/notifications" className="relative rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100">
      Alerts
      {unread > 0 ? (
        <span className="absolute -right-1 -top-1 rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">{unread}</span>
      ) : null}
    </Link>
  );
}
