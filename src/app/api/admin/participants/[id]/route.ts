import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { EmployeeInput, findOrCreateDepartment, requireEvent } from "@/lib/admin";
import { isDrawn } from "@/lib/event";
import { lateRemove } from "@/lib/draw-service";

type Ctx = { params: Promise<{ id: string }> };

async function findEmp(eventId: string, id: string) {
  const e = await prisma.employee.findFirst({ where: { id, eventId } });
  if (!e) throw new HttpError(404, "Employee not found");
  return e;
}

export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const emp = await findEmp(ev.id, (await params).id);
  const data = EmployeeInput.parse(await readJson(req));
  if (data.email !== emp.email && (await prisma.employee.findUnique({ where: { eventId_email: { eventId: ev.id, email: data.email } } }))) {
    throw new HttpError(409, "Another employee already uses this email.");
  }
  if (data.managerEmail && data.managerEmail === data.email) throw new HttpError(400, "Manager email can't be the employee's own email.");
  const dept = await findOrCreateDepartment(ev.id, data.department);
  await prisma.employee.update({
    where: { id: emp.id },
    data: {
      name: data.name,
      email: data.email,
      employeeCode: data.employeeCode || null,
      managerEmail: data.managerEmail || null,
      departmentId: dept.id,
      gender: data.gender ?? null,
      ageRange: data.ageRange ?? null,
    },
  });
  await audit(ev.id, managerActor(s), "EMPLOYEE_UPDATED", { employee: data.email });
  return json({ ok: true });
});

const Resolution = z.enum(["redraw", "ignoreRules"]).optional();

export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const emp = await findEmp(ev.id, (await params).id);
  if (ev.status === "DRAWING") throw new HttpError(409, "The draw is running – try again in a moment.");
  if (isDrawn(ev.status)) {
    const resolution = Resolution.parse(new URL(req.url).searchParams.get("resolution") ?? undefined);
    try {
      return json({ lateChange: await lateRemove(ev, emp.id, managerActor(s), resolution) });
    } catch (err) {
      throw new HttpError(409, (err as Error).message);
    }
  }
  await prisma.employee.delete({ where: { id: emp.id } });
  await audit(ev.id, managerActor(s), "EMPLOYEE_REMOVED", { employee: emp.email });
  return json({ ok: true });
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
