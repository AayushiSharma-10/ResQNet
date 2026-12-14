"use client";

import { useEffect, useRef } from "react";

export type MapPoint = {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: "incident" | "resource" | "hospital" | "responder";
  extra?: string;
};

const colors: Record<MapPoint["kind"], string> = {
  incident: "#dc2626",
  resource: "#0284c7",
  hospital: "#059669",
  responder: "#7c3aed",
};

export function EmergencyMap({ points, center }: { points: MapPoint[]; center?: [number, number] }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let map: { remove: () => void } | null = null;
    let cancelled = false;

    void (async () => {
      const L = await import("leaflet");
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !el) return;
      el.innerHTML = "";
      const start = center ?? (points[0] ? [points[0].lat, points[0].lng] : [40.72, -74.0]);
      map = L.map(el).setView(start as [number, number], 13);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map as never);

      points.forEach((point) => {
        const icon = L.divIcon({
          className: "",
          html: `<div style="background:${colors[point.kind]};width:14px;height:14px;border-radius:999px;border:2px solid white;box-shadow:0 0 0 1px ${colors[point.kind]}"></div>`,
          iconSize: [14, 14],
        });
        L.marker([point.lat, point.lng], { icon })
          .addTo(map as never)
          .bindPopup(`<strong>${point.label}</strong>${point.extra ? `<br/>${point.extra}` : ""}`);
      });
    })();

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [points, center]);

  if (!points.length) {
    return <div className="flex h-80 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm text-slate-500">No mapped locations yet.</div>;
  }

  return <div ref={ref} className="h-80 w-full overflow-hidden rounded-xl border border-slate-200" />;
}
