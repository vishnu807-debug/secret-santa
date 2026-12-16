import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentEvent } from "@/lib/event";
import { createMagicLink, RateLimitError } from "@/lib/magic";
import { sendEmail } from "@/lib/email";
import { emails } from "@/lib/email-templates";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { assertSameOrigin, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";

const Body = z.object({ email: z.string().trim().toLowerCase().email().max(200) });

// Always answers the same way, so nobody can use this form to find out who works here.
const GENERIC = { ok: true, message: "If your email is on the Secret Santa list, a login link is on its way. It expires in 15 minutes." };

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  if (!(await rateLimit(`magic-ip:${clientIp(req)}`, 10, 15 * 60_000))) {
    throw new HttpError(429, "Too many requests. Please wait a few minutes and try again.");
  }
  const { email } = Body.parse(await readJson(req));
  const ev = await getCurrentEvent();
  if (!ev) return json(GENERIC);
  const emp = await prisma.employee.findUnique({ where: { eventId_email: { eventId: ev.id, email } } });
  if (!emp) return json(GENERIC);
  try {
    const link = await createMagicLink(emp.id);
    await sendEmail(emails.magicLink(emp.email, link));
  } catch (err) {
    if (err instanceof RateLimitError) throw new HttpError(429, err.message);
    throw err;
  }
  return json(GENERIC);
});
