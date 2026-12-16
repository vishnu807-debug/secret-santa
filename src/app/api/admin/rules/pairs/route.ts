import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent } from "@/lib/admin";

const Body = z.object({ giverId: z.string(), receiverId: z.string(), bothWays: z.boolean().optional() });

/** Add a custom rule: "A must not get B" (optionally also "B must not get A"). */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const { giverId, receiverId, bothWays } = Body.parse(await readJson(req));
  if (giverId === receiverId) throw new HttpError(400, "Pick two different people.");
  const people = await prisma.employee.findMany({ where: { id: { in: [giverId, receiverId] }, eventId: ev.id } });
  if (people.length !== 2) throw new HttpError(404, "Employee not found");
  const pairs: Array<[string, string]> = [[giverId, receiverId]];
  if (bothWays) pairs.push([receiverId, giverId]);
  for (const [g, r] of pairs) {
    await prisma.exclusionPair.upsert({
      where: { giverId_receiverId: { giverId: g, receiverId: r } },
      create: { eventId: ev.id, giverId: g, receiverId: r },
      update: {},
    });
  }
  const name = (id: string) => people.find((p) => p.id === id)!.email;
  await audit(ev.id, managerActor(s), "RULE_PAIR_ADDED", { giver: name(giverId), receiver: name(receiverId), bothWays: !!bothWays });
  return json({ ok: true }, 201);
});
