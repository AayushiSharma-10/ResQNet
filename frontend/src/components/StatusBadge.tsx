import { severityClass, statusClass } from "@/lib/demo";

export function StatusBadge({ value, kind }: { value: string; kind: "status" | "severity" }) {
  const classes = kind === "severity" ? severityClass[value] : statusClass[value];
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${classes ?? "bg-slate-100 text-slate-700"}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}
