import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ name: z.string().trim().min(1).max(80) });

/** Rename a department. */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const { id } = await params;
  const { name } = Body.parse(await readJson(req));
  const dept = await prisma.department.findFirst({ where: { id, eventId: ev.id } });
  if (!dept) throw new HttpError(404, "Department not found");
  const clash = (await prisma.department.findMany({ where: { eventId: ev.id } })).find(
    (d) => d.id !== id && d.name.toLowerCase() === name.toLowerCase(),
  );
  if (clash) throw new HttpError(409, `"${clash.name}" already exists – use Merge instead.`);
  await prisma.department.update({ where: { id }, data: { name } });
  await audit(ev.id, managerActor(s), "DEPARTMENT_RENAMED", { from: dept.name, to: name });
  return json({ ok: true });
});
