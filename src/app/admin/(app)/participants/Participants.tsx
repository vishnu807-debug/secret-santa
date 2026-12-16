"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ConfirmDialog, Modal, api } from "@/components/ui";
import type { EventDTO, LateChange, Participant } from "@/components/admin-types";

const STAGES: Record<Participant["stage"], [string, string]> = {
  not_invited: ["Not invited", "bg-stone-100 text-stone-600"],
  invited: ["Invited", "bg-gold-100 text-stone-800"],
  joined: ["Joined", "bg-pine-50 text-pine-800"],
  profile_completed: ["Profile completed", "bg-pine-100 text-pine-800"],
  gift_purchased: ["Gift purchased 🎁", "bg-pine-700 text-white"],
};
const GENDER_LABEL: Record<string, string> = { MALE: "Male", FEMALE: "Female", UNDISCLOSED: "Prefer not to say" };

type Pending =
  | { kind: "remove"; p: Participant }
  | { kind: "late"; p: Participant; action: "add" | "remove"; info: Extract<LateChange, { status: "needs_redraw" }> }
  | null;

export function Participants() {
  const [list, setList] = useState<Participant[]>([]);
  const [depts, setDepts] = useState<{ id: string; name: string }[]>([]);
  const [event, setEvent] = useState<EventDTO | null>(null);
  const [dept, setDept] = useState("");
  const [stage, setStage] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ kind: "success" | "error" | "warn"; text: string } | null>(null);
  const [editing, setEditing] = useState<Participant | "new" | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, e] = await Promise.all([
      api<{ participants: Participant[]; departments: { id: string; name: string }[] }>("/api/admin/participants"),
      api<{ event: EventDTO }>("/api/admin/event"),
    ]);
    setList(p.participants);
    setDepts(p.departments);
    setEvent(e.event);
  }, []);
  useEffect(() => {
    load().catch((e) => setMsg({ kind: "error", text: e.message }));
  }, [load]);

  const drawn = event?.status === "DRAWN" || event?.status === "FINAL";
  const filtered = useMemo(
    () =>
      list.filter(
        (p) =>
          (!dept || p.departmentId === dept) &&
          (!stage || p.stage === stage) &&
          (!q || `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [list, dept, stage, q],
  );

  function handleLate(p: Participant, action: "add" | "remove", r: LateChange) {
    if (r.status === "done") setMsg({ kind: "success", text: r.message });
    else setPending({ kind: "late", p, action, info: r });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      load();
    }
  }

  const remove = (p: Participant, resolution?: "redraw" | "ignoreRules") =>
    run(async () => {
      setPending(null);
      const r = await api<{ lateChange?: LateChange }>(`/api/admin/participants/${p.id}${resolution ? `?resolution=${resolution}` : ""}`, { method: "DELETE" });
      if (r.lateChange) handleLate(p, "remove", r.lateChange);
      else setMsg({ kind: "success", text: `${p.name} was removed.` });
    });

  const lateAdd = (p: Participant, resolution?: "redraw" | "ignoreRules") =>
    run(async () => {
      setPending(null);
      const r = await api<{ lateChange: LateChange }>(`/api/admin/participants/${p.id}/late-add`, { body: { resolution } });
      handleLate(p, "add", r.lateChange);
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">Participants</h1>
        <div className="flex flex-wrap gap-2">
          {!drawn && (
            <button
              className="btn-outline"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await api<{ sent: number; failed: number; error: string | null }>("/api/admin/invites", { body: { target: "uninvited" } });
                  if (r.failed) setMsg({ kind: "error", text: `${r.sent} invite(s) sent, ${r.failed} failed. ${r.error ?? ""}` });
                  else setMsg({ kind: "success", text: `${r.sent} invite(s) sent.` });
                })
              }
            >
              ✉️ Invite everyone not yet invited
            </button>
          )}
          <button className="btn-primary" onClick={() => setEditing("new")}>+ Add employee</button>
        </div>
      </div>

      {drawn && (
        <Alert kind="info">
          The draw has run. Adding someone slots them into the loop (only one person&apos;s giftee changes); removing someone links their Santa to their
          giftee. Both are recorded in the audit log.
        </Alert>
      )}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="card grid gap-3 p-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="f-dept">Department</label>
          <select id="f-dept" className="input" value={dept} onChange={(e) => setDept(e.target.value)}>
            <option value="">All departments</option>
            {depts.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-stage">Status</label>
          <select id="f-stage" className="input" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">All statuses</option>
            {Object.entries(STAGES).map(([k, [l]]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="f-q">Search</label>
          <input id="f-q" className="input" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <p className="text-sm text-stone-500">
        Showing {filtered.length} of {list.length}
      </p>

      <div className="card overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-stone-50 text-stone-500">
            <tr>
              <th className="px-4 py-3">Employee</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Gender / age</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} className="border-b border-stone-100 align-top">
                <td className="px-4 py-3">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-stone-500">{p.email}</div>
                  {p.managerEmail && <div className="text-xs text-stone-400">Manager: {p.managerEmail}</div>}
                </td>
                <td className="px-4 py-3">{p.department}</td>
                <td className="px-4 py-3">
                  <span className={`badge ${STAGES[p.stage][1]}`}>{STAGES[p.stage][0]}</span>
                  {p.joinedLate && <div className="mt-1 text-xs text-santa-700">Joined after the deadline</div>}
                  {drawn && !p.inDraw && <div className="mt-1 text-xs text-santa-700">Not in the draw</div>}
                </td>
                <td className="px-4 py-3 text-stone-600">
                  {p.gender ? GENDER_LABEL[p.gender] : "—"} / {p.ageRange === "UNDISCLOSED" ? "Prefer not to say" : (p.ageRange ?? "—")}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-1">
                    {drawn && !p.inDraw && (
                      <button className="btn-green px-2 py-1 text-xs" disabled={busy} onClick={() => lateAdd(p)}>Add to draw</button>
                    )}
                    <button
                      className="btn-outline px-2 py-1 text-xs"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api(`/api/admin/participants/${p.id}/invite`, { body: {} });
                          setMsg({ kind: "success", text: `A new login link was sent to ${p.email}.` });
                        })
                      }
                    >
                      Resend link
                    </button>
                    <button className="btn-outline px-2 py-1 text-xs" onClick={() => setEditing(p)}>Edit</button>
                    <button className="btn-danger px-2 py-1 text-xs" disabled={busy} onClick={() => setPending({ kind: "remove", p })}>Remove</button>
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-stone-500">No employees match. Use “Bulk upload” or “Add employee”.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={editing !== null} title={editing === "new" ? "Add employee" : "Edit employee"} onClose={() => setEditing(null)}>
        {editing !== null && (
          <EmployeeForm
            key={editing === "new" ? "new" : editing.id}
            initial={editing === "new" ? null : editing}
            drawn={!!drawn}
            onDone={(text, late, created, inviteError) => {
              setEditing(null);
              if (late && created) handleLate(created, "add", late);
              else if (inviteError) setMsg({ kind: "error", text: `${text.replace(" and invited", "")} but the invite email could not be sent. ${inviteError}` });
              else setMsg({ kind: "success", text });
              load();
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={pending?.kind === "remove"}
        title={`Remove ${pending?.p.name}?`}
        confirmLabel="Remove"
        danger
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => pending && remove(pending.p)}
      >
        {drawn && pending?.p.inDraw ? (
          <p>Their Secret Santa will be linked directly to their giftee and notified by email.</p>
        ) : (
          <p>They will be removed from the event.</p>
        )}
      </ConfirmDialog>

      <Modal open={pending?.kind === "late"} title="This change breaks an exclusion rule" onClose={() => setPending(null)}>
        {pending?.kind === "late" && (
          <div className="space-y-4 text-sm">
            <Alert kind="warn">{pending.info.message}</Alert>
            <p>What would you like to do?</p>
            <div className="flex flex-col gap-2">
              {pending.info.redrawAllowed && (
                <button className="btn-primary" disabled={busy} onClick={() => (pending.action === "add" ? lateAdd(pending.p, "redraw") : remove(pending.p, "redraw"))}>
                  Do a full redraw (everyone gets a new giftee)
                </button>
              )}
              <button className="btn-outline" disabled={busy} onClick={() => (pending.action === "add" ? lateAdd(pending.p, "ignoreRules") : remove(pending.p, "ignoreRules"))}>
                {pending.action === "add" ? "Add them anyway (ignore the rule for this one link)" : "Remove anyway (ignore the rule for this one link)"}
              </button>
              <button className="btn-ghost" onClick={() => setPending(null)}>
                Cancel{pending.action === "add" ? " (they stay on the list but outside the draw)" : ""}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function EmployeeForm({
  initial,
  drawn,
  onDone,
}: {
  initial: Participant | null;
  drawn: boolean;
  onDone: (msg: string, late?: LateChange, created?: Participant, inviteError?: string | null) => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? "",
    email: initial?.email ?? "",
    department: initial?.department ?? "",
    employeeCode: initial?.employeeCode ?? "",
    managerEmail: initial?.managerEmail ?? "",
    gender: initial?.gender ?? "",
    ageRange: initial?.ageRange ?? "",
    sendInvite: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          if (initial) {
            await api(`/api/admin/participants/${initial.id}`, { method: "PATCH", body: f });
            onDone(`${f.name} was updated.`);
          } else {
            const r = await api<{ employee: { id: string }; lateChange?: LateChange; inviteError?: string | null }>("/api/admin/participants", { body: f });
            const created = { id: r.employee.id, name: f.name } as Participant;
            onDone(`${f.name} was added${f.sendInvite && !drawn ? " and invited" : ""}.`, r.lateChange, created, r.inviteError);
          }
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <div><label className="label" htmlFor="e-name">Name *</label><input id="e-name" className="input" required value={f.name} onChange={set("name")} /></div>
      <div><label className="label" htmlFor="e-email">Email *</label><input id="e-email" type="email" className="input" required value={f.email} onChange={set("email")} /></div>
      <div><label className="label" htmlFor="e-dept">Department *</label><input id="e-dept" className="input" required value={f.department} onChange={set("department")} /></div>
      <div><label className="label" htmlFor="e-code">Employee ID</label><input id="e-code" className="input" value={f.employeeCode} onChange={set("employeeCode")} /></div>
      <div className="sm:col-span-2"><label className="label" htmlFor="e-mgr">Manager email</label><input id="e-mgr" type="email" className="input" value={f.managerEmail} onChange={set("managerEmail")} /></div>
      <div>
        <label className="label" htmlFor="e-g">Gender</label>
        <select id="e-g" className="input" value={f.gender} onChange={set("gender")}>
          <option value="">—</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="UNDISCLOSED">Prefer not to say</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="e-a">Age range</label>
        <select id="e-a" className="input" value={f.ageRange} onChange={set("ageRange")}>
          <option value="">—</option><option>20s</option><option>30s</option><option>40s</option><option>50s+</option><option value="UNDISCLOSED">Prefer not to say</option>
        </select>
      </div>
      {!initial && !drawn && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={f.sendInvite} onChange={(e) => setF({ ...f, sendInvite: e.target.checked })} /> Send invite email now
        </label>
      )}
      {!initial && drawn && <p className="text-sm text-stone-600 sm:col-span-2">The draw has run: this person will be slotted into the loop and emailed straight away.</p>}
      {error && <div className="sm:col-span-2"><Alert kind="error">{error}</Alert></div>}
      <div className="sm:col-span-2"><button className="btn-green" disabled={busy}>{busy ? "Saving…" : initial ? "Save" : "Add employee"}</button></div>
    </form>
  );
}
