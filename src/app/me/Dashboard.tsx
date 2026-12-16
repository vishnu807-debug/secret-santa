"use client";

import { useState } from "react";
import Link from "next/link";
import { Alert, Countdown, api, fmt } from "@/components/ui";
import type { EmployeeDashboard } from "@/lib/employee-view";

type AiIdea = { name: string; category: string; approxPriceAED: number; reason: string };

export function Dashboard({ initial, tz }: { initial: EmployeeDashboard; tz: string }) {
  const [d, setD] = useState(initial);
  const [error, setError] = useState("");
  const refresh = async () => setD(await api<EmployeeDashboard>("/api/me"));
  const ev = d.event;
  const firstName = d.me.name.split(" ")[0];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Hi {firstName}! 👋</h1>
        <p className="text-sm text-stone-600">
          {ev.name} · Budget <strong>AED {ev.budgetMin}–{ev.budgetMax}</strong>
        </p>
      </div>
      {error && <Alert kind="error">{error}</Alert>}

      {/* ---------- Status card ---------- */}
      {ev.phase === "before_draw" && (
        <section className="card border-t-4 border-t-gold-500 text-center">
          <p className="text-sm font-semibold uppercase tracking-wide text-stone-500">Waiting for the draw</p>
          <p className="mt-1 mb-4">The names are drawn automatically on <strong>{fmt(ev.drawAt, tz)}</strong>.</p>
          <Countdown to={ev.drawAt} doneText="The draw is happening – refresh in a minute!" />
          {d.me.joinedInTime ? (
            <p className="mt-4 text-sm text-pine-700">✔ You&apos;re in! Fill in your profile below so your Santa knows what you like.</p>
          ) : (
            <Alert kind="warn">You joined after the “join by” deadline ({fmt(ev.joinDeadline, tz)}). Ask the Event Manager to add you.</Alert>
          )}
        </section>
      )}

      {ev.phase !== "before_draw" && !d.me.inDraw && (
        <Alert kind="warn">You&apos;re not part of this draw (you may have joined after the deadline). Contact the Event Manager if you&apos;d like to be added.</Alert>
      )}

      {ev.phase === "revealed" && d.santa && (
        <section className="card border-t-4 border-t-santa-600 text-center">
          <p className="text-lg font-semibold">🎉 It&apos;s reveal day!</p>
          <Link href="/me/reveal" className="btn-primary mt-3 px-6 py-3 text-base">Find out who your Secret Santa was</Link>
        </section>
      )}

      {d.giftee && (
        <>
          <section className="card overflow-hidden border-t-4 border-t-santa-600 p-0">
            <div className="bg-santa-600 px-5 py-4 text-white">
              <p className="text-sm uppercase tracking-wide text-santa-100">You are Secret Santa for</p>
              <p className="text-3xl font-bold">🎁 {d.giftee.name}</p>
              <p className="text-santa-100">{d.giftee.department}</p>
            </div>
            <div className="space-y-4 p-5">
              {new Date(ev.exchangeDate) > new Date() && (
                <div className="text-center">
                  <p className="mb-2 text-sm text-stone-600">Gift exchange on <strong>{fmt(ev.exchangeDate, tz)}</strong></p>
                  <Countdown to={ev.exchangeDate} doneText="It's gift exchange day! 🎄" />
                </div>
              )}
              <PurchasedToggle purchased={d.me.giftPurchased} onChange={refresh} onError={setError} />
              <GifteeProfile giftee={d.giftee} />
            </div>
          </section>

          <Suggestions suggestions={d.suggestions} moreAvailable={d.moreIdeasAvailable} />
        </>
      )}

      {ev.phase !== "before_draw" && (d.giftee || d.messages.withSanta.length > 0) && (
        <QA d={d} onSent={refresh} />
      )}

      <ProfileForm d={d} onSaved={refresh} drawn={ev.phase !== "before_draw"} />
    </div>
  );
}

function PurchasedToggle({ purchased, onChange, onError }: { purchased: boolean; onChange: () => void; onError: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`w-full rounded-xl border-2 px-4 py-3 text-left font-semibold transition ${purchased ? "border-pine-600 bg-pine-50 text-pine-800" : "border-stone-300 bg-white hover:border-pine-600"}`}
      aria-pressed={purchased}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/api/me/purchased", { body: { purchased: !purchased } });
          onChange();
        } catch (e) {
          onError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {purchased ? "✅ Gift purchased – nice work!" : "⬜ Mark gift as purchased"}
    </button>
  );
}

