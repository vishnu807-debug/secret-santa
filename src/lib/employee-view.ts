/**
 * PRIVACY BOUNDARY — the ONLY place that decides what an employee may see.
 *
 * Everything returned is built field-by-field (an allow-list), never by passing
 * database rows through. Rules enforced here, on the server:
 *   • an employee sees their OWN giftee only – never anyone else's assignment
 *   • an employee never learns who their own Secret Santa is before the reveal date
 *   • a giftee's gender and age range are never returned (only used to rank suggestions)
 *   • Q&A messages carry no sender identity, only "me" / "my Santa" / "my giftee"
 * tests/privacy.test.ts checks all of this against the real API endpoints.
 */
import { prisma } from "./db";
import { suggestGifts, type Suggestion } from "./suggestions";

export type Phase = "before_draw" | "drawn" | "revealed";

export interface EmployeeDashboard {
  me: {
    name: string;
    email: string;
    department: string;
    profile: { gender: string | null; ageRange: string | null; interests: string[]; wishlist: string; avoid: string };
    profileCompleted: boolean;
    giftPurchased: boolean;
    inDraw: boolean;
    joinedInTime: boolean;
  };
  event: {
    name: string;
    budgetMin: number;
    budgetMax: number;
    joinDeadline: string;
    drawAt: string;
    exchangeDate: string;
    revealDate: string;
    phase: Phase;
  };
  giftee: null | { name: string; department: string; interests: string[]; wishlist: string; avoid: string };
  suggestions: Suggestion[];
  santa: null | { name: string; department: string }; // only after the reveal date
  messages: {
    withGiftee: Array<{ fromMe: boolean; body: string; createdAt: string }>; // I am the Santa here
    withSanta: Array<{ fromMe: boolean; body: string; createdAt: string }>; // I am the giftee here
  };
  moreIdeasAvailable: boolean;
}

export function parseInterests(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function getEmployeeDashboard(employeeId: string, now = new Date()): Promise<EmployeeDashboard | null> {
  const me = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: {
      department: true,
      event: true,
      givingAssignment: {
        include: {
          receiver: { include: { department: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      },
      receivingAssignment: {
        include: {
          giver: { include: { department: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      },
    },
  });
  if (!me) return null;
  const ev = me.event;
  const drawn = ev.status === "DRAWN" || ev.status === "FINAL";
  const revealed = drawn && now >= ev.revealDate;
  const phase: Phase = !drawn ? "before_draw" : revealed ? "revealed" : "drawn";

  const giving = drawn ? me.givingAssignment : null;
  const receiving = drawn ? me.receivingAssignment : null;
  const r = giving?.receiver;

  return {
    me: {
      name: me.name,
      email: me.email,
      department: me.department.name,
      profile: {
        gender: me.gender,
        ageRange: me.ageRange,
        interests: parseInterests(me.interests),
        wishlist: me.wishlist,
        avoid: me.avoid,
      },
      profileCompleted: !!me.profileCompletedAt,
      giftPurchased: me.giftPurchased,
      inDraw: !!giving,
      joinedInTime: !!me.joinedAt && me.joinedAt <= ev.joinDeadline,
    },
    event: {
      name: ev.name,
      budgetMin: ev.budgetMin,
      budgetMax: ev.budgetMax,
      joinDeadline: ev.joinDeadline.toISOString(),
      drawAt: ev.drawAt.toISOString(),
      exchangeDate: ev.exchangeDate.toISOString(),
      revealDate: ev.revealDate.toISOString(),
      phase,
    },
    giftee: r
      ? {
          name: r.name,
          department: r.department.name,
          interests: parseInterests(r.interests),
          wishlist: r.wishlist,
          avoid: r.avoid,
        }
      : null,
    suggestions: r
      ? suggestGifts(
          { interests: parseInterests(r.interests), wishlist: r.wishlist, avoid: r.avoid, ageRange: r.ageRange, gender: r.gender },
          { min: ev.budgetMin, max: ev.budgetMax },
        )
      : [],
    santa: revealed && receiving ? { name: receiving.giver.name, department: receiving.giver.department.name } : null,
    messages: {
      withGiftee: (giving?.messages ?? []).map((m) => ({ fromMe: m.fromRole === "SANTA", body: m.body, createdAt: m.createdAt.toISOString() })),
      withSanta: (receiving?.messages ?? []).map((m) => ({ fromMe: m.fromRole === "GIFTEE", body: m.body, createdAt: m.createdAt.toISOString() })),
    },
    moreIdeasAvailable: !!r && !!process.env.ANTHROPIC_API_KEY,
  };
}
