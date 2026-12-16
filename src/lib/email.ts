/**
 * Email sending.
 *  - SMTP_HOST set          → real email via SMTP (nodemailer)
 *  - SMTP_HOST empty        → printed to the terminal (handy for local testing: copy the magic link)
 *  - EMAIL_TRANSPORT=memory → kept in memory (used by automated tests)
 */
import nodemailer, { type Transporter } from "nodemailer";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Emails captured when EMAIL_TRANSPORT=memory (tests). */
export const memoryOutbox: Email[] = [];

let transporter: Transporter | null = null;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      // Fail fast instead of hanging until the host stops the request
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

export type SendResult = { ok: true } | { ok: false; error: string };

/** How email is currently set up (shown on the manager's Overview page). */
export function emailMode(): "smtp" | "console" | "memory" {
  if (process.env.EMAIL_TRANSPORT === "memory") return "memory";
  return process.env.SMTP_HOST ? "smtp" : "console";
}

/** Turn technical SMTP errors into a plain-language explanation. */
export function explainEmailError(raw: string): string {
  const e = raw.toLowerCase();
  if (e.includes("smtpclientauthentication is disabled"))
    return "Microsoft 365 has 'Authenticated SMTP' switched off for this mailbox. Ask IT to enable 'Authenticated SMTP' for it (Microsoft 365 admin center → Users → the mailbox → Mail → Manage email apps).";
  if (e.includes("application-specific password") || e.includes("534-5.7.9"))
    return "Google needs an App password, not the normal password. Create one at myaccount.google.com → Security → App passwords and put it in SMTP_PASS.";
  if (e.includes("535") || e.includes("invalid login") || e.includes("authentication unsuccessful") || e.includes("authentication failed") || e.includes("eauth"))
    return "The mail server rejected the login. Check SMTP_USER and SMTP_PASS (and whether the mailbox needs an app password or MFA exception).";
  if (e.includes("enotfound") || e.includes("getaddrinfo")) return "The mail server name in SMTP_HOST could not be found. Check it for typos.";
  if (e.includes("etimedout") || e.includes("timeout") || e.includes("econnrefused") || e.includes("connection"))
    return "Could not connect to the mail server. Check SMTP_HOST and SMTP_PORT (usually 587).";
  if (e.includes("sender") || e.includes("send as") || e.includes("5.7.60") || e.includes("not authorized"))
    return "The mailbox is not allowed to send as the address in EMAIL_FROM. Make EMAIL_FROM use the same address as SMTP_USER.";
  return "The mail server refused the email.";
}

export async function trySendEmail(email: Email): Promise<SendResult> {
  try {
    const mode = emailMode();
    if (mode === "memory") {
      memoryOutbox.push(email);
      return { ok: true };
    }
    if (mode === "console") {
      console.log(
        `\n📧 ─── EMAIL (not sent – SMTP not configured) ───\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n───────────────────────────────────────────────\n`,
      );
      return { ok: true };
    }
    await getTransporter().sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER || "Secret Santa <no-reply@example.com>",
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    console.error(`Failed to send email to ${email.to}:`, raw);
    return { ok: false, error: `${explainEmailError(raw)} (Technical detail: ${raw.slice(0, 300)})` };
  }
}

export async function sendEmail(email: Email): Promise<boolean> {
  return (await trySendEmail(email)).ok;
}

/** Send many emails, a few at a time, without stopping on individual failures. */
export async function sendMany(emails: Email[], concurrency = 5) {
  let failed = 0;
  for (let i = 0; i < emails.length; i += concurrency) {
    const results = await Promise.all(emails.slice(i, i + concurrency).map(sendEmail));
    failed += results.filter((ok) => !ok).length;
  }
  return { sent: emails.length - failed, failed };
}
