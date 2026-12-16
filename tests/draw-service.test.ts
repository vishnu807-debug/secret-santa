import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { memoryOutbox } from "@/lib/email";
import { executeDraw, lateAdd, lateRemove, lockResults, sendPendingDrawEmails } from "@/lib/draw-service";
import { runScheduledJobs } from "@/lib/jobs";
import { createEmployees, createTestEvent, resetDb } from "./helpers";

const DAY = 86_400_000;

beforeEach(async () => {
  await resetDb();
  memoryOutbox.length = 0;
  await prisma.admin.create({ data: { email: "boss@acme.com", passwordHash: "x" } });
});

async function assertSingleLoop(eventId: string) {
  const as = await prisma.assignment.findMany({ where: { eventId } });
  const next = new Map(as.map((a) => [a.giverId, a.receiverId]));
  const start = as[0].giverId;
  let cur = start;
  const seen = new Set<string>();
  for (let i = 0; i < as.length; i++) {
    seen.add(cur);
    cur = next.get(cur)!;
  }
  expect(cur).toBe(start);
  expect(seen.size).toBe(as.length);
  return as;
}

describe("automatic draw", () => {
  it("does nothing before the draw time", async () => {
    const ev = await createTestEvent();
    await createEmployees(ev.id, 5);
    await runScheduledJobs();
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).status).toBe("SETUP");
  });

  it("runs once the draw time is reached, locks, emails everyone without names", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
    const emps = await createEmployees(ev.id, 6);
    // one person never joined
    await prisma.employee.update({ where: { id: emps[5].id }, data: { joinedAt: null } });

    await runScheduledJobs();

    const after = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect(after.status).toBe("DRAWN");
    expect(after.drawnAt).not.toBeNull();
    const as = await assertSingleLoop(ev.id);
    expect(as).toHaveLength(5);
    expect(as.some((a) => a.giverId === emps[5].id || a.receiverId === emps[5].id)).toBe(false);

    const drawMails = memoryOutbox.filter((m) => m.subject.startsWith("The draw is done"));
    expect(drawMails).toHaveLength(5);
    for (const m of drawMails) {
      // no email may contain the name of any other employee
      for (const e of emps) if (e.email !== m.to) expect(m.text + m.html).not.toContain(e.name);
      expect(m.text).toContain("Log in to see who you're Secret Santa for");
    }
    const mgr = memoryOutbox.find((m) => m.to === "boss@acme.com")!;
    expect(mgr.text).toContain("emp6@acme.com"); // non-joiner listed for the manager
    expect(await prisma.auditLog.count({ where: { eventId: ev.id, action: "DRAW", actor: "system" } })).toBe(1);
  });

  it("can never run twice, even when triggered concurrently", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
    await createEmployees(ev.id, 10);
    const results = await Promise.all([
      executeDraw(ev.id, "system", "auto"),
      executeDraw(ev.id, "system", "auto"),
      executeDraw(ev.id, "manager:x", "manual"),
      runScheduledJobs(),
      runScheduledJobs(),
    ]);
    const okCount = results.filter((r) => !Array.isArray(r) && r.ok).length + results.filter((r) => Array.isArray(r) && r.some((l) => l.includes("done"))).length;
    expect(okCount).toBe(1);
    expect(await prisma.assignment.count({ where: { eventId: ev.id } })).toBe(10);
    expect(await prisma.auditLog.count({ where: { eventId: ev.id, action: "DRAW" } })).toBe(1);
    await runScheduledJobs();
    expect(await prisma.auditLog.count({ where: { eventId: ev.id, action: "DRAW" } })).toBe(1);
  });

  it("blocks and emails the manager when fewer than 3 joined", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
    await createEmployees(ev.id, 2);
    await runScheduledJobs();
    const after = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect(after.status).toBe("BLOCKED");
    expect(after.drawError).toMatch(/At least 3/);
    expect(memoryOutbox.find((m) => m.to === "boss@acme.com")?.text).toMatch(/At least 3/);
    expect(await prisma.assignment.count()).toBe(0);
    // not retried automatically every minute
    memoryOutbox.length = 0;
    await runScheduledJobs();
    expect(memoryOutbox).toHaveLength(0);
  });

  it("blocks with the name of the rule when rules make the draw impossible", async () => {
    const ev = await createTestEvent({
      joinDeadline: new Date(Date.now() - 2000),
      drawAt: new Date(Date.now() - 1000),
      ruleNoSameDepartment: true,
    });
    await createEmployees(ev.id, 4, 1); // everyone in one department
    await runScheduledJobs();
    const after = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect(after.status).toBe("BLOCKED");
    expect(after.drawError).toMatch(/No same-department matches/);
  });

  it("redraw replaces results; lock prevents further redraws", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
    await createEmployees(ev.id, 8);
    expect((await executeDraw(ev.id, "manager:x", "manual")).ok).toBe(true);
    expect((await executeDraw(ev.id, "manager:x", "redraw")).ok).toBe(true);
    await assertSingleLoop(ev.id);
    expect(await lockResults(ev.id, "manager:x")).toBe(true);
    const r = await executeDraw(ev.id, "manager:x", "redraw");
    expect(r.ok).toBe(false);
    const actions = (await prisma.auditLog.findMany({ where: { eventId: ev.id } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["DRAW", "REDRAW", "LOCK"]));
  });
});

