export type IncidentStatus =
  | "RECEIVED"
  | "TRIAGE_COMPLETE"
  | "DISPATCHED"
  | "EN_ROUTE"
  | "ON_SCENE"
  | "RESOLVING"
  | "RESOLVED"
  | "CLOSED";

export type DemoIncident = {
  id: string;
  incidentNumber: string;
  title: string;
  description: string;
  type: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  status: IncidentStatus;
  locationName: string;
  latitude?: number | null;
  longitude?: number | null;
  priorityScore: number;
  createdAt: string;
  estimatedResponseTime?: number | null;
  updates?: Array<{ id: string; authorName: string; content: string; timestamp: string; status?: string | null }>;
  assignments?: Array<{ id: string; responderId?: string | null; resourceType?: string | null; status: string }>;
  dispatches?: Array<{ id: string; resourceType: string; assignedToUserId?: string | null; etaMinutes?: number | null; status: string }>;
  aiAssessments?: Array<{ id: string; model: string; confidence: number; score?: number | null; result: unknown; requiresHumanConfirmation: boolean }>;
};

export const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
export const wsBase = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:4000";

export function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("resqnet-token");
}

export function getStoredUser<T = { id: string; firstName: string; lastName: string; role: string }>() {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem("resqnet-user");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type") && !(init?.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.message ?? `Request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const severityClass: Record<string, string> = {
  LOW: "bg-emerald-100 text-emerald-800",
  MEDIUM: "bg-sky-100 text-sky-800",
  HIGH: "bg-amber-100 text-amber-800",
  CRITICAL: "bg-red-100 text-red-800",
};

export const statusClass: Record<string, string> = {
  RECEIVED: "bg-slate-100 text-slate-800",
  TRIAGE_COMPLETE: "bg-indigo-100 text-indigo-800",
  DISPATCHED: "bg-sky-100 text-sky-800",
  EN_ROUTE: "bg-cyan-100 text-cyan-800",
  ON_SCENE: "bg-violet-100 text-violet-800",
  RESOLVING: "bg-orange-100 text-orange-800",
  RESOLVED: "bg-emerald-100 text-emerald-800",
  CLOSED: "bg-slate-200 text-slate-700",
};
