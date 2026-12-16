/**
 * Privacy & access-control tests against the REAL API route handlers.
 * They prove that, on the server:
 *   - an employee's responses contain only their own giftee, never other assignments
 *   - nobody learns their own Santa before the reveal date (but does after)
 *   - a giftee's gender / age range are never sent to their Santa
 *   - Q&A messages carry no sender identity
 *   - employees cannot reach any manager endpoint; logged-out users get 401
 *   - magic links are single-use, expire, and are rate-limited
 */
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { executeDraw } from "@/lib/draw-service";
import { createMagicLink } from "@/lib/magic";
import { hashToken } from "@/lib/tokens";
import { memoryOutbox } from "@/lib/email";
import { GET as meGET } from "@/app/api/me/route";
import { POST as messagesPOST } from "@/app/api/me/messages/route";
import { PUT as profilePUT } from "@/app/api/me/profile/route";
import { POST as verifyPOST } from "@/app/api/auth/verify/route";
import { POST as magicPOST } from "@/app/api/auth/magic-link/route";
import { GET as assignmentsGET } from "@/app/api/admin/assignments/route";
import { GET as participantsGET } from "@/app/api/admin/participants/route";
import { GET as auditGET } from "@/app/api/admin/audit/route";
import { POST as drawPOST } from "@/app/api/admin/draw/route";
import { GET as eventGET, DELETE as eventDELETE } from "@/app/api/admin/event/route";
import { createEmployees, createTestEvent, resetDb } from "./helpers";

const BASE = "http://localhost:3000";

