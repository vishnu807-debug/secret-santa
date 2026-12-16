/**
 * Rate limiting stored in the database, so it works even when the host runs many
 * copies of the app at once (as Vercel does). Old entries are cleaned up as we go.
 */
import { prisma } from "./db";

export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const since = new Date(Date.now() - windowMs);
  const count = await prisma.rateLimitHit.count({ where: { key, createdAt: { gt: since } } });
  if (count >= max) return false;
  await prisma.rateLimitHit.create({ data: { key } });
  // Occasional cleanup of entries older than a day
  if (Math.random() < 0.02) {
    await prisma.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => {});
  }
  return true;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
