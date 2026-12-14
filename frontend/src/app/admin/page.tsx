"use client";

import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { apiFetch } from "@/lib/demo";

type User = { id: string; email: string; firstName: string; lastName: string; role: string; status: string };
type Audit = { id: string; action: string; entityType?: string | null; createdAt: string; userId?: string | null };

export default function AdminPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [logs, setLogs] = useState<Audit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", password: "", firstName: "", lastName: "", role: "RESPONDER" });

  const load = () => {
    Promise.all([
      apiFetch<{ users: User[] }>("/users"),
      apiFetch<{ logs: Audit[] }>("/users/audit"),
    ])
      .then(([userPayload, logPayload]) => {
        setUsers(userPayload.users);
        setLogs(logPayload.logs);
      })
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <WorkspaceShell>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-bold">Administrator console</h1>
        <p className="mt-2 text-slate-600">Manage staff accounts and review audit activity.</p>
        {error ? <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        <form
          className="mt-6 grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-6"
          onSubmit={async (event) => {
            event.preventDefault();
            await apiFetch("/users", { method: "POST", body: JSON.stringify(form) });
            setForm({ email: "", password: "", firstName: "", lastName: "", role: "RESPONDER" });
            load();
          }}
        >
          <input required placeholder="First name" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="rounded-lg border px-3 py-2" />
          <input required placeholder="Last name" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="rounded-lg border px-3 py-2" />
          <input required type="email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="rounded-lg border px-3 py-2" />
          <input required minLength={8} type="password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="rounded-lg border px-3 py-2" />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="rounded-lg border px-3 py-2">
            {["CITIZEN", "RESPONDER", "DISPATCHER", "HOSPITAL", "ADMINISTRATOR"].map((role) => <option key={role}>{role}</option>)}
          </select>
          <button className="rounded-lg bg-sky-700 font-semibold text-white">Create user</button>
        </form>
        <section className="mt-8 overflow-hidden rounded-xl border bg-white">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t">
                  <td className="px-4 py-3">{user.firstName} {user.lastName}</td>
                  <td className="px-4 py-3">{user.email}</td>
                  <td className="px-4 py-3">{user.role}</td>
                  <td className="px-4 py-3">
                    <select
                      value={user.status}
                      onChange={async (event) => {
                        await apiFetch(`/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ status: event.target.value }) });
                        load();
                      }}
                      className="rounded border px-2 py-1"
                    >
                      <option>ACTIVE</option>
                      <option>INACTIVE</option>
                      <option>SUSPENDED</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="mt-8 rounded-xl border bg-white p-4">
          <h2 className="font-semibold">Recent audit log</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {logs.map((log) => (
              <li key={log.id} className="flex justify-between border-b py-2">
                <span>{log.action} {log.entityType ? `· ${log.entityType}` : ""}</span>
                <span className="text-slate-500">{new Date(log.createdAt).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </WorkspaceShell>
  );
}