function req(path: string, opts: { method?: string; token?: string; body?: unknown; origin?: string } = {}) {
  const headers: Record<string, string> = { host: "localhost:3000" };
  if (opts.token) headers.cookie = `${SESSION_COOKIE}=${opts.token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  if (opts.origin) headers.origin = opts.origin;
  return new Request(BASE + path, { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
}

async function tokenFor(employeeId: string) {
  return (await createSession("EMPLOYEE", employeeId)).token;
}

let emps: Awaited<ReturnType<typeof createEmployees>>;
let eventId: string;

async function setupDrawn(revealInPast = false) {
  const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
  eventId = ev.id;
  emps = await createEmployees(ev.id, 8);
  // Distinctive, unique profile data so leaks are easy to spot
  for (const [i, e] of emps.entries()) {
    await prisma.employee.update({
      where: { id: e.id },
      data: { name: `Zed${i}Unique Person${i}`, wishlist: `wish-${i}-xyz`, avoid: `avoid-${i}-xyz`, gender: "FEMALE", ageRange: "40s" },
    });
  }
  emps = await prisma.employee.findMany({ where: { eventId }, orderBy: { email: "asc" } }) as typeof emps;
  const r = await executeDraw(ev.id, "system", "auto");
  if (!r.ok) throw new Error(r.reason);
  if (revealInPast) {
    await prisma.event.update({ where: { id: ev.id }, data: { exchangeDate: new Date(Date.now() - 2000), revealDate: new Date(Date.now() - 1000) } });
  }
}

beforeEach(async () => {
  await resetDb();
  memoryOutbox.length = 0;
});

describe("employee API never leaks assignment data", () => {
  it("returns only the employee's own giftee, never other assignments or their Santa (before reveal)", async () => {
    await setupDrawn();
    const assignments = await prisma.assignment.findMany({ where: { eventId } });
    for (const me of emps) {
      const res = await meGET(req("/api/me", { token: await tokenFor(me.id) }));
      expect(res.status).toBe(200);
      const body = await res.json();
      const text = JSON.stringify(body);
      const gifteeId = assignments.find((a) => a.giverId === me.id)!.receiverId;
      const santaId = assignments.find((a) => a.receiverId === me.id)!.giverId;
      const giftee = emps.find((e) => e.id === gifteeId)!;
      const santa = emps.find((e) => e.id === santaId)!;

      expect(body.giftee.name).toBe(giftee.name);
      expect(body.santa).toBeNull();
      // Santa's identity appears nowhere in the response
      expect(text).not.toContain(santa.name);
      expect(text).not.toContain(santa.email);
      expect(text).not.toContain(santa.id);
      // Nobody else's data appears (except my giftee's public profile)
      for (const other of emps) {
        if (other.id === me.id) continue;
        expect(text).not.toContain(other.id); // no ids of anyone
        expect(text).not.toContain(other.email); // no emails of anyone
        if (other.id !== gifteeId) {
          expect(text).not.toContain(other.name);
          expect(text).not.toContain(`wish-${emps.indexOf(other)}-xyz`);
        }
      }
      // Assignment ids are never exposed
      for (const a of assignments) expect(text).not.toContain(a.id);
    }
  });

  it("never sends the giftee's gender or age range to their Santa", async () => {
    await setupDrawn();
    const body = await (await meGET(req("/api/me", { token: await tokenFor(emps[0].id) }))).json();
    expect(Object.keys(body.giftee).sort()).toEqual(["avoid", "department", "interests", "name", "wishlist"]);
    expect(JSON.stringify(body.giftee)).not.toMatch(/FEMALE|40s/);
  });

  it("shows nothing about assignments before the draw", async () => {
    const ev = await createTestEvent();
    const [a] = await createEmployees(ev.id, 4);
    const body = await (await meGET(req("/api/me", { token: await tokenFor(a.id) }))).json();
    expect(body.giftee).toBeNull();
    expect(body.santa).toBeNull();
    expect(body.suggestions).toEqual([]);
    expect(body.event.phase).toBe("before_draw");
  });

  it("reveals the Santa only on/after the reveal date", async () => {
    await setupDrawn(true);
    const me = emps[3];
    const santaId = (await prisma.assignment.findUniqueOrThrow({ where: { receiverId: me.id } })).giverId;
    const santa = emps.find((e) => e.id === santaId)!;
    const body = await (await meGET(req("/api/me", { token: await tokenFor(me.id) }))).json();
    expect(body.event.phase).toBe("revealed");
    expect(body.santa).toEqual({ name: santa.name, department: expect.any(String) });
    expect(JSON.stringify(body)).not.toContain(santa.email);
  });

  it("Q&A messages carry no identity; the giftee only sees 'Your Secret Santa'", async () => {
    await setupDrawn();
    const santa = emps[0];
    const a = await prisma.assignment.findUniqueOrThrow({ where: { giverId: santa.id } });
    const send = await messagesPOST(req("/api/me/messages", { method: "POST", token: await tokenFor(santa.id), body: { to: "giftee", body: "Coffee or tea?" } }));
    expect(send.status).toBe(201);
    const gifteeView = await (await meGET(req("/api/me", { token: await tokenFor(a.receiverId) }))).json();
    expect(gifteeView.messages.withSanta).toEqual([{ fromMe: false, body: "Coffee or tea?", createdAt: expect.any(String) }]);
    expect(JSON.stringify(gifteeView)).not.toContain(santa.name);
    // giftee can reply
    const reply = await messagesPOST(req("/api/me/messages", { method: "POST", token: await tokenFor(a.receiverId), body: { to: "santa", body: "Tea please" } }));
    expect(reply.status).toBe(201);
    const santaView = await (await meGET(req("/api/me", { token: await tokenFor(santa.id) }))).json();
    expect(santaView.messages.withGiftee.map((m: { body: string }) => m.body)).toEqual(["Coffee or tea?", "Tea please"]);
  });

  it("a giftee cannot message their Santa first (prevents fishing)", async () => {
    await setupDrawn();
    const res = await messagesPOST(req("/api/me/messages", { method: "POST", token: await tokenFor(emps[1].id), body: { to: "santa", body: "Who are you?" } }));
    expect(res.status).toBe(409);
  });
});

describe("access control", () => {
  const adminRoutes = [
    () => assignmentsGET(req("/api/admin/assignments", { token: undefined })),
    () => participantsGET(req("/api/admin/participants")),
    () => auditGET(req("/api/admin/audit")),
    () => eventGET(req("/api/admin/event")),
  ];

  it("logged-out users get 401 everywhere", async () => {
    await setupDrawn();
    for (const call of adminRoutes) expect((await call()).status).toBe(401);
    expect((await meGET(req("/api/me"))).status).toBe(401);
  });

  it("employees get 403 on every manager endpoint (incl. the assignment list)", async () => {
    await setupDrawn();
    const token = await tokenFor(emps[0].id);
    expect((await assignmentsGET(req("/api/admin/assignments", { token }))).status).toBe(403);
    expect((await participantsGET(req("/api/admin/participants", { token }))).status).toBe(403);
    expect((await auditGET(req("/api/admin/audit", { token }))).status).toBe(403);
    expect((await eventGET(req("/api/admin/event", { token }))).status).toBe(403);
    expect((await drawPOST(req("/api/admin/draw", { method: "POST", token, body: { action: "redraw", confirm: true } }))).status).toBe(403);
  });

  it("managers can see assignments, and the view is audited", async () => {
    await setupDrawn();
    const admin = await prisma.admin.create({ data: { email: "m@acme.com", passwordHash: "x" } });
    const { token } = await createSession("MANAGER", admin.id);
    const res = await assignmentsGET(req("/api/admin/assignments", { token }));
    expect(res.status).toBe(200);
    expect((await res.json()).assignments).toHaveLength(8);
    expect(await prisma.auditLog.count({ where: { action: "VIEW_ASSIGNMENTS" } })).toBe(1);
  });

  it("deleting an event needs the manager role and the exact name, and is audited", async () => {
    await setupDrawn();
    const empToken = await tokenFor(emps[0].id);
    expect((await eventDELETE(req("/api/admin/event", { method: "DELETE", token: empToken, body: { confirmName: "Test Santa" } }))).status).toBe(403);
    const admin = await prisma.admin.create({ data: { email: "m@acme.com", passwordHash: "x" } });
    const { token } = await createSession("MANAGER", admin.id);
    expect((await eventDELETE(req("/api/admin/event", { method: "DELETE", token, body: { confirmName: "wrong" } }))).status).toBe(400);
    expect((await eventDELETE(req("/api/admin/event", { method: "DELETE", token, body: { confirmName: "Test Santa" } }))).status).toBe(200);
    expect(await prisma.event.count()).toBe(0);
    expect(await prisma.employee.count()).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "EVENT_DELETED", eventId: null } })).toBe(1);
  });

  it("managers cannot use employee endpoints", async () => {
    const admin = await prisma.admin.create({ data: { email: "m@acme.com", passwordHash: "x" } });
    const { token } = await createSession("MANAGER", admin.id);
    expect((await meGET(req("/api/me", { token }))).status).toBe(403);
  });

  it("blocks cross-site (CSRF) requests", async () => {
    await setupDrawn();
    const token = await tokenFor(emps[0].id);
    const res = await profilePUT(
      req("/api/me/profile", { method: "PUT", token, origin: "https://evil.example", body: { gender: null, ageRange: null, interests: [], wishlist: "", avoid: "" } }),
    );
    expect(res.status).toBe(403);
  });

  it("expired sessions are rejected", async () => {
    await setupDrawn();
    const token = await tokenFor(emps[0].id);
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await meGET(req("/api/me", { token }))).status).toBe(401);
  });
});

describe("magic links", () => {
  it("are single-use and mark the employee as joined", async () => {
    const ev = await createTestEvent();
    const [e] = await createEmployees(ev.id, 3);
    await prisma.employee.update({ where: { id: e.id }, data: { joinedAt: null } });
    const link = await createMagicLink(e.id);
    const token = new URL(link).searchParams.get("token")!;
    const first = await verifyPOST(req("/api/auth/verify", { method: "POST", body: { token } }));
    expect(first.status).toBe(200);
    expect(first.headers.get("set-cookie")).toMatch(new RegExp(`${SESSION_COOKIE}=.+HttpOnly`, "i"));
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).joinedAt).not.toBeNull();
    const second = await verifyPOST(req("/api/auth/verify", { method: "POST", body: { token } }));
    expect(second.status).toBe(400);
  });

  it("expire after 15 minutes", async () => {
    const ev = await createTestEvent();
    const [e] = await createEmployees(ev.id, 3);
    const token = new URL(await createMagicLink(e.id)).searchParams.get("token")!;
    await prisma.magicLink.update({ where: { tokenHash: hashToken(token) }, data: { expiresAt: new Date(Date.now() - 1) } });
    expect((await verifyPOST(req("/api/auth/verify", { method: "POST", body: { token } }))).status).toBe(400);
  });

  it("only the hash is stored", async () => {
    const ev = await createTestEvent();
    const [e] = await createEmployees(ev.id, 3);
    const token = new URL(await createMagicLink(e.id)).searchParams.get("token")!;
    const rows = await prisma.magicLink.findMany();
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it("are rate-limited per email, and the response never reveals who is on the list", async () => {
    const ev = await createTestEvent();
    const [e] = await createEmployees(ev.id, 3);
    const ask = (email: string) => magicPOST(req("/api/auth/magic-link", { method: "POST", body: { email } }));
    const unknown = await ask("nobody@acme.com");
    const known = await ask(e.email);
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toEqual(await known.json());
    await ask(e.email);
    await ask(e.email);
    expect((await ask(e.email)).status).toBe(429); // 4th within 15 minutes
    expect(memoryOutbox.filter((m) => m.to === e.email)).toHaveLength(3);
  });
});
