import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/tokens";
import { assertSameOrigin, createSession, HttpError, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { handle, readJson } from "@/lib/api";

const Body = z.object({ token: z.string().min(20).max(200) });

/** Exchange a magic-link token for a session. Each link works exactly once, within 15 minutes. */
export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  if (!(await rateLimit(`verify-ip:${clientIp(req)}`, 30, 15 * 60_000))) throw new HttpError(429, "Too many attempts. Please wait.");
  const { token } = Body.parse(await readJson(req));
  const tokenHash = hashToken(token);
  const now = new Date();

  // Atomic "use once": only succeeds if the link is unused and unexpired.
  const used = await prisma.magicLink.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (used.count !== 1) throw new HttpError(400, "This login link is invalid, already used or expired. Please request a new one.");

  const link = await prisma.magicLink.findUniqueOrThrow({ where: { tokenHash }, include: { employee: true } });
  if (!link.employee.joinedAt) {
    await prisma.employee.update({ where: { id: link.employeeId }, data: { joinedAt: now } });
  }
  const { token: sessionToken, expiresAt } = await createSession("EMPLOYEE", link.employeeId);
  const res = NextResponse.json({ ok: true, redirect: "/me" });
  res.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions(expiresAt));
  return res;
});
