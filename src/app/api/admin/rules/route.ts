import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  const pairs = await prisma.exclusionPair.findMany({
    where: { eventId: ev.id },
    include: { giver: { select: { name: true, email: true } }, receiver: { select: { name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  return json({
    noSameDepartment: ev.ruleNoSameDepartment,
    noManagerReport: ev.ruleNoManagerReport,
    pairs: pairs.map((p) => ({ id: p.id, giver: p.giver, receiver: p.receiver })),
  });
});

const Body = z.object({ noSameDepartment: z.boolean(), noManagerReport: z.boolean() });

/** Rule switches. They apply to the next draw / redraw and to late changes. */
export const PUT = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  if (ev.status === "DRAWING") throw new HttpError(409, "The draw is running – try again in a moment.");
  const data = Body.parse(await readJson(req));
  await prisma.event.update({
    where: { id: ev.id },
    data: { ruleNoSameDepartment: data.noSameDepartment, ruleNoManagerReport: data.noManagerReport },
  });
  await audit(ev.id, managerActor(s), "RULES_UPDATED", data);
  return json({ ok: true });
});
