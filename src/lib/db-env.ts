/**
 * Fill in database settings from whatever names the hosting platform provides.
 * Vercel's Neon integration creates DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED;
 * older Vercel Postgres projects use POSTGRES_PRISMA_URL / POSTGRES_URL_NON_POOLING.
 */
export function normalizeDatabaseEnv(env: Record<string, string | undefined> = process.env) {
  env.DATABASE_URL ||= env.POSTGRES_PRISMA_URL || env.POSTGRES_URL || "";
  env.DIRECT_URL ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL;

  // Neon's pooled address ("-pooler" in the host) runs PgBouncer: tell Prisma, and keep one
  // connection per serverless instance so we never exhaust the database's connection limit.
  try {
    const u = new URL(env.DATABASE_URL);
    if (u.hostname.includes("-pooler") && !u.searchParams.has("pgbouncer")) {
      u.searchParams.set("pgbouncer", "true");
      if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", "1");
      env.DATABASE_URL = u.toString();
    }
  } catch {
    /* not a URL – let Prisma report it */
  }
}
