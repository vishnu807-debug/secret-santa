import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent, sendInvites } from "@/lib/admin";

type Ctx = { params: Promise<{ id: string }> };

/** Resend a magic link to one employee. */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const emp = await prisma.employee.findFirst({ where: { id: (await params).id, eventId: ev.id } });
  if (!emp) throw new HttpError(404, "Employee not found");
  const r = await sendInvites(ev, [emp.id]);
  if (!r.sent) throw new HttpError(502, `The email to ${emp.email} could not be sent. ${r.error ?? ""}`);
  await audit(ev.id, managerActor(s), "INVITE_RESENT", { employee: emp.email });
  return json({ ok: true });
});
