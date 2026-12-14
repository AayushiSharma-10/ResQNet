"use client";

import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch } from "@/lib/demo";

type Resource = { id: string; name: string; resourceType: string; status: string; locationName?: string | null; capacity?: number | null };

export default function ResourcesPage() {
  const [resources, setResources] = useState<Resource[]>([]);
  const [form, setForm] = useState({ name: "", resourceType: "ambulance", locationName: "", capacity: 1 });
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState("");

  const load = () => {
    apiFetch<{ resources: Resource[] }>("/resources")
      .then((payload) => setResources(payload.resources))
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    const user = window.localStorage.getItem("resqnet-user");
    if (user) setRole((JSON.parse(user) as { role: string }).role);
    load();
  }, []);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      await apiFetch("/resources", { method: "POST", body: JSON.stringify(form) });
      setForm({ name: "", resourceType: "ambulance", locationName: "", capacity: 1 });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create resource.");
    }
  };

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-bold">Resources</h1>
        <p className="mt-2 text-slate-600">Track ambulances, fire units, and other operational assets.</p>
        {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {["DISPATCHER", "ADMINISTRATOR"].includes(role) ? (
          <form onSubmit={create} className="mt-6 grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-4">
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Unit name" className="rounded-lg border px-3 py-2" />
            <select value={form.resourceType} onChange={(e) => setForm({ ...form, resourceType: e.target.value })} className="rounded-lg border px-3 py-2">
              <option value="ambulance">Ambulance</option>
              <option value="fire_unit">Fire unit</option>
              <option value="police_unit">Police unit</option>
              <option value="rescue_team">Rescue team</option>
            </select>
            <input value={form.locationName} onChange={(e) => setForm({ ...form, locationName: e.target.value })} placeholder="Location" className="rounded-lg border px-3 py-2" />
            <button className="rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white">Add resource</button>
          </form>
        ) : null}
        <div className="mt-6 overflow-hidden rounded-xl border bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Location</th>
              </tr>
            </thead>
            <tbody>
              {resources.map((resource) => (
                <tr key={resource.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{resource.name}</td>
                  <td className="px-4 py-3">{resource.resourceType.replaceAll("_", " ")}</td>
                  <td className="px-4 py-3">{resource.status}</td>
                  <td className="px-4 py-3">{resource.locationName ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </WorkspaceShell>
  );
}
