"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { EmergencyMap } from "@/components/EmergencyMap";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch, getStoredUser, type DemoIncident } from "@/lib/demo";
import { getSocket } from "@/lib/socket";

type IncidentRecord = DemoIncident & {
  description: string;
  createdAt: string;
  updates: Array<{ id: string; authorName: string; content: string; timestamp: string; status?: string | null }>;
  assignments: Array<{ id: string; responderId?: string | null; resourceType?: string | null; status: string }>;
  dispatches?: Array<{ id: string; etaMinutes?: number | null; resourceType: string }>;
  aiAssessments?: Array<{ result: { summary?: { summary?: string }; resources?: { summary?: string }; duplicate?: { duplicate?: boolean; message?: string }; severity?: { explanation?: string } } }>;
};

export default function IncidentDetailPage() {
  const params = useParams<{ id: string }>();
  const [incident, setIncident] = useState<IncidentRecord | null>(null);
  const [responders, setResponders] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);
  const [resources, setResources] = useState<Array<{ id: string; name: string; resourceType: string }>>([]);
  const [dispatch, setDispatch] = useState({ resourceType: "ambulance", responderId: "", resourceId: "", etaMinutes: 8 });
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const role = getStoredUser()?.role ?? "";
  const userId = getStoredUser()?.id ?? "";

  const load = () => {
    apiFetch<{ incident: IncidentRecord }>(`/incidents/${encodeURIComponent(params.id)}`)
      .then((payload) => setIncident(payload.incident))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    if (["DISPATCHER", "ADMINISTRATOR", "EMERGENCY_AUTHORITY"].includes(role)) {
      apiFetch<{ responders: Array<{ id: string; firstName: string; lastName: string }> }>("/responders").then((payload) => setResponders(payload.responders)).catch(() => undefined);
      apiFetch<{ resources: Array<{ id: string; name: string; resourceType: string }> }>("/resources").then((payload) => setResources(payload.resources)).catch(() => undefined);
    }
    const socket = getSocket();
    socket?.emit("join-incident", params.id);
    const refresh = () => load();
    socket?.on("incident:status", refresh);
    socket?.on("dispatch:updated", refresh);
    socket?.on("incident:note", refresh);
    return () => {
      socket?.off("incident:status", refresh);
      socket?.off("dispatch:updated", refresh);
      socket?.off("incident:note", refresh);
    };
  }, [params.id, role]);

  const ai = incident?.aiAssessments?.[0]?.result;
  const myAssignment = incident?.assignments.find((item) => item.responderId === userId);
  const eta = incident?.dispatches?.[0]?.etaMinutes ?? incident?.estimatedResponseTime;

  const mapPoints = useMemo(() => {
    if (!incident?.latitude || !incident.longitude) return [];
    return [{ id: incident.id, lat: incident.latitude, lng: incident.longitude, label: incident.incidentNumber, kind: "incident" as const, extra: incident.locationName }];
  }, [incident]);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <Link href="/incidents" className="text-sm font-semibold text-sky-700 hover:underline">← Back to incidents</Link>
        {loading ? <p className="mt-6 text-slate-500">Loading incident…</p> : null}
        {error ? <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p> : null}
        {incident ? (
          <>
            <header className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-sm font-semibold uppercase tracking-wider text-sky-700">{incident.incidentNumber} · {incident.type.replaceAll("_", " ")}</p>
              <h1 className="mt-2 text-3xl font-bold">{incident.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2">
                <StatusBadge kind="severity" value={incident.severity} />
                <StatusBadge kind="status" value={incident.status} />
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{incident.locationName || "Location not provided"}</span>
                {eta ? <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">ETA {eta} min</span> : null}
              </div>
              <p className="mt-5 max-w-3xl leading-7 text-slate-700">{incident.description}</p>
            </header>

            {mapPoints.length ? <div className="mt-6"><EmergencyMap points={mapPoints} center={[mapPoints[0].lat, mapPoints[0].lng]} /></div> : null}

            {ai ? (
              <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <h2 className="font-semibold text-amber-950">AI decision support</h2>
                <p className="mt-2 text-sm text-amber-900">{ai.summary?.summary}</p>
                <p className="mt-2 text-sm text-amber-900">{ai.resources?.summary}</p>
                {ai.duplicate?.duplicate ? <p className="mt-2 text-sm font-medium text-red-800">{ai.duplicate.message}</p> : null}
                <p className="mt-3 text-xs text-amber-800">AI assists dispatchers. It does not independently dispatch units.</p>
              </section>
            ) : null}

            {["DISPATCHER", "ADMINISTRATOR", "EMERGENCY_AUTHORITY"].includes(role) ? (
              <form
                className="mt-6 grid gap-3 rounded-2xl border bg-white p-5 md:grid-cols-4"
                onSubmit={async (event) => {
                  event.preventDefault();
                  await apiFetch(`/incidents/${incident.id}/dispatch`, {
                    method: "PATCH",
                    body: JSON.stringify({
                      resourceType: dispatch.resourceType,
                      responderId: dispatch.responderId || undefined,
                      resourceId: dispatch.resourceId || undefined,
                      etaMinutes: Number(dispatch.etaMinutes),
                    }),
                  });
                  setMessage("Assignment sent. The responder must accept before field status changes.");
                  load();
                }}
              >
                <select value={dispatch.resourceType} onChange={(e) => setDispatch({ ...dispatch, resourceType: e.target.value })} className="rounded-lg border px-3 py-2">
                  <option value="ambulance">Ambulance</option>
                  <option value="fire_unit">Fire unit</option>
                  <option value="police_unit">Police unit</option>
                  <option value="rescue_team">Rescue team</option>
                </select>
                <select value={dispatch.responderId} onChange={(e) => setDispatch({ ...dispatch, responderId: e.target.value })} className="rounded-lg border px-3 py-2">
                  <option value="">Select responder</option>
                  {responders.map((item) => <option key={item.id} value={item.id}>{item.firstName} {item.lastName}</option>)}
                </select>
                <select value={dispatch.resourceId} onChange={(e) => setDispatch({ ...dispatch, resourceId: e.target.value })} className="rounded-lg border px-3 py-2">
                  <option value="">Select resource</option>
                  {resources.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <button className="rounded-lg bg-sky-700 font-semibold text-white">Confirm dispatch</button>
              </form>
            ) : null}

            {role === "RESPONDER" && myAssignment ? (
              <section className="mt-6 rounded-2xl border bg-white p-5">
                <h2 className="font-semibold">Assignment actions</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {["accept", "reject"].map((action) => (
                    <button
                      key={action}
                      type="button"
                      className="rounded-lg border px-3 py-2 text-sm font-semibold capitalize"
                      onClick={async () => {
                        await apiFetch(`/incidents/${incident.id}/assignment`, { method: "PATCH", body: JSON.stringify({ action }) });
                        load();
                      }}
                    >
                      {action}
                    </button>
                  ))}
                  {["EN_ROUTE", "ARRIVED", "IN_PROGRESS", "RESOLVED"].map((status) => (
                    <button
                      key={status}
                      type="button"
                      className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white"
                      onClick={async () => {
                        await apiFetch(`/incidents/${incident.id}/assignment`, { method: "PATCH", body: JSON.stringify({ action: "status", status }) });
                        load();
                      }}
                    >
                      {status.replaceAll("_", " ")}
                    </button>
                  ))}
                  {incident.latitude && incident.longitude ? (
                    <a
                      className="rounded-lg border px-3 py-2 text-sm font-semibold"
                      href={`https://www.openstreetmap.org/directions?to=${incident.latitude}%2C${incident.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Navigate
                    </a>
                  ) : null}
                </div>
              </section>
            ) : null}

            <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h2 className="text-xl font-semibold">Incident history</h2>
                {incident.updates.length ? (
                  <ol className="mt-5 space-y-5">
                    {incident.updates
                      .slice()
                      .sort((left, right) => new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime())
                      .map((update) => (
                        <li key={update.id} className="flex gap-4">
                          <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-sky-600 ring-4 ring-sky-100" />
                          <div className="min-w-0 flex-1 border-b border-slate-100 pb-4">
                            <p className="font-medium text-slate-900">{update.content}</p>
                            <p className="mt-1 text-xs text-slate-500">{update.authorName} · {new Date(update.timestamp).toLocaleString()}</p>
                          </div>
                        </li>
                      ))}
                  </ol>
                ) : <p className="mt-4 text-sm text-slate-500">No updates have been recorded yet.</p>}
                {["RESPONDER", "DISPATCHER", "ADMINISTRATOR", "HOSPITAL"].includes(role) ? (
                  <form
                    className="mt-4 flex gap-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      await apiFetch(`/incidents/${incident.id}/notes`, { method: "POST", body: JSON.stringify({ content: note }) });
                      setNote("");
                      load();
                    }}
                  >
                    <input required value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add an operational note" className="flex-1 rounded-lg border px-3 py-2" />
                    <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Add note</button>
                  </form>
                ) : null}
              </section>
              <aside className="space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-semibold">Response assignments</h2>
                  {incident.assignments.length ? (
                    <ul className="mt-4 space-y-3">
                      {incident.assignments.map((assignment) => (
                        <li key={assignment.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                          <p className="font-medium">{assignment.resourceType || "Response team"}</p>
                          <p className="mt-1 text-slate-600">Status: {assignment.status.replaceAll("_", " ")}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-slate-500">No response assignments recorded.</p>}
                </section>
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <h2 className="text-lg font-semibold">Record details</h2>
                  <dl className="mt-4 space-y-3 text-sm">
                    <div><dt className="text-slate-500">Reported</dt><dd className="mt-1 font-medium">{new Date(incident.createdAt).toLocaleString()}</dd></div>
                    <div><dt className="text-slate-500">Priority score</dt><dd className="mt-1 font-medium">{incident.priorityScore ?? "Not assessed"}</dd></div>
                  </dl>
                  {message ? <p className="mt-3 text-sm text-emerald-700">{message}</p> : null}
                </section>
              </aside>
            </div>
          </>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
