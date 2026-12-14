"use client";

import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch } from "@/lib/demo";
import { getSocket } from "@/lib/socket";

type Hospital = { id: string; facilityName: string; region?: string | null; emergencyBeds: number; icuBeds: number; totalCapacity: number };

export default function HospitalsPage() {
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [mine, setMine] = useState<Hospital | null>(null);
  const [capacity, setCapacity] = useState({ emergencyBeds: 0, icuBeds: 0, totalCapacity: 0 });
  const [role, setRole] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const load = () => {
    apiFetch<{ hospitals: Hospital[] }>("/hospitals").then((payload) => setHospitals(payload.hospitals));
  };

  useEffect(() => {
    const user = window.localStorage.getItem("resqnet-user");
    const currentRole = user ? (JSON.parse(user) as { role: string }).role : "";
    setRole(currentRole);
    load();
    if (currentRole === "HOSPITAL") {
      apiFetch<{ hospital: Hospital | null }>("/hospitals/me").then((payload) => {
        if (payload.hospital) {
          setMine(payload.hospital);
          setCapacity({
            emergencyBeds: payload.hospital.emergencyBeds,
            icuBeds: payload.hospital.icuBeds,
            totalCapacity: payload.hospital.totalCapacity,
          });
        }
      }).catch(() => undefined);
    }
    const socket = getSocket();
    socket?.on("hospital:capacity", load);
    return () => {
      socket?.off("hospital:capacity", load);
    };
  }, []);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-bold">Hospital capacity</h1>
        <p className="mt-2 text-slate-600">Live bed availability used by dispatchers during medical incidents.</p>
        {role === "HOSPITAL" && mine ? (
          <form
            className="mt-6 grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-4"
            onSubmit={async (event) => {
              event.preventDefault();
              await apiFetch("/hospitals/me/capacity", { method: "PATCH", body: JSON.stringify(capacity) });
              setMessage("Capacity updated.");
              load();
            }}
          >
            <label className="text-sm">Emergency beds<input type="number" min={0} value={capacity.emergencyBeds} onChange={(e) => setCapacity({ ...capacity, emergencyBeds: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
            <label className="text-sm">ICU beds<input type="number" min={0} value={capacity.icuBeds} onChange={(e) => setCapacity({ ...capacity, icuBeds: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
            <label className="text-sm">Total capacity<input type="number" min={0} value={capacity.totalCapacity} onChange={(e) => setCapacity({ ...capacity, totalCapacity: Number(e.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
            <button className="self-end rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white">Save capacity</button>
          </form>
        ) : null}
        {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {hospitals.map((hospital) => (
            <article key={hospital.id} className="rounded-xl border bg-white p-5">
              <h2 className="text-lg font-semibold">{hospital.facilityName}</h2>
              <p className="text-sm text-slate-500">{hospital.region ?? "Region not set"}</p>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div><dt className="text-slate-500">Emergency</dt><dd className="text-xl font-bold">{hospital.emergencyBeds}</dd></div>
                <div><dt className="text-slate-500">ICU</dt><dd className="text-xl font-bold">{hospital.icuBeds}</dd></div>
                <div><dt className="text-slate-500">Total</dt><dd className="text-xl font-bold">{hospital.totalCapacity}</dd></div>
              </dl>
            </article>
          ))}
        </div>
      </main>
    </WorkspaceShell>
  );
}
