"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, ConfirmDialog, Countdown, api, fmt, fromLocalInput, toLocalInput } from "@/components/ui";
import type { EventDTO } from "@/components/admin-types";

type Counts = { participants: number; joined: number; inDraw: number };
type Assignment = { giver: { name: string; email: string; department: string }; receiver: { name: string; email: string; department: string } };
type DrawAction = "run" | "redraw" | "lock";

export function Overview({ tz }: { tz: string }) {
  const [event, setEvent] = useState<EventDTO | null | undefined>(undefined);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<DrawAction | "assignments" | null>(null);
  const [busy, setBusy] = useState(false);
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ event: EventDTO | null; counts: Counts }>("/api/admin/event");
    setEvent(r.event);
    setCounts(r.counts ?? null);
  }, []);

  useEffect(() => {
    load().catch((e) => setMsg({ kind: "error", text: e.message }));
    const t = setInterval(() => load().catch(() => {}), 30_000); // keep status fresh (automatic draw)
    return () => clearInterval(t);
  }, [load]);

  async function doDraw(action: DrawAction) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ message: string }>("/api/admin/draw", { body: { action, confirm: true } });
      setMsg({ kind: "success", text: r.message });
      setAssignments(null);
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      setConfirm(null);
      load();
    }
  }

  async function showAssignments() {
    setBusy(true);
    try {
      const r = await api<{ assignments: Assignment[] }>("/api/admin/assignments");
      setAssignments(r.assignments);
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  if (event === undefined) return <p className="text-stone-500">Loading…</p>;
  if (event === null)
    return (
      <div className="space-y-4">
        <h1 className="h1">Create your Secret Santa event</h1>
        <EventForm tz={tz} onSaved={load} />
      </div>
    );

  const drawn = event.status === "DRAWN" || event.status === "FINAL";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="h1">{event.name}</h1>
          <p className="text-sm text-stone-600">
            Budget AED {event.budgetMin}–{event.budgetMax} · Exchange {fmt(event.exchangeDate, tz, false)} · Reveal {fmt(event.revealDate, tz)}
          </p>
        </div>
        <StatusBadge status={event.status} />
      </div>

      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Employees" value={counts?.participants ?? 0} />
        <Stat label="Joined" value={counts?.joined ?? 0} />
        <Stat label="In the draw" value={drawn ? (counts?.inDraw ?? 0) : "—"} />
      </div>

      {/* Draw status */}
      <section className="card space-y-4" aria-labelledby="draw-h">
        <h2 id="draw-h" className="h2">🎲 Draw</h2>
        {(event.status === "SETUP" || event.status === "DRAWING") && (
          <div className="space-y-2">
            <p>
              <strong>Scheduled for {fmt(event.drawAt, tz)}</strong> – the system runs it automatically. Everyone who joined by{" "}
              {fmt(event.joinDeadline, tz)} is included.
            </p>
            <Countdown to={event.drawAt} doneText="Running the draw…" />
          </div>
        )}
        {event.status === "BLOCKED" && (
          <Alert kind="error">
            <strong>The draw could not run.</strong> {event.drawError} Fix the problem (rules, participants or dates), then press “Run draw now”.
          </Alert>
        )}
        {drawn && (
          <p>
            <strong>Completed on {fmt(event.drawnAt, tz)}.</strong>{" "}
            {event.status === "FINAL" ? `Results locked on ${fmt(event.lockedAt, tz)}.` : "Results are not locked yet – you can still redraw."}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {(event.status === "SETUP" || event.status === "BLOCKED") && (
            <button className="btn-primary" onClick={() => setConfirm("run")} disabled={busy}>Run draw now</button>
          )}
          {event.status === "DRAWN" && (
            <>
              <button className="btn-danger" onClick={() => setConfirm("redraw")} disabled={busy}>Redraw</button>
              <button className="btn-green" onClick={() => setConfirm("lock")} disabled={busy}>Lock results</button>
            </>
          )}
        </div>
      </section>

      {/* Assignments (hidden) */}
      {drawn && (
        <section className="card space-y-3" aria-labelledby="as-h">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="as-h" className="h2">🤫 Assignments</h2>
            {assignments ? (
              <button className="btn-outline" onClick={() => setAssignments(null)}>Hide assignments</button>
            ) : (
              <button className="btn-outline" onClick={() => setConfirm("assignments")}>Show assignments</button>
            )}
          </div>
          {!assignments && <p className="text-sm text-stone-600">Hidden to keep the surprise. Viewing the list is recorded in the audit log.</p>}
          {assignments && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-stone-500">
                  <tr><th className="py-2 pr-4">Secret Santa</th><th className="py-2 pr-4" aria-label="gives to"></th><th className="py-2">Gifts to</th></tr>
                </thead>
                <tbody>
                  {assignments.map((a) => (
                    <tr key={a.giver.email} className="border-b border-stone-100">
                      <td className="py-2 pr-4">{a.giver.name} <span className="text-stone-400">· {a.giver.department}</span></td>
                      <td className="py-2 pr-4 text-gold-500">→</td>
                      <td className="py-2">{a.receiver.name} <span className="text-stone-400">· {a.receiver.department}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Settings */}
      <section className="card space-y-3" aria-labelledby="set-h">
        <h2 id="set-h" className="h2">⚙️ Event settings</h2>
        {drawn ? (
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Info k="Name" v={event.name} />
            <Info k="Budget" v={`AED ${event.budgetMin}–${event.budgetMax}`} />
            <Info k="Join by" v={fmt(event.joinDeadline, tz)} />
            <Info k="Draw" v={fmt(event.drawAt, tz)} />
            <Info k="Gift exchange" v={fmt(event.exchangeDate, tz)} />
            <Info k="Reveal" v={fmt(event.revealDate, tz)} />
            <p className="text-stone-500 sm:col-span-2">Settings are locked because the draw has run.</p>
          </dl>
        ) : (
          <EventForm tz={tz} event={event} onSaved={load} />
        )}
      </section>

      <EmailCheck />

      <DangerZone eventName={event.name} onDeleted={() => { setAssignments(null); setMsg({ kind: "success", text: "The event was deleted. You can create a new one." }); load(); }} />

      <ConfirmDialog
        open={confirm === "run"}
        title="Run the draw now?"
        confirmLabel="Run draw now"
        danger
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => doDraw("run")}
      >
        <p>This runs the draw immediately instead of waiting for the scheduled time. Everyone who has joined so far is included and will be emailed.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "redraw"}
        title="Redraw everything?"
        confirmLabel="Yes, redraw"
        danger
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => doDraw("redraw")}
      >
        <p>Everyone will get a <strong>new</strong> giftee and an email. Existing Q&amp;A messages and “gift purchased” marks are cleared.</p>
        <p>Only do this if something went wrong.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "lock"}
        title="Lock the results?"
        confirmLabel="Lock results"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => doDraw("lock")}
      >
        <p>After locking, <strong>Redraw is no longer possible</strong>. You can still add or remove people (“late changes”).</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm === "assignments"}
        title="Show all assignments?"
        confirmLabel="Show"
        busy={busy}
        onCancel={() => setConfirm(null)}
        onConfirm={showAssignments}
      >
        <p>This reveals who is Secret Santa for whom. Make sure nobody is looking at your screen. This view will be recorded in the audit log.</p>
      </ConfirmDialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="card border-l-4 border-l-gold-500 py-4">
      <div className="text-sm text-stone-500">{label}</div>
      <div className="text-3xl font-bold text-pine-800">{value}</div>
    </div>
  );
}

function Info({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-stone-500">{k}</dt>
      <dd className="font-medium">{v}</dd>
    </div>
  );
}

export function StatusBadge({ status }: { status: EventDTO["status"] }) {
  const map = {
    SETUP: ["Collecting participants", "bg-gold-100 text-stone-800"],
    DRAWING: ["Drawing…", "bg-gold-300 text-stone-900"],
    BLOCKED: ["Draw blocked", "bg-santa-100 text-santa-800"],
    DRAWN: ["Draw complete", "bg-pine-100 text-pine-800"],
    FINAL: ["Locked", "bg-pine-700 text-white"],
  } as const;
  const [label, cls] = map[status];
  return <span className={`badge px-3 py-1 text-sm ${cls}`}>{label}</span>;
}

function EventForm({ tz, event, onSaved }: { tz: string; event?: EventDTO; onSaved: () => void }) {
  const [f, setF] = useState(() => {
    const d = (days: number, hour: number) => {
      const x = new Date(Date.now() + days * 86_400_000);
      return toLocalInput(x.toISOString(), tz).slice(0, 11) + String(hour).padStart(2, "0") + ":00";
    };
    return event
      ? {
          name: event.name,
          budgetMin: String(event.budgetMin),
          budgetMax: String(event.budgetMax),
          joinDeadline: toLocalInput(event.joinDeadline, tz),
          drawAt: toLocalInput(event.drawAt, tz),
          exchangeDate: toLocalInput(event.exchangeDate, tz),
          revealDate: toLocalInput(event.revealDate, tz),
        }
      : { name: "Office Secret Santa", budgetMin: "50", budgetMax: "150", joinDeadline: d(7, 17), drawAt: d(8, 10), exchangeDate: d(15, 13), revealDate: d(15, 16) };
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          await api("/api/admin/event", {
            method: event ? "PUT" : "POST",
            body: {
              name: f.name,
              budgetMin: Number(f.budgetMin),
              budgetMax: Number(f.budgetMax),
              joinDeadline: fromLocalInput(f.joinDeadline, tz),
              drawAt: fromLocalInput(f.drawAt, tz),
              exchangeDate: fromLocalInput(f.exchangeDate, tz),
              revealDate: fromLocalInput(f.revealDate, tz),
            },
          });
          setMsg({ kind: "success", text: "Saved." });
          onSaved();
        } catch (err) {
          setMsg({ kind: "error", text: (err as Error).message });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="sm:col-span-2">
        <label className="label" htmlFor="ev-name">Event name</label>
        <input id="ev-name" className="input" required value={f.name} onChange={set("name")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-min">Budget min (AED)</label>
        <input id="ev-min" type="number" min={0} className="input" required value={f.budgetMin} onChange={set("budgetMin")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-max">Budget max (AED)</label>
        <input id="ev-max" type="number" min={1} className="input" required value={f.budgetMax} onChange={set("budgetMax")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-join">“Join by” deadline</label>
        <input id="ev-join" type="datetime-local" className="input" required value={f.joinDeadline} onChange={set("joinDeadline")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-draw">Draw date &amp; time (automatic)</label>
        <input id="ev-draw" type="datetime-local" className="input" required value={f.drawAt} onChange={set("drawAt")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-ex">Gift exchange</label>
        <input id="ev-ex" type="datetime-local" className="input" required value={f.exchangeDate} onChange={set("exchangeDate")} />
      </div>
      <div>
        <label className="label" htmlFor="ev-rev">Reveal (Santas revealed)</label>
        <input id="ev-rev" type="datetime-local" className="input" required value={f.revealDate} onChange={set("revealDate")} />
      </div>
      <p className="text-xs text-stone-500 sm:col-span-2">Times are in {tz}. Settings can be changed until the draw runs.</p>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn-green" disabled={busy}>{busy ? "Saving…" : event ? "Save changes" : "Create event"}</button>
        {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      </div>
    </form>
  );
}

function DangerZone({ eventName, onDeleted }: { eventName: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <section className="card space-y-3 border-santa-100" aria-labelledby="dz-h">
      <h2 id="dz-h" className="h2 text-santa-800">Danger zone</h2>
      <p className="text-sm text-stone-600">Delete this event and everything in it (participants, draw results, messages) – for example after a rehearsal. This can&apos;t be undone.</p>
      {!open ? (
        <button className="btn-danger" onClick={() => setOpen(true)}>Delete this event…</button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await api("/api/admin/event", { method: "DELETE", body: { confirmName: typed } });
              setOpen(false);
              setTyped("");
              onDeleted();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="label" htmlFor="dz-name">Type the event name <strong>{eventName}</strong> to confirm</label>
          <input id="dz-name" className="input max-w-md" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          <div className="flex gap-2">
            <button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" disabled={busy || typed.trim() !== eventName.trim()}>{busy ? "Deleting…" : "Delete event permanently"}</button>
          </div>
          {error && <Alert kind="error">{error}</Alert>}
        </form>
      )}
    </section>
  );
}

function EmailCheck() {
  const [status, setStatus] = useState<{ mode: "smtp" | "console" | "memory"; host: string | null; from: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  useEffect(() => {
    api<{ mode: "smtp" | "console" | "memory"; host: string | null; from: string | null }>("/api/admin/test-email").then(setStatus).catch(() => {});
  }, []);
  return (
    <section className="card space-y-3" aria-labelledby="em-h">
      <h2 id="em-h" className="h2">✉️ Email</h2>
      {status?.mode === "console" && (
        <Alert kind="warn">
          <strong>Email is not connected.</strong> No emails are sent (they are only written to the server logs), so employees can&apos;t receive invites or login
          links. Add the SMTP settings in Vercel → Settings → Environment Variables and redeploy.
        </Alert>
      )}
      {status?.mode === "smtp" && (
        <p className="text-sm text-stone-600">
          Sending through <strong>{status.host}</strong>
          {status.from ? <> as <strong>{status.from}</strong></> : null}. Send yourself a test to make sure it works.
        </p>
      )}
      <button
        className="btn-outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setResult(null);
          try {
            const r = await api<{ ok: boolean; to?: string; error?: string }>("/api/admin/test-email", { body: {} });
            setResult(r.ok ? { kind: "success", text: `Test email sent to ${r.to}. Check your inbox (and spam folder).` } : { kind: "error", text: r.error ?? "Failed" });
          } catch (e) {
            setResult({ kind: "error", text: (e as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Sending…" : "Send test email to me"}
      </button>
      {result && <Alert kind={result.kind}>{result.text}</Alert>}
    </section>
  );
}
