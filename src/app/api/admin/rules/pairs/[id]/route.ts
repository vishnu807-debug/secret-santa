import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const pair = await prisma.exclusionPair.findFirst({
    where: { id: (await params).id, eventId: ev.id },
    include: { giver: true, receiver: true },
  });
  if (!pair) throw new HttpError(404, "Rule not found");
  await prisma.exclusionPair.delete({ where: { id: pair.id } });
  await audit(ev.id, managerActor(s), "RULE_PAIR_REMOVED", { giver: pair.giver.email, receiver: pair.receiver.email });
  return json({ ok: true });
});
