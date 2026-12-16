import { prisma } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { requireEvent } from "@/lib/admin";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  const depts = await prisma.department.findMany({
    where: { eventId: ev.id },
    include: { _count: { select: { employees: true } } },
    orderBy: { name: "asc" },
  });
  return json({ departments: depts.map((d) => ({ id: d.id, name: d.name, employees: d._count.employees })) });
});
