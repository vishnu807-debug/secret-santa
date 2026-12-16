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
