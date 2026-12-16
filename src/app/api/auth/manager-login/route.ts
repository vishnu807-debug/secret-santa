import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { assertSameOrigin, createSession, HttpError, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { handle, readJson } from "@/lib/api";

const Body = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) });
// Used when the email is unknown, so the response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const { email, password } = Body.parse(await readJson(req));
  if (!(await rateLimit(`mgr-login:${clientIp(req)}`, 10, 15 * 60_000)) || !(await rateLimit(`mgr-login-email:${email}`, 5, 15 * 60_000))) {
    throw new HttpError(429, "Too many login attempts. Please wait 15 minutes.");
  }
  const admin = await prisma.admin.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok) throw new HttpError(401, "Wrong email or password.");
  const { token, expiresAt } = await createSession("MANAGER", admin.id);
  const res = NextResponse.json({ ok: true, redirect: "/admin" });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  return res;
});
