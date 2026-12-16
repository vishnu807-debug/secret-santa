"use client";
import { api } from "./ui";

export function LogoutButton({ className = "btn bg-white/10 text-white hover:bg-white/20" }: { className?: string }) {
  return (
    <button
      className={className}
      onClick={async () => {
        await api("/api/auth/logout", { method: "POST", body: {} }).catch(() => {});
        window.location.href = "/";
      }}
    >
      Log out
    </button>
  );
}
