import { prisma } from "./db";
import { MAGIC_LINK_MAX_PER_WINDOW, MAGIC_LINK_TTL_MS } from "./constants";
import { appUrl } from "./email-templates";
import { hashToken, newToken } from "./tokens";

export class RateLimitError extends Error {}

/**
 * Create a single-use login link for an employee (valid 15 minutes).
 * Rate limit: at most 3 links per employee per 15 minutes.
 */
export async function createMagicLink(employeeId: string, opts: { skipRateLimit?: boolean } = {}) {
  if (!opts.skipRateLimit) {
    const recent = await prisma.magicLink.count({
      where: { employeeId, createdAt: { gt: new Date(Date.now() - MAGIC_LINK_TTL_MS) } },
    });
    if (recent >= MAGIC_LINK_MAX_PER_WINDOW) throw new RateLimitError("Too many login links requested. Please wait 15 minutes.");
  }
  const token = newToken();
  await prisma.magicLink.create({
    data: { employeeId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS) },
  });
  return `${appUrl()}/auth/verify?token=${encodeURIComponent(token)}`;
}
