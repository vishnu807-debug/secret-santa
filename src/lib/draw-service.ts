/**
 * Runs the draw against the database: picks participants, calls the pure algorithm
 * (lib/draw.ts), saves results, writes the audit log and sends emails.
 *
 * "Run only once" guarantee: before drawing we atomically flip the event's status from
 * SETUP/BLOCKED (or DRAWN for a redraw) to DRAWING with a single conditional UPDATE.
 * If two schedulers/servers/buttons try at the same moment, only one UPDATE matches –
 * the others see "0 rows changed" and stop. The Assignment table's unique giver/receiver
 * columns are a second safety net.
 */
import { prisma } from "./db";
import { audit } from "./audit";
import { emails } from "./email-templates";
import { sendEmail } from "./email";
import { createMagicLink } from "./magic";
import { findInsertion, planRemoval, runDraw, type DrawParticipant, type DrawRules } from "./draw";
import type { Event } from "@prisma/client";

export type DrawMode = "auto" | "manual" | "redraw";

export type DrawOutcome =
  | { ok: true; participants: number; excluded: number }
  | { ok: false; reason: string; skipped?: boolean };

async function managerEmails() {
  return (await prisma.admin.findMany({ select: { email: true } })).map((a) => a.email);
}

export async function loadRules(eventId: string): Promise<DrawRules> {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const pairs = await prisma.exclusionPair.findMany({ where: { eventId } });
  return {
    noSameDepartment: ev.ruleNoSameDepartment,
    noManagerReport: ev.ruleNoManagerReport,
    forbidden: pairs.map((p) => [p.giverId, p.receiverId]),
  };
}

type EmpWithDept = { id: string; name: string; email: string; departmentId: string; managerEmail: string | null; department: { name: string } };
export function toDrawParticipant(e: EmpWithDept): DrawParticipant {
  return { id: e.id, name: e.name, email: e.email, departmentId: e.departmentId, departmentName: e.department.name, managerEmail: e.managerEmail };
}

/**
 * Run (or re-run) the draw for an event.
 *  auto    – called by the scheduler when the draw time is reached
 *  manual  – "Run draw now" button (fallback)
 *  redraw  – "Redraw" button: replaces existing results (allowed until results are locked)
 */
