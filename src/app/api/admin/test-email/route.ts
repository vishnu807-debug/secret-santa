import { requireManager } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { emailMode, trySendEmail } from "@/lib/email";
import { appUrl } from "@/lib/email-templates";

/** Manager-only: shows whether email is set up, and sends a test email to the manager. */
export const GET = handle(async (req: Request) => {
  await requireManager(req);
  return json({ mode: emailMode(), host: process.env.SMTP_HOST || null, from: process.env.EMAIL_FROM || process.env.SMTP_USER || null });
});

export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const mode = emailMode();
  if (mode === "console") {
    return json({
      ok: false,
      mode,
      error: "Email is not connected: SMTP_HOST is not set, so emails are only written to the server logs and nobody receives them. Add the SMTP settings in Vercel → Settings → Environment Variables, then redeploy.",
    });
  }
  const r = await trySendEmail({
    to: s.admin.email,
    subject: "✅ Secret Santa test email",
    text: `This is a test from your Secret Santa app (${appUrl()}). If you can read this, email is working.`,
  });
  return json({ mode, to: s.admin.email, ...r });
});
