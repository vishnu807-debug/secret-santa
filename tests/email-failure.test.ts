import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth";
import { explainEmailError } from "@/lib/email";
import { POST as resendPOST } from "@/app/api/admin/participants/[id]/invite/route";
import { POST as testEmailPOST } from "@/app/api/admin/test-email/route";
import { createEmployees, createTestEvent, resetDb } from "./helpers";

const req = (path: string, token: string) =>
  new Request("http://localhost:3000" + path, { method: "POST", headers: { host: "localhost:3000", cookie: `${SESSION_COOKIE}=${token}`, "content-type": "application/json" }, body: "{}" });

describe("when email sending fails", () => {
  beforeEach(async () => {
    await resetDb();
    // A mail server address where nothing is listening → connection refused
    process.env.EMAIL_TRANSPORT = "";
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = "1";
  });
  afterEach(() => {
    process.env.EMAIL_TRANSPORT = "memory";
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
  });

  it("does not mark the person invited and tells the manager why", async () => {
    const ev = await createTestEvent();
    const [e] = await createEmployees(ev.id, 3);
    await prisma.employee.update({ where: { id: e.id }, data: { invitedAt: null } });
    const admin = await prisma.admin.create({ data: { email: "m@acme.com", passwordHash: "x" } });
    const { token } = await createSession("MANAGER", admin.id);

    const res = await resendPOST(req(`/api/admin/participants/${e.id}/invite`, token), { params: Promise.resolve({ id: e.id }) });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/could not be sent.*Could not connect to the mail server/);
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: e.id } })).invitedAt).toBeNull();

    const t = await (await testEmailPOST(req("/api/admin/test-email", token))).json();
    expect(t.ok).toBe(false);
    expect(t.error).toMatch(/Could not connect/);
  });

  it("explains the common mail-server errors in plain language", () => {
    expect(explainEmailError("535 5.7.139 Authentication unsuccessful, SmtpClientAuthentication is disabled for the Tenant")).toMatch(/Authenticated SMTP/);
    expect(explainEmailError("Invalid login: 535 Authentication failed")).toMatch(/rejected the login/);
    expect(explainEmailError("534-5.7.9 Application-specific password required")).toMatch(/App password/);
    expect(explainEmailError("getaddrinfo ENOTFOUND smtp.offic365.com")).toMatch(/could not be found/);
  });

  it("reports 'not connected' when no mail server is set", async () => {
    delete process.env.SMTP_HOST;
    const admin = await prisma.admin.create({ data: { email: "m@acme.com", passwordHash: "x" } });
    const { token } = await createSession("MANAGER", admin.id);
    const t = await (await testEmailPOST(req("/api/admin/test-email", token))).json();
    expect(t.ok).toBe(false);
    expect(t.error).toMatch(/not connected/);
  });
});
