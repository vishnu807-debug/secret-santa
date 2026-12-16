"use client";
import { useState } from "react";
import { Alert, api } from "@/components/ui";

export function ManagerLoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const r = await api<{ redirect: string }>("/api/auth/manager-login", { body: { email, password } });
          window.location.href = r.redirect;
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <div>
        <label htmlFor="email" className="label">Email</label>
        <input id="email" type="email" required autoComplete="username" className="input py-2.5" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label htmlFor="password" className="label">Password</label>
        <input id="password" type="password" required autoComplete="current-password" className="input py-2.5" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <button className="btn-green w-full py-3 text-base" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
      {error && <Alert kind="error">{error}</Alert>}
    </form>
  );
}
