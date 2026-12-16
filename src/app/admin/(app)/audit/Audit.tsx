"use client";

import { useEffect, useState } from "react";
import { Alert, api, fmt } from "@/components/ui";

type Log = { id: string; actor: string; action: string; details: string; createdAt: string };

function pretty(details: string) {
  try {
    const o = JSON.parse(details);
    return Object.entries(o)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") || "none" : typeof v === "object" ? JSON.stringify(v) : v}`)
      .join(" · ");
  } catch {
    return details;
  }
}

export function Audit({ tz }: { tz: string }) {
  const [logs, setLogs] = useState<Log[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ logs: Log[] }>("/api/admin/audit").then((r) => setLogs(r.logs)).catch((e) => setError(e.message));
  }, []);
  return (
    <div className="space-y-5">
      <h1 className="h1">Audit log</h1>
      <p className="text-sm text-stone-600">Every draw, redraw, lock, import and late change – who did it and when. (Q&amp;A message content is never logged.)</p>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-stone-50 text-stone-500">
            <tr><th className="px-4 py-3">When</th><th className="px-4 py-3">Who</th><th className="px-4 py-3">What</th><th className="px-4 py-3">Details</th></tr>
          </thead>
          <tbody>
            {logs?.map((l) => (
              <tr key={l.id} className="border-b border-stone-100 align-top">
                <td className="whitespace-nowrap px-4 py-2 text-stone-500">{fmt(l.createdAt, tz)}</td>
                <td className="px-4 py-2">{l.actor === "system" ? "⚙️ System" : l.actor.replace("manager:", "")}</td>
                <td className="px-4 py-2"><span className="badge bg-gold-100 text-stone-800">{l.action}</span></td>
                <td className="px-4 py-2 text-stone-600">{pretty(l.details)}</td>
              </tr>
            ))}
            {logs?.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-stone-500">Nothing yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
