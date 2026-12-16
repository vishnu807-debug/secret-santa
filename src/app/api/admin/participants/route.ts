import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { EmployeeInput, findOrCreateDepartment, listParticipants, requireEvent, sendInvites } from "@/lib/admin";
import { isDrawn } from "@/lib/event";
import { lateAdd } from "@/lib/draw-service";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  const departments = await prisma.department.findMany({ where: { eventId: ev.id }, orderBy: { name: "asc" } });
  return json({ participants: await listParticipants(ev.id), departments });
});

/** Add one employee manually. After the draw this becomes a "late add" into the loop. */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const body = await readJson(req);
  const data = EmployeeInput.parse(body);
  if (ev.status === "DRAWING") throw new HttpError(409, "The draw is running – try again in a moment.");
  if (await prisma.employee.findUnique({ where: { eventId_email: { eventId: ev.id, email: data.email } } })) {
    throw new HttpError(409, "An employee with this email already exists.");
  }
  if (data.managerEmail && !(await prisma.employee.findUnique({ where: { eventId_email: { eventId: ev.id, email: data.managerEmail } } }))) {
    throw new HttpError(400, "Manager email doesn't match any employee.");
  }
  const dept = await findOrCreateDepartment(ev.id, data.department);
  const emp = await prisma.employee.create({
    data: {
      eventId: ev.id,
      name: data.name,
      email: data.email,
      employeeCode: data.employeeCode || null,
      managerEmail: data.managerEmail || null,
      departmentId: dept.id,
      gender: data.gender ?? null,
      ageRange: data.ageRange ?? null,
    },
  });
  await audit(ev.id, managerActor(s), "EMPLOYEE_ADDED", { employee: emp.email });

  if (isDrawn(ev.status)) {
    const result = await lateAdd(ev, emp.id, managerActor(s));
    return json({ employee: { id: emp.id }, lateChange: result }, 201);
  }
  const inv = body.sendInvite ? await sendInvites(ev, [emp.id]) : null;
  return json({ employee: { id: emp.id }, inviteError: inv && !inv.sent ? inv.error : null }, 201);
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
