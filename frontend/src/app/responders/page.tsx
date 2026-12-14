"use client";

import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch } from "@/lib/demo";

type Responder = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  lastKnownLocationLat?: number | null;
  lastKnownLocationLng?: number | null;
  responderProfile?: { isAvailable: boolean; unitNumber?: string | null; specialty?: string | null };
};

export default function RespondersPage() {
  const [responders, setResponders] = useState<Responder[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ responders: Responder[] }>("/responders")
      .then((payload) => setResponders(payload.responders))
      .catch((err: Error) => setError(err.message));
  }, []);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-bold">Responders</h1>
        <p className="mt-2 text-slate-600">Availability and last reported position for field units.</p>
        {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        <div className="mt-6 overflow-hidden rounded-xl border bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3">Location</th>
              </tr>
            </thead>
            <tbody>
              {responders.map((responder) => (
                <tr key={responder.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{responder.firstName} {responder.lastName}</td>
                  <td className="px-4 py-3">{responder.responderProfile?.unitNumber ?? "—"}</td>
                  <td className="px-4 py-3">{responder.responderProfile?.isAvailable ? "Yes" : "No"}</td>
                  <td className="px-4 py-3">
                    {responder.lastKnownLocationLat && responder.lastKnownLocationLng
                      ? `${responder.lastKnownLocationLat.toFixed(4)}, ${responder.lastKnownLocationLng.toFixed(4)}`
                      : "Not sharing"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </WorkspaceShell>
  );
}
