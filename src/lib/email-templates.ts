/**
 * All email texts in one place. IMPORTANT privacy rule: no email ever contains the
 * name of anyone's giftee or Secret Santa – people must log in to see that.
 */
import type { Email } from "./email";
import { formatDateTime, formatDate } from "./time";

/** Public address used in email links. On Vercel, falls back to the project's production domain. */
export const appUrl = () => {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/$/, "");
};

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(title: string, paragraphs: string[], button?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${escapeHtml(p)}</p>`).join("");
  const btn = button
    ? `<p style="margin:22px 0"><a href="${escapeHtml(button.url)}" style="background:#b91c1c;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">${escapeHtml(button.label)}</a></p><p style="font-size:12px;color:#666;word-break:break-all">Or copy this link: ${escapeHtml(button.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f6f1e7;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:#14532d;color:#fde68a;padding:18px 22px;border-radius:12px 12px 0 0;font-size:20px;font-weight:bold">🎅 ${escapeHtml(title)}</div>
<div style="background:#fff;padding:22px;border-radius:0 0 12px 12px;border-top:4px solid #d4a017">${body}${btn}</div>
<p style="font-size:11px;color:#888;text-align:center;margin-top:14px">Office Secret Santa · This is an automated message.</p>
</div></body></html>`;
}

function make(to: string, subject: string, title: string, paragraphs: string[], button?: { label: string; url: string }): Email {
  const text = [...paragraphs, button ? `${button.label}: ${button.url}` : ""].filter(Boolean).join("\n\n");
  return { to, subject, text, html: layout(title, paragraphs, button) };
}

type Ev = { name: string; joinDeadline: Date; drawAt: Date; exchangeDate: Date; revealDate: Date; budgetMin: number; budgetMax: number };

export const emails = {
  invite: (to: string, name: string, ev: Ev, link: string) =>
    make(
      to,
      `You're invited: ${ev.name} 🎁`,
      ev.name,
      [
        `Hi ${name},`,
        `You're invited to our office Secret Santa! Gift budget: AED ${ev.budgetMin}–${ev.budgetMax}.`,
        `Please join by ${formatDateTime(ev.joinDeadline)}. The draw happens automatically on ${formatDateTime(ev.drawAt)}.`,
        `Click the button to log in and fill in your profile (interests, wishlist, things to avoid). The link works once and expires in 15 minutes – if it has expired, just request a new one on the login page: ${appUrl()}/login`,
      ],
      { label: "Join Secret Santa", url: link },
    ),

  magicLink: (to: string, link: string) =>
    make(
      to,
      "Your Secret Santa login link",
      "Your login link",
      ["Click the button below to log in. The link works once and expires in 15 minutes.", "If you didn't ask for this, you can ignore this email."],
      { label: "Log in", url: link },
    ),

  drawDone: (to: string, name: string, ev: Ev) =>
    make(
      to,
      `The draw is done! 🎄 ${ev.name}`,
      "The draw is done!",
      [
        `Hi ${name},`,
        "The draw is done! Log in to see who you're Secret Santa for.",
        `Gift budget: AED ${ev.budgetMin}–${ev.budgetMax}. Gift exchange: ${formatDate(ev.exchangeDate)}.`,
        "Remember: keep it secret! 🤫",
      ],
      { label: "See who I'm gifting", url: `${appUrl()}/login` },
    ),

  gifteeChanged: (to: string, name: string, ev: Ev) =>
    make(
      to,
      `Update: your Secret Santa giftee has changed`,
      "Your giftee has changed",
      [
        `Hi ${name},`,
        `Because of a change in the participant list for ${ev.name}, you have a new giftee. Log in to see who it is.`,
        "If you already bought a gift, please contact the Event Manager.",
      ],
      { label: "See my new giftee", url: `${appUrl()}/login` },
    ),

  joinReminder: (to: string, name: string, ev: Ev) =>
    make(
      to,
      `Reminder: join ${ev.name} before ${formatDate(ev.joinDeadline)}`,
      "Don't miss out!",
      [
        `Hi ${name},`,
        `You haven't joined ${ev.name} yet. Join by ${formatDateTime(ev.joinDeadline)} to be included in the draw on ${formatDateTime(ev.drawAt)}.`,
      ],
      { label: "Join now", url: `${appUrl()}/login` },
    ),

  purchaseReminder: (to: string, name: string, ev: Ev) =>
    make(
      to,
      `3 days to the gift exchange 🎁`,
      "Gift exchange is coming!",
      [
        `Hi ${name},`,
        `The gift exchange is on ${formatDate(ev.exchangeDate)}. You haven't marked your gift as purchased yet.`,
        "Need ideas? Log in to see gift suggestions for your giftee.",
      ],
      { label: "Open Secret Santa", url: `${appUrl()}/login` },
    ),

  revealed: (to: string, name: string) =>
    make(
      to,
      "Who was your Secret Santa? 🎅 It's reveal day!",
      "Reveal day!",
      [`Hi ${name},`, "The wait is over – log in to find out who your Secret Santa was!"],
      { label: "Reveal my Santa", url: `${appUrl()}/login` },
    ),

  // ----- to the Event Manager -----
  managerDrawFailed: (to: string, ev: Ev, reason: string) =>
    make(
      to,
      `⚠️ Secret Santa draw could not run – ${ev.name}`,
      "The draw did not run",
      [
        `The scheduled draw for "${ev.name}" did not run.`,
        `Reason: ${reason}`,
        "Nothing has been sent to employees. Fix the problem in the manager dashboard, then press \"Run draw now\".",
      ],
      { label: "Open manager dashboard", url: `${appUrl()}/admin` },
    ),

  managerDrawSucceeded: (to: string, ev: Ev, participants: number, excluded: Array<{ name: string; email: string }>) =>
    make(
      to,
      `✅ Secret Santa draw completed – ${ev.name}`,
      "The draw is complete",
      [
        `The draw for "${ev.name}" completed with ${participants} participants. Everyone has been emailed.`,
        excluded.length
          ? `${excluded.length} invited employee(s) did not join by the deadline and were NOT included: ${excluded.map((e) => `${e.name} (${e.email})`).join(", ")}. You can still add them using "Late changes".`
          : "Everyone who was invited joined in time.",
      ],
      { label: "Open manager dashboard", url: `${appUrl()}/admin` },
    ),
};
