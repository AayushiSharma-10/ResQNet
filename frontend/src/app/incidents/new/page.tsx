"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiBase, getToken } from "@/lib/demo";

const incidentTypes = ["MEDICAL", "FIRE", "ROAD_ACCIDENT", "CRIME", "NATURAL_DISASTER", "FLOOD", "EARTHQUAKE", "MISSING_PERSON", "INFRASTRUCTURE_FAILURE", "OTHER"];

export default function NewIncidentPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    title: "",
    type: "MEDICAL",
    locationName: "",
    description: "",
    numberPeopleAffected: 1,
    injuries: 0,
    hazards: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationNote, setLocationNote] = useState("Location not captured yet. You can use GPS or enter an address.");

  const captureGps = () => {
    if (!navigator.geolocation) {
      setLocationNote("GPS is not available in this browser. Enter the location manually.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude }));
        setLocationNote(`GPS captured: ${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`);
        setLocating(false);
      },
      () => {
        setLocationNote("Location permission was denied. Enter the address manually.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const uploadFile = async (file: File) => {
    const token = getToken();
    const body = new FormData();
    body.append("file", file);
    const response = await fetch(`${apiBase}/files/upload`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message ?? "Upload failed.");
    setMediaIds((current) => [...current, payload.upload.id]);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const token = getToken();
      if (!token) {
        router.replace("/login?next=%2Fincidents%2Fnew");
        return;
      }
      const response = await fetch(`${apiBase}/incidents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, mediaIds }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.message ?? "The incident report could not be submitted.");
      router.push(`/incidents/${payload.incident?.id}`);
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "The incident report could not be submitted. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <WorkspaceShell>
      <main className="px-4 py-10 text-slate-900">
        <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          <div className="mb-8">
            <p className="text-xs uppercase tracking-[0.2em] text-sky-700">Emergency intake</p>
            <h1 className="mt-2 text-3xl font-bold">Create incident report</h1>
            <p className="mt-2 text-sm text-slate-600">Describe what happened. AI will classify and score the report; a dispatcher confirms any dispatch.</p>
          </div>

          <form onSubmit={submit} className="grid gap-6 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Incident title</label>
              <input required minLength={3} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 outline-none focus:border-sky-500" placeholder="Briefly describe the emergency" />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Incident type</label>
              <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 outline-none focus:border-sky-500">
                {incidentTypes.map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm">People affected<input type="number" min={0} value={form.numberPeopleAffected} onChange={(e) => setForm({ ...form, numberPeopleAffected: Number(e.target.value) })} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
              <label className="text-sm">Injuries<input type="number" min={0} value={form.injuries} onChange={(e) => setForm({ ...form, injuries: Number(e.target.value) })} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Location</label>
              <input required value={form.locationName} onChange={(event) => setForm({ ...form, locationName: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 outline-none focus:border-sky-500" placeholder="Street address, landmark, or area" />
              <button type="button" onClick={captureGps} className="mt-2 rounded-lg border px-3 py-2 text-sm font-medium">{locating ? "Locating…" : "Use GPS"}</button>
              <p className="mt-2 text-xs text-slate-500">{locationNote}</p>
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Description</label>
              <textarea required minLength={10} value={form.description} rows={5} onChange={(event) => setForm({ ...form, description: event.target.value })} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 outline-none focus:border-sky-500" placeholder="What happened? Include relevant safety details." />
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium text-slate-700">Hazards</label>
              <input value={form.hazards} onChange={(e) => setForm({ ...form, hazards: e.target.value })} className="w-full rounded-xl border px-4 py-3" placeholder="Fire, smoke, traffic, weapons, flooding…" />
            </div>
            <div className="md:col-span-2">
              <label className="mb-2 block text-sm font-medium">Photo or video</label>
              <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4" onChange={(event) => event.target.files?.[0] && uploadFile(event.target.files[0]).catch((err) => setError(err.message))} />
              <p className="mt-1 text-xs text-slate-500">{mediaIds.length} attachment(s) ready.</p>
            </div>
            {error ? <p className="md:col-span-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p> : null}
            <div className="md:col-span-2 flex justify-end gap-3">
              <button type="button" onClick={() => router.back()} className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={loading} className="rounded-lg bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-60">
                {loading ? "Submitting…" : "Submit incident"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </WorkspaceShell>
  );
}
