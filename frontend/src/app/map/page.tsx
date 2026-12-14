"use client";

import { useEffect, useMemo, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { EmergencyMap, type MapPoint } from "@/components/EmergencyMap";
import { apiFetch } from "@/lib/demo";
import { getSocket } from "@/lib/socket";

type Snapshot = {
  incidents: Array<{ id: string; incidentNumber: string; title: string; status: string; latitude?: number | null; longitude?: number | null }>;
  resources: Array<{ id: string; name: string; resourceType: string; latitude?: number | null; longitude?: number | null }>;
  hospitals: Array<{ id: string; facilityName: string; emergencyBeds: number; latitude?: number | null; longitude?: number | null }>;
  responders: Array<{ id: string; firstName: string; lastName: string; lastKnownLocationLat?: number | null; lastKnownLocationLng?: number | null }>;
};

export default function MapPage() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    apiFetch<Snapshot>("/map/snapshot")
      .then(setSnapshot)
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    load();
    const socket = getSocket();
    socket?.on("incident:created", load);
    socket?.on("incident:status", load);
    socket?.on("responder:location", load);
    socket?.on("hospital:capacity", load);
    return () => {
      socket?.off("incident:created", load);
      socket?.off("incident:status", load);
      socket?.off("responder:location", load);
      socket?.off("hospital:capacity", load);
    };
  }, []);

  const points = useMemo<MapPoint[]>(() => {
    if (!snapshot) return [];
    return [
      ...snapshot.incidents.filter((item) => item.latitude && item.longitude).map((item) => ({
        id: item.id,
        lat: item.latitude as number,
        lng: item.longitude as number,
        label: item.incidentNumber,
        kind: "incident" as const,
        extra: `${item.title} · ${item.status}`,
      })),
      ...snapshot.resources.filter((item) => item.latitude && item.longitude).map((item) => ({
        id: item.id,
        lat: item.latitude as number,
        lng: item.longitude as number,
        label: item.name,
        kind: "resource" as const,
        extra: item.resourceType,
      })),
      ...snapshot.hospitals.filter((item) => item.latitude && item.longitude).map((item) => ({
        id: item.id,
        lat: item.latitude as number,
        lng: item.longitude as number,
        label: item.facilityName,
        kind: "hospital" as const,
        extra: `${item.emergencyBeds} emergency beds`,
      })),
      ...snapshot.responders.filter((item) => item.lastKnownLocationLat && item.lastKnownLocationLng).map((item) => ({
        id: item.id,
        lat: item.lastKnownLocationLat as number,
        lng: item.lastKnownLocationLng as number,
        label: `${item.firstName} ${item.lastName}`,
        kind: "responder" as const,
        extra: "Live responder",
      })),
    ];
  }, [snapshot]);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <h1 className="text-3xl font-bold">Live emergency map</h1>
        <p className="mt-2 text-slate-600">Incidents, hospitals, resources, and authorized responder locations. OpenStreetMap tiles are used; no commercial map key is required for development.</p>
        {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        <div className="mt-6">
          <EmergencyMap points={points} />
        </div>
        <ul className="mt-4 flex flex-wrap gap-4 text-sm">
          <li><span className="mr-2 inline-block h-3 w-3 rounded-full bg-red-600" />Incident</li>
          <li><span className="mr-2 inline-block h-3 w-3 rounded-full bg-sky-600" />Resource</li>
          <li><span className="mr-2 inline-block h-3 w-3 rounded-full bg-emerald-600" />Hospital</li>
          <li><span className="mr-2 inline-block h-3 w-3 rounded-full bg-violet-600" />Responder</li>
        </ul>
      </main>
    </WorkspaceShell>
  );
}
