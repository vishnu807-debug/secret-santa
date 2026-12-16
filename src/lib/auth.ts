/**
 * Sessions & access control.
 *
 * - A session is a random token stored in an HttpOnly cookie; the database keeps only its hash.
 * - Every API route calls requireManager() or requireEmployee() itself – access is enforced on the
 *   server for every request, never just by hiding buttons in the UI.
 */
import { cookies } from "next/headers";
import { prisma } from "./db";
import { hashToken, newToken } from "./tokens";
import { EMPLOYEE_SESSION_DAYS, MANAGER_SESSION_HOURS } from "./constants";

export const SESSION_COOKIE = "santa_session";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type SessionInfo =
  | { role: "MANAGER"; sessionId: string; admin: { id: string; email: string; name: string } }
  | { role: "EMPLOYEE"; sessionId: string; employeeId: string; eventId: string };

export async function createSession(role: "MANAGER" | "EMPLOYEE", subjectId: string) {
  const token = newToken();
  const ms = role === "MANAGER" ? MANAGER_SESSION_HOURS * 3600_000 : EMPLOYEE_SESSION_DAYS * 86_400_000;
  const expiresAt = new Date(Date.now() + ms);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      role,
      adminId: role === "MANAGER" ? subjectId : null,
      employeeId: role === "EMPLOYEE" ? subjectId : null,
      expiresAt,
    },
  });
  return { token, expiresAt };
}

export function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" && (!!process.env.VERCEL || (process.env.APP_URL ?? "").startsWith("https")),
    path: "/",
    expires: expiresAt,
  };
}

export async function getSessionByToken(token: string | undefined | null): Promise<SessionInfo | null> {
  if (!token) return null;
  const s = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { admin: true, employee: true },
  });
  if (!s || s.expiresAt < new Date()) return null;
  if (s.role === "MANAGER" && s.admin) {
    return { role: "MANAGER", sessionId: s.id, admin: { id: s.admin.id, email: s.admin.email, name: s.admin.name } };
  }
  if (s.role === "EMPLOYEE" && s.employee) {
    return { role: "EMPLOYEE", sessionId: s.id, employeeId: s.employee.id, eventId: s.employee.eventId };
  }
  return null;
}

function readCookie(req: Request, name: string) {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

/** For API route handlers. */
export function getSessionFromRequest(req: Request) {
  return getSessionByToken(readCookie(req, SESSION_COOKIE));
}

/** For server-rendered pages. */
export async function getSessionFromCookies() {
  return getSessionByToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Blocks cross-site form/fetch submissions (CSRF) on requests that change data. */
export function assertSameOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients; browsers always send Origin on POST/PUT/PATCH/DELETE
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    /* invalid */
  }
  if (!host || originHost !== host) throw new HttpError(403, "Cross-site request blocked");
}

export async function requireManager(req: Request) {
  assertSameOrigin(req);
  const s = await getSessionFromRequest(req);
  if (!s) throw new HttpError(401, "Please log in");
  if (s.role !== "MANAGER") throw new HttpError(403, "Event Manager access only");
  return s;
}

export async function requireEmployee(req: Request) {
  assertSameOrigin(req);
  const s = await getSessionFromRequest(req);
  if (!s) throw new HttpError(401, "Please log in");
  if (s.role !== "EMPLOYEE") throw new HttpError(403, "Employee access only");
  return s;
}

export function managerActor(s: { admin: { email: string } }) {
  return `manager:${s.admin.email}`;
}
