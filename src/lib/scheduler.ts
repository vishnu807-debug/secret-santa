import cron from "node-cron";
import { runScheduledJobs } from "./jobs";

const g = globalThis as unknown as { __santaScheduler?: boolean };
let running = false;

/** Start the built-in "every minute" timer (used when the app runs on a normal server). */
export function startScheduler() {
  // On Vercel there is no always-running server: the every-minute timer is external (see HOSTING.md).
  if (g.__santaScheduler || process.env.DISABLE_SCHEDULER === "1" || process.env.VERCEL) return;
  g.__santaScheduler = true;

  const tick = async () => {
    if (running) return; // never overlap two runs in the same process
    running = true;
    try {
      const log = await runScheduledJobs();
      for (const line of log) console.log(`[scheduler] ${line}`);
    } catch (err) {
      console.error("[scheduler] error:", err);
    } finally {
      running = false;
    }
  };

  cron.schedule("* * * * *", tick);
  setTimeout(tick, 5_000); // also check shortly after startup
  console.log("[scheduler] started – checking every minute for draws and reminders");
}