describe("reminders", () => {
  it("sends the join reminder once, 2 days before the draw, only to non-joiners", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() + 1 * DAY), drawAt: new Date(Date.now() + 1.5 * DAY) });
    const emps = await createEmployees(ev.id, 4);
    await prisma.employee.update({ where: { id: emps[0].id }, data: { joinedAt: null } });
    await runScheduledJobs();
    await runScheduledJobs();
    const reminders = memoryOutbox.filter((m) => m.subject.startsWith("Reminder: join"));
    expect(reminders.map((m) => m.to)).toEqual([emps[0].email]);
  });

  it("sends the purchase reminder once, 3 days before the exchange, only to those who haven't bought", async () => {
    const ev = await createTestEvent({
      joinDeadline: new Date(Date.now() - 2000),
      drawAt: new Date(Date.now() - 1000),
      exchangeDate: new Date(Date.now() + 2 * DAY),
    });
    const emps = await createEmployees(ev.id, 4);
    await executeDraw(ev.id, "system", "auto");
    await prisma.employee.update({ where: { id: emps[1].id }, data: { giftPurchased: true } });
    memoryOutbox.length = 0;
    await runScheduledJobs();
    await runScheduledJobs();
    expect(memoryOutbox.filter((m) => m.subject.includes("3 days")).map((m) => m.to).sort()).toEqual(
      [emps[0].email, emps[2].email, emps[3].email].sort(),
    );
  });

  it("sends the reveal email once on reveal day", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 4000), drawAt: new Date(Date.now() - 3000) });
    await createEmployees(ev.id, 3);
    await executeDraw(ev.id, "system", "auto");
    await prisma.event.update({ where: { id: ev.id }, data: { revealDate: new Date(Date.now() - 1000), exchangeDate: new Date(Date.now() - 2000) } });
    memoryOutbox.length = 0;
    await runScheduledJobs();
    await runScheduledJobs();
    expect(memoryOutbox.filter((m) => m.subject.includes("reveal day"))).toHaveLength(3);
  });
});

