import { prisma } from "@/lib/db";
import { requireManager } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { requireEvent } from "@/lib/admin";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  const logs = await prisma.auditLog.findMany({ where: { eventId: ev.id }, orderBy: { createdAt: "desc" }, take: 500 });
  return json({ logs });
});
