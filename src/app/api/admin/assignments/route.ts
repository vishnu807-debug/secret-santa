import { prisma } from "@/lib/db";
import { managerActor, requireManager } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

/** Full assignment list – manager only. Every view is written to the audit log. */
export const GET = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const list = await prisma.assignment.findMany({
    where: { eventId: ev.id },
    include: {
      giver: { select: { name: true, email: true, department: { select: { name: true } } } },
      receiver: { select: { name: true, email: true, department: { select: { name: true } } } },
    },
  });
  await audit(ev.id, managerActor(s), "VIEW_ASSIGNMENTS", { count: list.length });
  return json({
    assignments: list
      .map((a) => ({
        giver: { name: a.giver.name, email: a.giver.email, department: a.giver.department.name },
        receiver: { name: a.receiver.name, email: a.receiver.email, department: a.receiver.department.name },
      }))
      .sort((x, y) => x.giver.name.localeCompare(y.giver.name)),
  });
});
