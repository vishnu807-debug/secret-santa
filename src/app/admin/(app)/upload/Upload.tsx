"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, api } from "@/components/ui";
import type { EventDTO } from "@/components/admin-types";

interface Row {
  rowNumber: number;
  name: string;
  email: string;
  department: string;
  employeeCode: string;
  managerEmail: string;
  gender: string;
  ageRange: string;
  errors: string[];
  willUpdate: boolean;
}
type Field = "name" | "email" | "department" | "employeeCode" | "managerEmail" | "gender" | "ageRange";
const COLS: Array<[Field, string]> = [
  ["name", "Employee Name*"],
  ["email", "Email*"],
  ["department", "Department*"],
  ["employeeCode", "Employee ID"],
  ["managerEmail", "Manager Email"],
  ["gender", "Gender"],
  ["ageRange", "Age Range"],
];
interface Summary { added: number; updated: number; skipped: Row[]; invited: number; inviteFailed?: number; inviteError?: string | null }

function csvCell(v: string | number) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadErrorReport(rows: Row[]) {
  const header = ["Row", ...COLS.map((c) => c[1]), "Errors"];
  const lines = [header, ...rows.map((r) => [r.rowNumber, ...COLS.map(([k]) => r[k]), r.errors.join("; ")])].map((l) => l.map(csvCell).join(","));
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "secret-santa-import-errors.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Upload() {
  const [event, setEvent] = useState<EventDTO | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [sendInvites, setSendInvites] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    api<{ event: EventDTO }>("/api/admin/event").then((r) => setEvent(r.event)).catch((e) => setError(e.message));
  }, []);

  const closed = event && !["SETUP", "BLOCKED"].includes(event.status);
  const valid = rows?.filter((r) => r.errors.length === 0) ?? [];
  const invalid = rows?.filter((r) => r.errors.length > 0) ?? [];
  const shown = (onlyErrors ? invalid : rows) ?? [];

  async function upload(file: File) {
    setBusy(true);
    setError("");
    setSummary(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/import/preview", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setRows(data.rows);
      setDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revalidate() {
    if (!rows) return;
    setBusy(true);
    try {
      const r = await api<{ rows: Row[] }>("/api/admin/import/validate", { body: { rows } });
      setRows(r.rows);
      setDirty(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!rows) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<Summary>("/api/admin/import/commit", { body: { rows, sendInvites } });
      setSummary(r);
      setRows(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function edit(rowNumber: number, field: Field, value: string) {
    setRows((rs) => rs!.map((r) => (r.rowNumber === rowNumber ? { ...r, [field]: value } : r)));
    setDirty(true);
  }

  return (
    <div className="space-y-5">
      <h1 className="h1">Bulk employee upload</h1>

      {closed && (
        <Alert kind="warn">
          Bulk upload is closed because the draw has run. Add late joiners one by one on the <Link href="/admin/participants" className="underline">Participants</Link> page – they will be slotted into the draw.
        </Alert>
      )}

      <section className="card space-y-3">
        <h2 className="h2">1. Download the template</h2>
        <p className="text-sm text-stone-600">
          Columns: Employee Name*, Email*, Department*, Employee ID, Manager Email, Gender, Age Range (* = required). New department names are created automatically.
          Uploading the same email again <strong>updates</strong> that person instead of creating a duplicate.
        </p>
        <div className="flex flex-wrap gap-2">
          <a className="btn-outline" href="/api/admin/import/template?format=xlsx">⬇ Excel template (.xlsx)</a>
          <a className="btn-outline" href="/api/admin/import/template?format=csv">⬇ CSV template</a>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">2. Upload your file</h2>
        <input
          type="file"
          accept=".csv,.xlsx"
          disabled={busy || !!closed}
          aria-label="Choose a CSV or Excel file"
          className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-pine-700 file:px-4 file:py-2 file:font-semibold file:text-white"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) upload(f);
            e.target.value = "";
          }}
        />
        {busy && <p className="text-sm text-stone-500">Working…</p>}
        {error && <Alert kind="error">{error}</Alert>}
      </section>

      {rows && (
        <section className="card space-y-4">
          <h2 className="h2">3. Check the preview</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <span className="badge bg-pine-100 px-3 py-1 text-pine-800">✔ {valid.length} valid</span>
            <span className="badge bg-santa-100 px-3 py-1 text-santa-800">✖ {invalid.length} with errors</span>
            <span className="badge bg-gold-100 px-3 py-1 text-stone-800">↻ {valid.filter((r) => r.willUpdate).length} will update existing</span>
          </div>
          <p className="text-sm text-stone-600">You can fix errors by typing directly in the red cells, then press “Re-check rows”. Or import only the valid rows and skip the rest.</p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Show only rows with errors
          </label>
          <div className="overflow-x-auto rounded-lg border border-stone-200">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-stone-50 text-stone-500">
                <tr>
                  <th className="px-2 py-2">Row</th>
                  {COLS.map(([, l]) => <th key={l} className="px-2 py-2">{l}</th>)}
                  <th className="px-2 py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const bad = r.errors.length > 0;
                  return (
                    <tr key={r.rowNumber} className={bad ? "bg-santa-50" : "bg-pine-50"}>
                      <td className="px-2 py-1 text-stone-500">{r.rowNumber}</td>
                      {COLS.map(([k, l]) => (
                        <td key={k} className="px-1 py-1">
                          <input
                            aria-label={`Row ${r.rowNumber} ${l}`}
                            className={`w-full min-w-24 rounded border px-2 py-1 ${bad ? "border-santa-100 bg-white" : "border-transparent bg-transparent"}`}
                            value={r[k]}
                            onChange={(e) => edit(r.rowNumber, k, e.target.value)}
                          />
                        </td>
                      ))}
                      <td className="px-2 py-1 text-xs">
                        {bad ? (
                          <ul className="list-disc pl-4 text-santa-800">{r.errors.map((er) => <li key={er}>{er}</li>)}</ul>
                        ) : (
                          <span className="text-pine-700">{r.willUpdate ? "✔ Will update" : "✔ New"}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-outline" onClick={revalidate} disabled={busy}>↻ Re-check rows</button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={sendInvites} onChange={(e) => setSendInvites(e.target.checked)} /> Send invites now to newly added employees
            </label>
            <button className="btn-green" onClick={commit} disabled={busy || valid.length === 0 || dirty}>
              Import {valid.length} valid row{valid.length === 1 ? "" : "s"}
              {invalid.length ? ` (skip ${invalid.length})` : ""}
            </button>
            {dirty && <span className="text-sm text-santa-700">Re-check rows before importing.</span>}
          </div>
        </section>
      )}

      {summary && (
        <section className="card space-y-3 border-l-4 border-l-pine-600">
          <h2 className="h2">Import complete 🎉</h2>
          <p>
            <strong>{summary.added}</strong> added · <strong>{summary.updated}</strong> updated · <strong>{summary.skipped.length}</strong> skipped
            {summary.invited ? ` · ${summary.invited} invite(s) sent` : ""}
          </p>
          {!!summary.inviteFailed && (
            <Alert kind="error">
              {summary.inviteFailed} invite email(s) could not be sent – those people stay “Not invited”. {summary.inviteError} Fix email, then use
              “Invite everyone not yet invited” on the Participants page.
            </Alert>
          )}
          <div className="flex flex-wrap gap-2">
            {summary.skipped.length > 0 && (
              <button className="btn-outline" onClick={() => downloadErrorReport(summary.skipped)}>⬇ Download error report</button>
            )}
            {!summary.invited && summary.added > 0 && (
              <Link href="/admin/participants" className="btn-outline">Send invites later from Participants</Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
