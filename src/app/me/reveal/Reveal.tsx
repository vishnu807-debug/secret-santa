"use client";

import { useState } from "react";
import Link from "next/link";

const FLAKES = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i * 0.37) % 6,
  duration: 6 + ((i * 1.3) % 6),
  size: 10 + ((i * 7) % 16),
  char: ["❄", "✦", "❅", "★"][i % 4],
}));

export function Reveal({ santa }: { santa: { name: string; department: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-pine-900 to-pine-700 px-4 py-14 text-center text-white shadow-lg">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {FLAKES.map((f, i) => (
          <span
            key={i}
            className="absolute top-0 text-gold-300/80"
            style={{ left: `${f.left}%`, fontSize: f.size, animation: `snowfall ${f.duration}s linear ${f.delay}s infinite` }}
          >
            {f.char}
          </span>
        ))}
      </div>
      <div className="relative">
        <h1 className="text-3xl font-bold text-gold-300">Reveal day! 🎉</h1>
        {!open ? (
          <>
            <p className="mt-3 text-pine-100">Ready to find out who your Secret Santa was?</p>
            <button onClick={() => setOpen(true)} className="mt-8 inline-block text-8xl animate-wiggle" aria-label="Open the present">
              🎁
            </button>
            <p className="mt-2 text-sm text-pine-100">Tap the present</p>
          </>
        ) : (
          <div className="animate-pop-in mx-auto mt-8 max-w-sm rounded-2xl border-4 border-gold-400 bg-white p-8 text-stone-800 shadow-2xl" role="status">
            <div className="text-5xl" aria-hidden>🎅</div>
            <p className="mt-3 text-sm uppercase tracking-wide text-stone-500">Your Secret Santa was</p>
            <p className="mt-1 text-3xl font-bold text-santa-700">{santa.name}</p>
            <p className="text-stone-500">{santa.department}</p>
            <p className="mt-4 text-sm">Don&apos;t forget to say thank you! 💌</p>
          </div>
        )}
        <Link href="/me" className="mt-10 inline-block text-sm text-pine-100 underline">Back to my dashboard</Link>
      </div>
    </div>
  );
}