function GifteeProfile({ giftee }: { giftee: NonNullable<EmployeeDashboard["giftee"]> }) {
  const empty = !giftee.interests.length && !giftee.wishlist && !giftee.avoid;
  return (
    <div className="space-y-3">
      <h2 className="h2">About them</h2>
      {empty && <p className="text-sm text-stone-500">They haven&apos;t filled in their profile yet. Try asking them a question below – anonymously!</p>}
      {giftee.interests.length > 0 && (
        <div>
          <p className="text-sm font-medium text-stone-500">Interests</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {giftee.interests.map((i) => (
              <span key={i} className="badge bg-pine-100 px-3 py-1 text-sm text-pine-800">{i}</span>
            ))}
          </div>
        </div>
      )}
      {giftee.wishlist && (
        <div>
          <p className="text-sm font-medium text-stone-500">Wishlist</p>
          <p className="whitespace-pre-line">{giftee.wishlist}</p>
        </div>
      )}
      {giftee.avoid && (
        <div className="rounded-lg border border-santa-100 bg-santa-50 p-3">
          <p className="text-sm font-semibold text-santa-800">⚠️ Please avoid</p>
          <p className="whitespace-pre-line text-santa-800">{giftee.avoid}</p>
        </div>
      )}
    </div>
  );
}

const CAT_ICON: Record<string, string> = {
  Practical: "🧰",
  Fun: "🎲",
  Experience: "🎟️",
  "Food & treats": "🍫",
  "Desk & tech": "💻",
  Wellness: "🧘",
};

