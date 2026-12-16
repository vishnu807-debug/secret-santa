import { z } from "zod";
import { prisma } from "./db";
import { HttpError } from "./auth";
import { getCurrentEvent } from "./event";
import { createMagicLink } from "./magic";
import { trySendEmail } from "./email";
import { emails } from "./email-templates";
import { AGE_RANGES, GENDERS } from "./constants";
import type { Event } from "@prisma/client";

export async function requireEvent(): Promise<Event> {
  const ev = await getCurrentEvent();
  if (!ev) throw new HttpError(404, "No event yet – create one first.");
  return ev;
}

export function participantStage(e: { invitedAt: Date | null; joinedAt: Date | null; profileCompletedAt: Date | null; giftPurchased: boolean }) {
  if (e.giftPurchased) return "gift_purchased";
  if (e.profileCompletedAt) return "profile_completed";
  if (e.joinedAt) return "joined";
  if (e.invitedAt) return "invited";
  return "not_invited";
}

/** Manager-only view of all participants (includes gender/age, which employees never see about others). */
export async function listParticipants(eventId: string) {
  const ev = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const list = await prisma.employee.findMany({
    where: { eventId },
    include: { department: true, givingAssignment: { select: { id: true } } },
    orderBy: [{ department: { name: "asc" } }, { name: "asc" }],
  });
  return list.map((e) => ({
    id: e.id,
    name: e.name,
    email: e.email,
    employeeCode: e.employeeCode,
    departmentId: e.departmentId,
    department: e.department.name,
    managerEmail: e.managerEmail,
    gender: e.gender,
    ageRange: e.ageRange,
    stage: participantStage(e),
    invitedAt: e.invitedAt,
    joinedAt: e.joinedAt,
    joinedLate: !!e.joinedAt && e.joinedAt > ev.joinDeadline,
    profileCompleted: !!e.profileCompletedAt,
    giftPurchased: e.giftPurchased,
    inDraw: !!e.givingAssignment,
  }));
}

/** Email login links. Someone is marked "Invited" only when their email really went out. */
export async function sendInvites(ev: Event, employeeIds: string[]) {
  let sent = 0;
  let failed = 0;
  let error: string | null = null;
  for (const id of employeeIds) {
    const e = await prisma.employee.findFirst({ where: { id, eventId: ev.id } });
    if (!e) continue;
    const link = await createMagicLink(e.id, { skipRateLimit: true });
    const r = await trySendEmail(emails.invite(e.email, e.name, ev, link));
    if (r.ok) {
      await prisma.employee.update({ where: { id: e.id }, data: { invitedAt: new Date() } });
      sent++;
    } else {
      failed++;
      error ??= r.error;
      if (failed >= 3 && sent === 0) break; // email is clearly not working – stop trying the rest
    }
  }
  return { sent, failed, error };
}

const optionalEnum = <T extends readonly [string, ...string[]]>(vals: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), z.enum(vals).nullable());

export const EmployeeInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().toLowerCase().email("Invalid email").max(200),
  department: z.string().trim().min(1, "Department is required").max(80),
  employeeCode: z.string().trim().max(40).optional().default(""),
  managerEmail: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().toLowerCase().email("Invalid manager email").max(200).optional()),
  gender: optionalEnum(GENDERS).optional(),
  ageRange: optionalEnum(AGE_RANGES).optional(),
});

export async function findOrCreateDepartment(eventId: string, name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  const all = await prisma.department.findMany({ where: { eventId } });
  const found = all.find((d) => d.name.toLowerCase() === clean.toLowerCase());
  return found ?? prisma.department.create({ data: { eventId, name: clean } });
}

const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date").transform((s) => new Date(s));

export const EventInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    budgetMin: z.coerce.number().int().min(0).max(100000),
    budgetMax: z.coerce.number().int().min(1).max(100000),
    joinDeadline: iso,
    drawAt: iso,
    exchangeDate: iso,
    revealDate: iso,
  })
  .refine((v) => v.budgetMin <= v.budgetMax, { message: "Minimum budget must not be above the maximum", path: ["budgetMin"] })
  .refine((v) => v.joinDeadline <= v.drawAt, { message: '"Join by" must be on or before the draw', path: ["joinDeadline"] })
  .refine((v) => v.drawAt < v.exchangeDate, { message: "The draw must be before the exchange date", path: ["drawAt"] })
  .refine((v) => v.exchangeDate <= v.revealDate, { message: "The reveal date must be on or after the exchange date", path: ["revealDate"] });