export async function executeDraw(eventId: string, actor: string, mode: DrawMode): Promise<DrawOutcome> {
  const now = new Date();
  const fromStatuses = mode === "redraw" ? ["DRAWN"] : mode === "auto" ? ["SETUP"] : ["SETUP", "BLOCKED"];

  // 1. Claim the event (atomic). Only one caller can win.
  const claim = await prisma.event.updateMany({
    where: { id: eventId, status: { in: fromStatuses }, ...(mode === "auto" ? { drawAt: { lte: now } } : {}) },
    data: { status: "DRAWING", drawStartedAt: now },
  });
  if (claim.count !== 1) {
    return { ok: false, skipped: true, reason: "The draw is not available right now (it may have already run or be running)." };
  }

  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const previousStatus = mode === "redraw" ? "DRAWN" : "SETUP";

  try {
    // 2. Pick participants: everyone who joined by the deadline (+ anyone already in the loop on a redraw).
    const all = await prisma.employee.findMany({
      where: { eventId },
      include: { department: true, givingAssignment: true },
      orderBy: { createdAt: "asc" },
    });
    const inLoop = (e: (typeof all)[number]) => mode === "redraw" && !!e.givingAssignment;
    const joinedInTime = (e: (typeof all)[number]) => !!e.joinedAt && e.joinedAt <= ev.joinDeadline;
    const participants = all.filter((e) => joinedInTime(e) || inLoop(e));
    const excluded = all.filter((e) => !participants.includes(e));

    // 3. Run the algorithm.
    const result = runDraw(participants.map(toDrawParticipant), await loadRules(eventId));

    if (!result.ok) {
      await prisma.event.update({
        where: { id: eventId },
        data: { status: mode === "redraw" ? "DRAWN" : "BLOCKED", drawError: result.message, drawStartedAt: null },
      });
      await audit(eventId, actor, mode === "redraw" ? "REDRAW_FAILED" : "DRAW_FAILED", { reason: result.message, participants: participants.length });
      for (const to of await managerEmails()) await sendEmail(emails.managerDrawFailed(to, ev, result.message));
      return { ok: false, reason: result.message };
    }

    // 4. Save results + lock settings in ONE transaction.
    await prisma.$transaction(async (tx) => {
      await tx.assignment.deleteMany({ where: { eventId } }); // only non-empty on redraw (Q&A threads reset too)
      await tx.assignment.createMany({ data: result.pairs.map((p) => ({ eventId, ...p })) });
      await tx.employee.updateMany({ where: { eventId }, data: { giftPurchased: false, drawNotifiedAt: null } });
      await tx.event.update({
        where: { id: eventId },
        data: { status: "DRAWN", drawnAt: new Date(), drawError: null, drawStartedAt: null },
      });
      await audit(
        eventId,
        actor,
        mode === "redraw" ? "REDRAW" : "DRAW",
        { mode, participants: participants.length, excludedNotJoined: excluded.map((e) => e.email) },
        tx,
      );
    });

    // 5. Notify (never include the giftee's name in an email). If the host cuts this request
    //    short, the every-minute job sends whatever is left (see sendPendingDrawEmails).
    await sendPendingDrawEmails(eventId);
    const notJoined = excluded.map((e) => ({ name: e.name, email: e.email }));
    for (const to of await managerEmails()) await sendEmail(emails.managerDrawSucceeded(to, ev, participants.length, notJoined));

    return { ok: true, participants: participants.length, excluded: excluded.length };
  } catch (err) {
    // Unexpected error: release the claim so the draw can be tried again.
    await prisma.event.update({
      where: { id: eventId },
      data: { status: previousStatus, drawStartedAt: null, drawError: `Unexpected error: ${(err as Error).message}` },
    });
    await audit(eventId, actor, "DRAW_ERROR", { error: (err as Error).message });
    throw err;
  }
}

/** If a server crashed in the middle of a draw, release the claim after 10 minutes. */
export async function recoverStaleDraws() {
  const stale = await prisma.event.findMany({
    where: { status: "DRAWING", drawStartedAt: { lt: new Date(Date.now() - 10 * 60_000) } },
  });
  for (const ev of stale) {
    const hasAssignments = (await prisma.assignment.count({ where: { eventId: ev.id } })) > 0;
    await prisma.event.updateMany({
      where: { id: ev.id, status: "DRAWING" },
      data: { status: hasAssignments ? "DRAWN" : "SETUP", drawStartedAt: null },
    });
    await audit(ev.id, "system", "DRAW_RECOVERED", "A stuck draw was released after 10 minutes.");
  }
}

/** Lock the results: no more redraws. */
export async function lockResults(eventId: string, actor: string) {
  const r = await prisma.event.updateMany({
    where: { id: eventId, status: "DRAWN" },
    data: { status: "FINAL", lockedAt: new Date() },
  });
  if (r.count === 1) await audit(eventId, actor, "LOCK", "Results locked – redraw no longer possible.");
  return r.count === 1;
}

// ---------------------------------------------------------------------------
// Late changes (after the draw)
// ---------------------------------------------------------------------------

export type LateChangeResult =
  | { status: "done"; message: string }
  | { status: "needs_redraw"; message: string; redrawAllowed: boolean };

/**
 * Add an existing (newly created) employee to the loop after the draw.
 *  resolution "redraw"      – manager confirmed a full redraw
 *  resolution "ignoreRules" – manager chose to insert them even though a rule is broken
 */
