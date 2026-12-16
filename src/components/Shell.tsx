import Link from "next/link";
import type { ReactNode } from "react";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-bold text-gold-300">
      <span aria-hidden className="text-2xl">🎅</span>
      <span className="text-lg tracking-tight text-white">Secret Santa</span>
    </Link>
  );
}

export function TopBar({ children, href }: { children?: ReactNode; href?: string }) {
  return (
    <header className="border-b-4 border-gold-500 bg-pine-800">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Brand href={href} />
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </header>
  );
}

export function CenteredCard({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        <div className="card w-full max-w-md border-t-4 border-t-santa-600 p-6 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
