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
    });
  }
  return transporter;
}

export async function sendEmail(email: Email): Promise<boolean> {
  try {
    if (process.env.EMAIL_TRANSPORT === "memory") {
      memoryOutbox.push(email);
      return true;
    }
    if (!process.env.SMTP_HOST) {
      console.log(
        `\n📧 ─── EMAIL (not sent – SMTP not configured) ───\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n───────────────────────────────────────────────\n`,
      );
      return true;
    }
    await getTransporter().sendMail({
      from: process.env.EMAIL_FROM || "Secret Santa <no-reply@example.com>",
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    return true;
  } catch (err) {
    console.error(`Failed to send email to ${email.to}:`, err);
    return false;
  }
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
