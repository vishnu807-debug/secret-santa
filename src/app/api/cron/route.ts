import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runScheduledJobs } from "@/lib/jobs";

/**
 * For hosts without a long-running server (e.g. Vercel): call this every minute with
 *   Authorization: Bearer <CRON_SECRET>
 * Vercel Cron sends this header automatically when CRON_SECRET is set.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok =
    !!secret && secret.length >= 16 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const log = await runScheduledJobs();
  return NextResponse.json({ ok: true, log });
}

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