export async function lateAdd(
  ev: Event,
  employeeId: string,
  actor: string,
  resolution?: "redraw" | "ignoreRules",
): Promise<LateChangeResult> {
  const newcomer = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, include: { department: true, givingAssignment: true } });
  if (newcomer.eventId !== ev.id) throw new Error("Employee belongs to another event");
  if (newcomer.givingAssignment) return { status: "done", message: `${newcomer.name} is already in the draw.` };

  if (resolution === "redraw") {
    if (ev.status !== "DRAWN") throw new Error("Results are locked – a full redraw is not possible.");
    // Mark as joined so the redraw includes them.
    await prisma.employee.update({ where: { id: employeeId }, data: { joinedAt: newcomer.joinedAt ?? ev.joinDeadline } });
    await audit(ev.id, actor, "LATE_ADD", { employee: newcomer.email, via: "full redraw" });
    const out = await executeDraw(ev.id, actor, "redraw");
    if (!out.ok) {
      await prisma.employee.update({ where: { id: employeeId }, data: { joinedAt: newcomer.joinedAt } });
      return { status: "needs_redraw", message: out.reason, redrawAllowed: false };
    }
    await sendInvite(employeeId, ev);
    return { status: "done", message: `Full redraw completed with ${out.participants} participants. Everyone was notified.` };
  }

  const links = await prisma.assignment.findMany({ where: { eventId: ev.id } });
  const members = await prisma.employee.findMany({ where: { id: { in: links.map((l) => l.giverId) } }, include: { department: true } });
  const byId = new Map(members.map((m) => [m.id, toDrawParticipant(m)]));
  const rules = await loadRules(ev.id);
  let link = findInsertion(links, toDrawParticipant(newcomer), byId, rules);

  if (!link) {
    if (resolution !== "ignoreRules") {
      return {
        status: "needs_redraw",
        message: `${newcomer.name} can't be slotted into the existing loop without breaking an exclusion rule.`,
        redrawAllowed: ev.status === "DRAWN",
      };
    }
    link = findInsertion(links, toDrawParticipant(newcomer), byId, { noSameDepartment: false, noManagerReport: false, forbidden: [] })!;
  }

  const x = byId.get(link.giverId)!;
  await prisma.$transaction(async (tx) => {
    await tx.assignment.delete({ where: { giverId: link.giverId } });
    await tx.assignment.create({ data: { eventId: ev.id, giverId: link.giverId, receiverId: newcomer.id } });
    await tx.assignment.create({ data: { eventId: ev.id, giverId: newcomer.id, receiverId: link.receiverId } });
    await tx.employee.update({ where: { id: newcomer.id }, data: { joinedAt: newcomer.joinedAt ?? new Date() } });
    await tx.employee.update({ where: { id: x.id }, data: { giftPurchased: false } });
    await audit(
      ev.id,
      actor,
      "LATE_ADD",
      { employee: newcomer.email, insertedAfter: x.email, rulesIgnored: resolution === "ignoreRules" },
      tx,
    );
  });

  await sendEmail(emails.gifteeChanged(x.email, x.name, ev));
  await sendInvite(employeeId, ev);
  return { status: "done", message: `${newcomer.name} was added to the loop. One person (${x.name}) got a new giftee and was notified.` };
}

async function sendInvite(employeeId: string, ev: Event) {
  const e = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } });
  const link = await createMagicLink(e.id, { skipRateLimit: true });
  await sendEmail(emails.invite(e.email, e.name, ev, link));
  await sendEmail(emails.drawDone(e.email, e.name, ev));
  await prisma.employee.update({ where: { id: e.id }, data: { invitedAt: new Date(), drawNotifiedAt: new Date() } });
}

