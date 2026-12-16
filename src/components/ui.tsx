"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** fetch() wrapper: JSON in, JSON out, throws an Error with the server's message. */
export async function api<T = Record<string, unknown>>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export function Alert({ kind = "info", children }: { kind?: "info" | "error" | "success" | "warn"; children: ReactNode }) {
  const styles = {
    info: "border-pine-100 bg-pine-50 text-pine-900",
    success: "border-pine-600/30 bg-pine-50 text-pine-800",
    error: "border-santa-100 bg-santa-50 text-santa-800",
    warn: "border-gold-300 bg-gold-100 text-stone-800",
  }[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${styles}`}>
      {children}
    </div>
  );
}

/** Accessible confirmation dialog. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  danger,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(92vw,30rem)] rounded-2xl p-0 shadow-xl backdrop:bg-black/40"
    >
      <div className="p-6">
        <h2 className="h2 mb-3">{title}</h2>
        <div className="space-y-2 text-sm text-stone-700">{children}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-outline" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={danger ? "btn-primary" : "btn-green"} onClick={onConfirm} disabled={busy}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(94vw,40rem)] rounded-2xl p-0 shadow-xl backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
        <h2 className="h2">{title}</h2>
        <button className="btn-ghost px-2" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="max-h-[75vh] overflow-y-auto p-6">{children}</div>
    </dialog>
  );
}

/** Live countdown, e.g. "2d 4h 10m 05s". */
export function Countdown({ to, doneText = "Any moment now…" }: { to: string; doneText?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0); // start after mount (avoids server/browser clock mismatch)
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return <span className="tabular-nums">…</span>;
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return <span>{doneText}</span>;
  const s = Math.floor(ms / 1000);
  const parts = [
    { v: Math.floor(s / 86400), l: "days" },
    { v: Math.floor((s % 86400) / 3600), l: "hrs" },
    { v: Math.floor((s % 3600) / 60), l: "min" },
    { v: s % 60, l: "sec" },
  ];
  return (
    <span className="inline-flex gap-2 tabular-nums" aria-label={`${parts.map((p) => `${p.v} ${p.l}`).join(", ")} left`}>
      {parts.map((p) => (
        <span key={p.l} className="flex min-w-14 flex-col items-center rounded-lg bg-pine-800 px-2 py-1 text-gold-300">
          <span className="text-xl font-bold leading-tight">{String(p.v).padStart(2, "0")}</span>
          <span className="text-[10px] uppercase tracking-wide text-pine-100">{p.l}</span>
        </span>
      ))}
    </span>
  );
}

/** Dates are shown in the office time zone (passed from the server). */
export function fmt(d: string | Date | null | undefined, tz: string, withTime = true) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(d));
}

/** Convert an ISO date to the value a <input type="datetime-local"> expects, in the office time zone. */
export function toLocalInput(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

/** Convert a datetime-local value typed in the office time zone back to an ISO string. */
export function fromLocalInput(local: string, tz: string) {
  // Treat the typed value as UTC, then correct by the zone's offset at that moment.
  const asUtc = new Date(local + ":00Z");
  const offsetGuess = asUtc.getTime() - new Date(toLocalInput(asUtc.toISOString(), tz) + ":00Z").getTime();
  return new Date(asUtc.getTime() + offsetGuess).toISOString();
}
