import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

const Body = z.object({ fromId: z.string(), intoId: z.string() });

/** Merge: move everyone from one department into another, then delete the empty one. */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const { fromId, intoId } = Body.parse(await readJson(req));
  if (fromId === intoId) throw new HttpError(400, "Pick two different departments.");
  const [from, into] = await Promise.all([
    prisma.department.findFirst({ where: { id: fromId, eventId: ev.id } }),
    prisma.department.findFirst({ where: { id: intoId, eventId: ev.id } }),
  ]);
  if (!from || !into) throw new HttpError(404, "Department not found");
  await prisma.$transaction([
    prisma.employee.updateMany({ where: { departmentId: fromId }, data: { departmentId: intoId } }),
    prisma.department.delete({ where: { id: fromId } }),
  ]);
  await audit(ev.id, managerActor(s), "DEPARTMENT_MERGED", { from: from.name, into: into.name });
  return json({ ok: true });
});
