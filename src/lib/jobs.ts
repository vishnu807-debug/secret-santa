/**
 * Everything that happens automatically. `runScheduledJobs()` is called every minute
 * (by node-cron inside the app, or by Vercel Cron / any external scheduler via /api/cron).
 * Every job is safe to run many times: each one first "claims" its work with a
 * conditional database update, so it can only happen once.
 */
import { prisma } from "./db";
import { audit } from "./audit";
import { emails } from "./email-templates";
import { sendMany } from "./email";
import { executeDraw, recoverStaleDraws, sendPendingDrawEmails } from "./draw-service";

const DAY = 86_400_000;

export async function runScheduledJobs(now = new Date()) {
  const log: string[] = [];
  await recoverStaleDraws();

  const events = await prisma.event.findMany({ where: { status: { in: ["SETUP", "DRAWN", "FINAL"] } } });
  for (const ev of events) {
    // 1. Automatic draw
    if (ev.status === "SETUP" && ev.drawAt <= now) {
      const out = await executeDraw(ev.id, "system", "auto");
      log.push(`draw ${ev.id}: ${out.ok ? `done (${out.participants} participants)` : out.reason}`);
      continue;
    }

    // 2. Reminder 2 days before the draw → employees who haven't joined (only while joining is still open)
    if (ev.status === "SETUP" && now.getTime() >= ev.drawAt.getTime() - 2 * DAY && now < ev.joinDeadline && !ev.drawReminderSentAt) {
      const claim = await prisma.event.updateMany({ where: { id: ev.id, drawReminderSentAt: null }, data: { drawReminderSentAt: now } });
      if (claim.count === 1) {
        const pending = await prisma.employee.findMany({ where: { eventId: ev.id, joinedAt: null } });
        await sendMany(pending.map((e) => emails.joinReminder(e.email, e.name, ev)));
        await audit(ev.id, "system", "REMINDER_JOIN", { recipients: pending.length });
        log.push(`join reminder ${ev.id}: ${pending.length}`);
      }
    }

    const drawn = ev.status === "DRAWN" || ev.status === "FINAL";

    // 2b. Finish any "draw is done" emails a previous run didn't get to
    if (drawn) {
      const n = await sendPendingDrawEmails(ev.id);
      if (n) log.push(`draw emails resumed ${ev.id}: ${n}`);
    }

    // 3. Reminder 3 days before the exchange → participants who haven't marked "Gift purchased"
    if (drawn && now.getTime() >= ev.exchangeDate.getTime() - 3 * DAY && now < ev.exchangeDate && !ev.exchangeReminderSentAt) {
      const claim = await prisma.event.updateMany({ where: { id: ev.id, exchangeReminderSentAt: null }, data: { exchangeReminderSentAt: now } });
      if (claim.count === 1) {
        const pending = await prisma.employee.findMany({
          where: { eventId: ev.id, giftPurchased: false, givingAssignment: { isNot: null } },
        });
        await sendMany(pending.map((e) => emails.purchaseReminder(e.email, e.name, ev)));
        await audit(ev.id, "system", "REMINDER_PURCHASE", { recipients: pending.length });
        log.push(`purchase reminder ${ev.id}: ${pending.length}`);
      }
    }

    // 4. Reveal day → tell participants they can see who their Santa was
    if (drawn && now >= ev.revealDate && !ev.revealEmailSentAt) {
      const claim = await prisma.event.updateMany({ where: { id: ev.id, revealEmailSentAt: null }, data: { revealEmailSentAt: now } });
      if (claim.count === 1) {
        const people = await prisma.employee.findMany({ where: { eventId: ev.id, receivingAssignment: { isNot: null } } });
        await sendMany(people.map((e) => emails.revealed(e.email, e.name)));
        await audit(ev.id, "system", "REVEAL", { recipients: people.length });
        log.push(`reveal ${ev.id}: ${people.length}`);
      }
    }
  }
  return log;
}
