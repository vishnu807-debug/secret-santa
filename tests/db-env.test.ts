import { describe, expect, it } from "vitest";
import { normalizeDatabaseEnv } from "@/lib/db-env";

describe("database settings from Vercel/Neon", () => {
  it("uses Neon's names and tunes the pooled address for serverless", () => {
    const env: Record<string, string | undefined> = {
      DATABASE_URL: "postgresql://u:p@ep-cool-1-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require",
      DATABASE_URL_UNPOOLED: "postgresql://u:p@ep-cool-1.eu-central-1.aws.neon.tech/neondb?sslmode=require",
    };
    normalizeDatabaseEnv(env);
    expect(env.DIRECT_URL).toBe(env.DATABASE_URL_UNPOOLED);
    const u = new URL(env.DATABASE_URL!);
    expect(u.searchParams.get("pgbouncer")).toBe("true");
    expect(u.searchParams.get("connection_limit")).toBe("1");
    expect(u.searchParams.get("sslmode")).toBe("require");
  });

  it("supports older Vercel Postgres names and leaves direct addresses alone", () => {
    const env: Record<string, string | undefined> = { POSTGRES_PRISMA_URL: "postgresql://u:p@host/db", POSTGRES_URL_NON_POOLING: "postgresql://u:p@host2/db" };
    normalizeDatabaseEnv(env);
    expect(env.DATABASE_URL).toBe("postgresql://u:p@host/db");
    expect(env.DIRECT_URL).toBe("postgresql://u:p@host2/db");
  });
});