function Suggestions({ suggestions, moreAvailable }: { suggestions: EmployeeDashboard["suggestions"]; moreAvailable: boolean }) {
  const [more, setMore] = useState<AiIdea[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const groups = suggestions.reduce<Record<string, typeof suggestions>>((acc, s) => ((acc[s.category] ??= []).push(s), acc), {});

  return (
    <section className="card space-y-4">
      <h2 className="h2">💡 Gift ideas</h2>
      <p className="text-sm text-stone-500">Picked from our catalogue based on their interests and your budget. Prices are approximate.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(groups).map(([cat, items]) => (
          <div key={cat}>
            <h3 className="mb-2 text-sm font-semibold text-pine-800">{CAT_ICON[cat]} {cat}</h3>
            <ul className="space-y-2">
              {items.map((s) => (
                <li key={s.id} className="rounded-lg border border-stone-200 p-3">
                  <div className="font-medium">{s.name}</div>
                  <div className="text-sm text-gold-500">≈ AED {s.priceMin}–{s.priceMax}</div>
                  {s.why && <div className="text-xs text-pine-700">{s.why}</div>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {suggestions.length === 0 && <p className="text-sm text-stone-500">No catalogue items fit the budget and avoid-list – try asking your giftee!</p>}

      {moreAvailable && (
        <div className="space-y-3 border-t border-stone-100 pt-4">
          {!more && (
            <button
              className="btn-outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  setMore((await api<{ ideas: AiIdea[] }>("/api/me/more-ideas", { body: {} })).ideas);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Thinking…" : "✨ More ideas"}
            </button>
          )}
          <p className="text-xs text-stone-400">More ideas uses AI with anonymous info only (interests, age range, budget, avoid-list) – never names.</p>
          {error && <Alert kind="error">{error}</Alert>}
          {more && (
            <ul className="space-y-2">
              {more.map((m) => (
                <li key={m.name} className="rounded-lg border border-gold-300 bg-gold-100/40 p-3">
                  <div className="font-medium">{CAT_ICON[m.category] ?? "🎁"} {m.name}</div>
                  <div className="text-sm text-gold-500">≈ AED {Math.round(m.approxPriceAED)}</div>
                  <div className="text-xs text-stone-600">{m.reason}</div>
                </li>
              ))}
              {more.length === 0 && <li className="text-sm text-stone-500">No extra ideas this time.</li>}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Thread({ items, meLabel, otherLabel }: { items: EmployeeDashboard["messages"]["withGiftee"]; meLabel: string; otherLabel: string }) {
  return (
    <ul className="space-y-2">
      {items.map((m, i) => (
        <li key={i} className={`flex ${m.fromMe ? "justify-end" : "justify-start"}`}>
          <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.fromMe ? "bg-pine-700 text-white" : "bg-stone-100"}`}>
            <div className={`text-[11px] font-semibold ${m.fromMe ? "text-pine-100" : "text-stone-500"}`}>{m.fromMe ? meLabel : otherLabel}</div>
            <div className="whitespace-pre-line break-words">{m.body}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function SendBox({ to, placeholder, onSent }: { to: "giftee" | "santa"; placeholder: string; onSent: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        setError("");
        try {
          await api("/api/me/messages", { body: { to, body: text } });
          setText("");
          onSent();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex gap-2">
        <input aria-label={placeholder} className="input" maxLength={500} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn-green" disabled={busy || !text.trim()}>Send</button>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
    </form>
  );
}

function QA({ d, onSent }: { d: EmployeeDashboard; onSent: () => void }) {
  const fromSanta = d.messages.withSanta;
  return (
    <section className="card space-y-5">
      <h2 className="h2">🤫 Anonymous Q&amp;A</h2>
      {d.giftee && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-stone-600">Ask {d.giftee.name.split(" ")[0]} something (they won&apos;t know it&apos;s you)</h3>
          <Thread items={d.messages.withGiftee} meLabel="You (anonymous)" otherLabel={d.giftee.name} />
          <SendBox to="giftee" placeholder="e.g. Coffee or tea?" onSent={onSent} />
        </div>
      )}
      <div className="space-y-2 border-t border-stone-100 pt-4">
        <h3 className="text-sm font-semibold text-stone-600">Your Secret Santa asks…</h3>
        {fromSanta.length === 0 ? (
          <p className="text-sm text-stone-500">No questions from your Secret Santa yet.</p>
        ) : (
          <>
            <Thread items={fromSanta} meLabel="You" otherLabel="🎅 Your Secret Santa" />
            <SendBox to="santa" placeholder="Reply to your Secret Santa" onSent={onSent} />
          </>
        )}
      </div>
    </section>
  );
}

function ProfileForm({ d, onSaved, drawn }: { d: EmployeeDashboard; onSaved: () => void; drawn: boolean }) {
  const p = d.me.profile;
  const [open, setOpen] = useState(!d.me.profileCompleted && !drawn);
  const [gender, setGender] = useState(p.gender ?? "");
  const [ageRange, setAgeRange] = useState(p.ageRange ?? "");
  const [interests, setInterests] = useState<string[]>(p.interests);
  const [tag, setTag] = useState("");
  const [wishlist, setWishlist] = useState(p.wishlist);
  const [avoid, setAvoid] = useState(p.avoid);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const addTag = () => {
    const parts = tag.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (parts.length) setInterests([...new Set([...interests, ...parts])].slice(0, 20));
    setTag("");
  };

  return (
    <section className="card">
      <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="h2">📝 My profile {d.me.profileCompleted && <span className="badge ml-2 bg-pine-100 text-pine-800">completed</span>}</span>
        <span className="text-stone-400">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <form
          className="mt-4 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            try {
              await api("/api/me/profile", {
                method: "PUT",
                body: { gender: gender || null, ageRange: ageRange || null, interests, wishlist, avoid },
              });
              setMsg({ kind: "success", text: "Saved! Your Secret Santa will see your interests, wishlist and avoid-list." });
              onSaved();
            } catch (err) {
              setMsg({ kind: "error", text: (err as Error).message });
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-sm text-stone-500">Everything is optional. Gender and age range are <strong>never shown</strong> to your Santa – they only help pick better gift ideas.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-g">Gender</label>
              <select id="p-g" className="input" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">—</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="UNDISCLOSED">Prefer not to say</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="p-a">Age range</label>
              <select id="p-a" className="input" value={ageRange} onChange={(e) => setAgeRange(e.target.value)}>
                <option value="">—</option>
                <option>20s</option>
                <option>30s</option>
                <option>40s</option>
                <option>50s+</option>
                <option value="UNDISCLOSED">Prefer not to say</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-i">Interests</label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {interests.map((i) => (
                <button type="button" key={i} onClick={() => setInterests(interests.filter((x) => x !== i))} className="badge bg-pine-100 px-3 py-1 text-sm text-pine-800" aria-label={`Remove ${i}`}>
                  {i} ✕
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                id="p-i"
                className="input"
                placeholder="e.g. coffee, football, plants"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
              <button type="button" className="btn-outline" onClick={addTag}>Add</button>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="p-w">Wishlist</label>
            <textarea id="p-w" className="input min-h-20" maxLength={1000} value={wishlist} onChange={(e) => setWishlist(e.target.value)} placeholder="Things you'd love to get" />
          </div>
          <div>
            <label className="label" htmlFor="p-v">Please avoid (dislikes, allergies…)</label>
            <textarea id="p-v" className="input min-h-20" maxLength={1000} value={avoid} onChange={(e) => setAvoid(e.target.value)} placeholder="e.g. nuts (allergy), chocolate, scented things" />
          </div>
          <button className="btn-green" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
          {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
        </form>
      )}
    </section>
  );
}
