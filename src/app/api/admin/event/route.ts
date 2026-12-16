import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { getCurrentEvent } from "@/lib/event";
import { EventInput } from "@/lib/admin";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await getCurrentEvent();
  if (!ev) return json({ event: null });
  const [participants, joined, inDraw] = await Promise.all([
    prisma.employee.count({ where: { eventId: ev.id } }),
    prisma.employee.count({ where: { eventId: ev.id, joinedAt: { not: null } } }),
    prisma.assignment.count({ where: { eventId: ev.id } }),
  ]);
  return json({ event: ev, counts: { participants, joined, inDraw } });
});

/** Create a new event (when there is none, or the previous one is finished). */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const data = EventInput.parse(await readJson(req));
  const current = await getCurrentEvent();
  if (current && current.status !== "FINAL" && current.status !== "SETUP") {
    throw new HttpError(409, "Lock the current event's results before starting a new event.");
  }
  if (current && current.status === "SETUP") throw new HttpError(409, "An event already exists – edit it instead.");
  const ev = await prisma.event.create({ data });
  await audit(ev.id, managerActor(s), "EVENT_CREATED", { name: ev.name });
  return json({ event: ev }, 201);
});

/** Edit event settings – only until the draw runs. */
export const PUT = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await getCurrentEvent();
  if (!ev) throw new HttpError(404, "No event");
  if (!["SETUP", "BLOCKED"].includes(ev.status)) throw new HttpError(409, "The draw has already run – event settings are locked.");
  const data = EventInput.parse(await readJson(req));
  // Conditional update: fails if the draw started in the meantime.
  const r = await prisma.event.updateMany({
    where: { id: ev.id, status: { in: ["SETUP", "BLOCKED"] } },
    data: {
      ...data,
      status: "SETUP", // a BLOCKED event becomes schedulable again after the manager edits it
      drawError: ev.status === "BLOCKED" ? null : ev.drawError,
      // re-arm the join reminder if the draw date moves
      drawReminderSentAt: data.drawAt.getTime() !== ev.drawAt.getTime() ? null : ev.drawReminderSentAt,
    },
  });
  if (r.count !== 1) throw new HttpError(409, "The draw has already started – settings are locked.");
  await audit(ev.id, managerActor(s), "EVENT_UPDATED", {
    changes: Object.fromEntries(
      Object.entries(data).filter(([k, v]) => String(v) !== String(ev[k as keyof typeof ev])).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]),
    ),
  });
  return json({ event: await prisma.event.findUnique({ where: { id: ev.id } }) });
});

/**
 * Delete the current event and ALL its data (participants, results, messages).
 * For starting over after a rehearsal. The manager must type the event name to confirm.
 */
export const DELETE = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await getCurrentEvent();
  if (!ev) throw new HttpError(404, "No event");
  const { confirmName } = (await readJson(req)) as { confirmName?: string };
  if ((confirmName ?? "").trim() !== ev.name.trim()) throw new HttpError(400, "The name you typed doesn't match the event name.");
  if (ev.status === "DRAWING") throw new HttpError(409, "The draw is running – try again in a minute.");
  const counts = { employees: await prisma.employee.count({ where: { eventId: ev.id } }), assignments: await prisma.assignment.count({ where: { eventId: ev.id } }) };
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { assignment: { eventId: ev.id } } }),
    prisma.assignment.deleteMany({ where: { eventId: ev.id } }),
    prisma.exclusionPair.deleteMany({ where: { eventId: ev.id } }),
    prisma.employee.deleteMany({ where: { eventId: ev.id } }),
    prisma.department.deleteMany({ where: { eventId: ev.id } }),
    prisma.event.delete({ where: { id: ev.id } }),
  ]);
  // Kept (eventId null) so there is a permanent record of the deletion.
  await audit(null, managerActor(s), "EVENT_DELETED", { name: ev.name, status: ev.status, ...counts });
  return json({ ok: true });
});