/** Remove a person after the draw: their Santa now gifts their giftee. */
export async function lateRemove(
  ev: Event,
  employeeId: string,
  actor: string,
  resolution?: "redraw" | "ignoreRules",
): Promise<LateChangeResult> {
  const removed = await prisma.employee.findUniqueOrThrow({ where: { id: employeeId }, include: { givingAssignment: true } });
  if (removed.eventId !== ev.id) throw new Error("Employee belongs to another event");

  if (!removed.givingAssignment) {
    // Not in the loop – just delete.
    await prisma.employee.delete({ where: { id: employeeId } });
    await audit(ev.id, actor, "EMPLOYEE_REMOVED", { employee: removed.email, inDraw: false });
    return { status: "done", message: `${removed.name} was removed (they were not part of the draw).` };
  }

  const links = await prisma.assignment.findMany({ where: { eventId: ev.id } });
  const members = await prisma.employee.findMany({ where: { id: { in: links.map((l) => l.giverId) } }, include: { department: true } });
  const byId = new Map(members.map((m) => [m.id, toDrawParticipant(m)]));
  const plan = planRemoval(links, employeeId, byId, await loadRules(ev.id)); // throws if < 3 would remain

  if (plan.problem && resolution !== "ignoreRules") {
    if (resolution === "redraw") {
      if (ev.status !== "DRAWN") throw new Error("Results are locked – a full redraw is not possible.");
      await prisma.employee.delete({ where: { id: employeeId } });
      await audit(ev.id, actor, "LATE_REMOVE", { employee: removed.email, via: "full redraw" });
      const out = await executeDraw(ev.id, actor, "redraw");
      return out.ok
        ? { status: "done", message: `${removed.name} was removed and a full redraw was completed. Everyone was notified.` }
        : { status: "needs_redraw", message: out.reason, redrawAllowed: false };
    }
    const santa = byId.get(plan.santaId)!;
    const giftee = byId.get(plan.gifteeId)!;
    return {
      status: "needs_redraw",
      message: `Removing ${removed.name} would make ${santa.name} the Secret Santa for ${giftee.name}, which breaks the rule: ${plan.problem}.`,
      redrawAllowed: ev.status === "DRAWN",
    };
  }

  const santa = byId.get(plan.santaId)!;
  await prisma.$transaction(async (tx) => {
    await tx.assignment.deleteMany({ where: { OR: [{ giverId: employeeId }, { receiverId: employeeId }] } });
    await tx.employee.delete({ where: { id: employeeId } });
    await tx.assignment.create({ data: { eventId: ev.id, giverId: plan.santaId, receiverId: plan.gifteeId } });
    await tx.employee.update({ where: { id: plan.santaId }, data: { giftPurchased: false } });
    await audit(ev.id, actor, "LATE_REMOVE", { employee: removed.email, santaNowGifts: "re-linked", santa: santa.email, rulesIgnored: !!plan.problem }, tx);
  });
  await sendEmail(emails.gifteeChanged(santa.email, santa.name, ev));
  return { status: "done", message: `${removed.name} was removed. Their Secret Santa (${santa.name}) now gifts their giftee and was notified.` };
}

/**
 * Send "the draw is done" emails to participants who haven't had one yet.
 * Each person is claimed first (drawNotifiedAt), so nobody is emailed twice even if
 * two copies of the app run this at the same time. Called right after the draw and
 * again every minute by the scheduled job, so a batch cut short by a timeout resumes.
 */
export async function sendPendingDrawEmails(eventId: string, limit = 150) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  if (ev.status !== "DRAWN" && ev.status !== "FINAL") return 0;
  const pending = await prisma.employee.findMany({
    where: { eventId, drawNotifiedAt: null, givingAssignment: { isNot: null } },
    take: limit,
    orderBy: { createdAt: "asc" },
  });
  let sent = 0;
  const CONCURRENCY = 10;
  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    await Promise.all(
      pending.slice(i, i + CONCURRENCY).map(async (p) => {
        const claim = await prisma.employee.updateMany({ where: { id: p.id, drawNotifiedAt: null }, data: { drawNotifiedAt: new Date() } });
        if (claim.count === 1 && (await sendEmail(emails.drawDone(p.email, p.name, ev)))) sent++;
      }),
    );
  }
  return sent;
}
