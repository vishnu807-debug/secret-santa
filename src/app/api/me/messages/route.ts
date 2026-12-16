import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEmployee, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Anonymous Q&A.
 *  to: "giftee" – I'm the Santa asking my giftee a question
 *  to: "santa"  – I'm the giftee replying to my (anonymous) Santa
 * The sender's identity is never stored in the message or returned. The manager has no
 * endpoint that reads message content.
 */
const Body = z.object({ to: z.enum(["giftee", "santa"]), body: z.string().trim().min(1).max(500) });

export const POST = handle(async (req: Request) => {
  const s = await requireEmployee(req);
  const { to, body } = Body.parse(await readJson(req));
  if (!(await rateLimit(`msg:${s.employeeId}`, 30, 60 * 60_000))) throw new HttpError(429, "That's a lot of messages – please try again later.");
  const me = await prisma.employee.findUniqueOrThrow({
    where: { id: s.employeeId },
    include: { event: true, givingAssignment: true, receivingAssignment: { include: { messages: true } } },
  });
  if (!["DRAWN", "FINAL"].includes(me.event.status)) throw new HttpError(409, "Messages open after the draw.");
  if (to === "giftee") {
    if (!me.givingAssignment) throw new HttpError(409, "You don't have a giftee.");
    await prisma.message.create({ data: { assignmentId: me.givingAssignment.id, fromRole: "SANTA", body } });
  } else {
    const a = me.receivingAssignment;
    if (!a) throw new HttpError(409, "You don't have a Secret Santa yet.");
    if (!a.messages.some((m) => m.fromRole === "SANTA")) throw new HttpError(409, "You can reply once your Secret Santa has asked something.");
    await prisma.message.create({ data: { assignmentId: a.id, fromRole: "GIFTEE", body } });
  }
  return json({ ok: true }, 201);
});
