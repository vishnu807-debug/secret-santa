"use client";
import { useState } from "react";
import { Alert, api } from "@/components/ui";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const r = await api<{ message: string }>("/api/auth/magic-link", { body: { email } });
          setMsg({ kind: "success", text: r.message });
        } catch (err) {
          setMsg({ kind: "error", text: (err as Error).message });
        } finally {
          setBusy(false);
        }
      }}
    >
      <div>
        <label htmlFor="email" className="label">Work email</label>
        <input id="email" type="email" required autoComplete="email" className="input py-3 text-base" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
      </div>
      <button className="btn-primary w-full py-3 text-base" disabled={busy}>
        {busy ? "Sending…" : "Email me a login link"}
      </button>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
    </form>
  );
}
