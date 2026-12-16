"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";
import type { Participant } from "@/components/admin-types";

type Pair = { id: string; giver: { name: string; email: string }; receiver: { name: string; email: string } };
type RulesDTO = { noSameDepartment: boolean; noManagerReport: boolean; pairs: Pair[] };

export function Rules() {
  const [rules, setRules] = useState<RulesDTO | null>(null);
  const [people, setPeople] = useState<Participant[]>([]);
  const [giver, setGiver] = useState("");
  const [receiver, setReceiver] = useState("");
  const [bothWays, setBothWays] = useState(true);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([api<RulesDTO>("/api/admin/rules"), api<{ participants: Participant[] }>("/api/admin/participants")]);
    setRules(r);
    setPeople(p.participants);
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

  if (!rules) return <p className="text-stone-500">Loading…</p>;

  const toggle = (k: "noSameDepartment" | "noManagerReport") =>
    act(() => api("/api/admin/rules", { method: "PUT", body: { noSameDepartment: rules.noSameDepartment, noManagerReport: rules.noManagerReport, [k]: !rules[k] } }), "Rules saved.");

  return (
    <div className="space-y-5">
      <h1 className="h1">Exclusion rules</h1>
      <p className="text-sm text-stone-600">
        All rules are optional. They apply to the draw, any redraw, and late additions/removals. If the rules make a draw impossible, the draw does not run
        and you get an email naming the blocking rule.
      </p>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <section className="card space-y-4">
        <Toggle checked={rules.noSameDepartment} onChange={() => toggle("noSameDepartment")} label="No same-department matches" help="Nobody gets a colleague from their own department." />
        <Toggle
          checked={rules.noManagerReport}
          onChange={() => toggle("noManagerReport")}
          label="No manager ↔ direct-report matches"
          help="Uses the “Manager Email” column: managers and their direct reports never get each other."
        />
      </section>

      <section className="card space-y-4">
        <h2 className="h2">Custom pairs: “A must not get B”</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="r-a">A (Secret Santa)</label>
            <select id="r-a" className="input" value={giver} onChange={(e) => setGiver(e.target.value)}>
              <option value="">Choose…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.department})</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="r-b">must not get B</label>
            <select id="r-b" className="input" value={receiver} onChange={(e) => setReceiver(e.target.value)}>
              <option value="">Choose…</option>
              {people.filter((p) => p.id !== giver).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.department})</option>)}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={bothWays} onChange={(e) => setBothWays(e.target.checked)} /> Also “B must not get A”
        </label>
        <button
          className="btn-green"
          disabled={!giver || !receiver}
          onClick={() =>
            act(() => api("/api/admin/rules/pairs", { body: { giverId: giver, receiverId: receiver, bothWays } }), "Rule added.").then(() => {
              setGiver("");
              setReceiver("");
            })
          }
        >
          Add rule
        </button>
        <ul className="divide-y divide-stone-100">
          {rules.pairs.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><strong>{p.giver.name}</strong> must not get <strong>{p.receiver.name}</strong></span>
              <button className="btn-danger px-2 py-1 text-xs" onClick={() => act(() => api(`/api/admin/rules/pairs/${p.id}`, { method: "DELETE" }), "Rule removed.")}>Remove</button>
            </li>
          ))}
          {rules.pairs.length === 0 && <li className="py-2 text-sm text-stone-500">No custom rules.</li>}
        </ul>
      </section>
    </div>
  );
}

function Toggle({ checked, onChange, label, help }: { checked: boolean; onChange: () => void; label: string; help: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={onChange} />
      <span aria-hidden className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition peer-focus-visible:ring-2 peer-focus-visible:ring-pine-600 ${checked ? "bg-pine-600" : "bg-stone-300"}`}>
        <span className={`h-5 w-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} />
      </span>
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-stone-500">{help}</span>
      </span>
    </label>
  );
}
