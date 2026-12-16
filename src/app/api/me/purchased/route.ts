import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEmployee, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";

const Body = z.object({ purchased: z.boolean() });

export const POST = handle(async (req: Request) => {
  const s = await requireEmployee(req);
  const { purchased } = Body.parse(await readJson(req));
  const me = await prisma.employee.findUniqueOrThrow({ where: { id: s.employeeId }, include: { givingAssignment: true } });
  if (!me.givingAssignment) throw new HttpError(409, "You don't have a giftee yet.");
  await prisma.employee.update({ where: { id: me.id }, data: { giftPurchased: purchased } });
  return json({ ok: true });
});
