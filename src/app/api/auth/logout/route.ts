import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { assertSameOrigin, getSessionFromRequest, SESSION_COOKIE } from "@/lib/auth";
import { handle } from "@/lib/api";

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const s = await getSessionFromRequest(req);
  if (s) await prisma.session.delete({ where: { id: s.sessionId } }).catch(() => {});
  const res = NextResponse.json({ ok: true, redirect: "/" });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", expires: new Date(0) });
  return res;
});