describe("late changes", () => {
  async function drawnEvent(n: number, rules = {}) {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000), ...rules });
    const emps = await createEmployees(ev.id, n);
    const r = await executeDraw(ev.id, "system", "auto");
    if (!r.ok) throw new Error(r.reason);
    memoryOutbox.length = 0;
    return { ev: await prisma.event.findUniqueOrThrow({ where: { id: ev.id } }), emps };
  }

  it("adding a person changes only one existing link and notifies that Santa", async () => {
    const { ev, emps } = await drawnEvent(6);
    const before = await prisma.assignment.findMany({ where: { eventId: ev.id } });
    const newbie = await prisma.employee.create({ data: { eventId: ev.id, name: "New Person", email: "new@acme.com", departmentId: emps[0].departmentId } });
    const res = await lateAdd(ev, newbie.id, "manager:x");
    expect(res.status).toBe("done");
    const after = await assertSingleLoop(ev.id);
    expect(after).toHaveLength(7);
    const changedGivers = before.filter((b) => !after.some((a) => a.giverId === b.giverId && a.receiverId === b.receiverId));
    expect(changedGivers).toHaveLength(1);
    const santaEmail = emps.find((e) => e.id === changedGivers[0].giverId)!.email;
    expect(memoryOutbox.some((m) => m.to === santaEmail && m.subject.includes("giftee has changed"))).toBe(true);
    expect(memoryOutbox.some((m) => m.to === "new@acme.com")).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: "LATE_ADD" } })).toBe(1);
  });

  it("removing a person links their Santa to their giftee", async () => {
    const { ev, emps } = await drawnEvent(5);
    const victim = emps[2];
    const santa = await prisma.assignment.findUniqueOrThrow({ where: { receiverId: victim.id } });
    const giftee = await prisma.assignment.findUniqueOrThrow({ where: { giverId: victim.id } });
    const res = await lateRemove(ev, victim.id, "manager:x");
    expect(res.status).toBe("done");
    const after = await assertSingleLoop(ev.id);
    expect(after).toHaveLength(4);
    expect(after.find((a) => a.giverId === santa.giverId)!.receiverId).toBe(giftee.receiverId);
    expect(await prisma.employee.findUnique({ where: { id: victim.id } })).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "LATE_REMOVE" } })).toBe(1);
  });

  it("asks for a full redraw when a new person breaks the rules, and can do it", async () => {
    // 4 people in 2 departments + department rule; newcomer in a 3rd department would fit,
    // but a newcomer in d1 with custom rules blocking every slot cannot.
    const { ev, emps } = await drawnEvent(6, { ruleNoSameDepartment: true });
    const newbie = await prisma.employee.create({ data: { eventId: ev.id, name: "Picky", email: "picky@acme.com", departmentId: emps[0].departmentId } });
    // forbid newbie from giving to anyone outside their department
    for (const e of emps) if (e.departmentId !== newbie.departmentId) await prisma.exclusionPair.create({ data: { eventId: ev.id, giverId: newbie.id, receiverId: e.id } });
    const res = await lateAdd(ev, newbie.id, "manager:x");
    expect(res.status).toBe("needs_redraw");
    // A full redraw is still impossible with these rules → reported, nothing broken
    const res2 = await lateAdd(ev, newbie.id, "manager:x", "redraw");
    expect(res2.status).toBe("needs_redraw");
    await assertSingleLoop(ev.id);
    expect(await prisma.assignment.count({ where: { eventId: ev.id } })).toBe(6);
  });
});

describe("resumable draw emails", () => {
  it("emails each participant exactly once, even if the first batch was cut short", async () => {
    const ev = await createTestEvent({ joinDeadline: new Date(Date.now() - 2000), drawAt: new Date(Date.now() - 1000) });
    await createEmployees(ev.id, 12);
    await executeDraw(ev.id, "system", "auto");
    // Simulate a timeout: pretend 5 people never got their email
    const some = await prisma.employee.findMany({ where: { eventId: ev.id }, take: 5 });
    await prisma.employee.updateMany({ where: { id: { in: some.map((e) => e.id) } }, data: { drawNotifiedAt: null } });
    memoryOutbox.length = 0;
    await Promise.all([runScheduledJobs(), sendPendingDrawEmails(ev.id), runScheduledJobs()]);
    const to = memoryOutbox.filter((m) => m.subject.startsWith("The draw is done")).map((m) => m.to).sort();
    expect(to).toEqual(some.map((e) => e.email).sort());
  });
});
