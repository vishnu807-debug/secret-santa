"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, ConfirmDialog, api } from "@/components/ui";

type Dept = { id: string; name: string; employees: number };

export function Departments() {
  const [list, setList] = useState<Dept[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [from, setFrom] = useState("");
  const [into, setInto] = useState("");
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ departments: Dept[] }>("/api/admin/departments");
    setList(r.departments);
    setNames(Object.fromEntries(r.departments.map((d) => [d.id, d.name])));
  }, []);
  useEffect(() => {
    load().catch((e) => setMsg({ kind: "error", text: e.message }));
  }, [load]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await fn();
      setMsg({ kind: "success", text: ok });
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      load();
    }
  }
  const n = (id: string) => list.find((d) => d.id === id)?.name ?? "";

  return (
    <div className="space-y-5">
      <h1 className="h1">Departments</h1>
      <p className="text-sm text-stone-600">Departments are created automatically from uploads. Rename them here, or merge duplicates (e.g. “HR” and “Human Resources”).</p>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      <div className="card divide-y divide-stone-100 p-0">
        {list.map((d) => (
          <form
            key={d.id}
            className="flex flex-wrap items-center gap-3 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault();
              act(() => api(`/api/admin/departments/${d.id}`, { method: "PATCH", body: { name: names[d.id] } }), "Department renamed.");
            }}
          >
            <input aria-label={`Name of ${d.name}`} className="input max-w-xs flex-1" value={names[d.id] ?? ""} onChange={(e) => setNames({ ...names, [d.id]: e.target.value })} />
            <span className="text-sm text-stone-500">{d.employees} employee{d.employees === 1 ? "" : "s"}</span>
            {names[d.id] !== d.name && <button className="btn-green px-3 py-1">Save</button>}
          </form>
        ))}
        {list.length === 0 && <p className="px-4 py-6 text-stone-500">No departments yet.</p>}
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Merge departments</h2>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end">
          <div>
            <label className="label" htmlFor="m-from">Move everyone from</label>
            <select id="m-from" className="input" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">Choose…</option>
              {list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <span className="pb-2 text-center text-stone-400">→</span>
          <div>
            <label className="label" htmlFor="m-into">into</label>
            <select id="m-into" className="input" value={into} onChange={(e) => setInto(e.target.value)}>
              <option value="">Choose…</option>
              {list.filter((d) => d.id !== from).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <button className="btn-primary" disabled={!from || !into || from === into} onClick={() => setConfirmMerge(true)}>Merge</button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmMerge}
        title="Merge departments?"
        confirmLabel="Merge"
        onCancel={() => setConfirmMerge(false)}
        onConfirm={() => {
          setConfirmMerge(false);
          act(() => api("/api/admin/departments/merge", { body: { fromId: from, intoId: into } }), `Merged “${n(from)}” into “${n(into)}”.`).then(() => {
            setFrom("");
            setInto("");
          });
        }}
      >
        <p>Everyone in “{n(from)}” moves to “{n(into)}”, and “{n(from)}” is deleted.</p>
      </ConfirmDialog>
    </div>
  );
}
