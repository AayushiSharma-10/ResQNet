"use client";

import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch } from "@/lib/demo";
import { getSocket } from "@/lib/socket";

type Notification = { id: string; title: string; message: string; status: string; createdAt: string };

export default function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<{ notifications: Notification[] }>("/notifications")
      .then((payload) => setItems(payload.notifications))
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    load();
    const socket = getSocket();
    socket?.on("notification:new", load);
    return () => {
      socket?.off("notification:new", load);
    };
  }, []);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Notifications</h1>
            <p className="mt-1 text-slate-600">Incident and assignment updates for your account.</p>
          </div>
          <button
            type="button"
            className="rounded-lg border px-3 py-2 text-sm"
            onClick={() => apiFetch("/notifications/read-all", { method: "POST" }).then(load)}
          >
            Mark all read
          </button>
        </div>
        {error ? <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-slate-500">No notifications yet.</p>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-xl border bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{item.title}</p>
                    <p className="mt-1 text-sm text-slate-600">{item.message}</p>
                    <p className="mt-2 text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</p>
                  </div>
                  {item.status !== "READ" ? (
                    <button
                      type="button"
                      className="text-sm font-semibold text-sky-700"
                      onClick={() => apiFetch(`/notifications/${item.id}/read`, { method: "PATCH" }).then(load)}
                    >
                      Mark read
                    </button>
                  ) : <span className="text-xs text-slate-400">Read</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </WorkspaceShell>
  );
}
