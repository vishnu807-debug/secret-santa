"use client";
import { useState } from "react";
import Link from "next/link";
import { Alert, api } from "@/components/ui";

/**
 * The link only logs you in after this button is pressed. That stops email security
 * scanners (which "click" links automatically) from using up the one-time link.
 */
export function VerifyButton({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-4">
      <button
        className="btn-primary w-full py-3 text-base"
        disabled={busy || !token}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const r = await api<{ redirect: string }>("/api/auth/verify", { body: { token } });
            window.location.href = r.redirect;
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        {busy ? "Logging in…" : "Continue to Secret Santa"}
      </button>
      {error && (
        <Alert kind="error">
          {error} <Link href="/login" className="font-semibold underline">Get a new link</Link>
        </Alert>
      )}
    </div>
  );
}
