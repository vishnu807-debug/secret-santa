/**
 * Seed script: `npm run db:seed`
 *  - creates the Event Manager account from ADMIN_EMAIL / ADMIN_PASSWORD (first run only)
 * With `--demo` (used by `npm run demo` / `npm run db:reset`) it ALSO:
 *  - creates a demo event whose draw runs 5 minutes from now (only if no event exists yet)
 *  - imports the 12 employees from samples/sample-employees.csv
 *  - marks 11 of them as "joined" so the automatic draw has participants
 *    (Yusuf Demir is left un-joined to show how non-joiners are handled)
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/db";
import { commitImport, parseUploadFile } from "../src/lib/import";
import { audit } from "../src/lib/audit";

const MIN = 60_000;
const DAY = 86_400_000;

async function main() {
  const email = (process.env.ADMIN_EMAIL || "manager@example.com").toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "ChangeMe-Santa-2026";

  if (!(await prisma.admin.findUnique({ where: { email } }))) {
    await prisma.admin.create({ data: { email, passwordHash: await bcrypt.hash(password, 12) } });
    console.log(`✔ Event Manager account created: ${email}`);
  } else {
    console.log(`• Event Manager account already exists: ${email}`);
  }

  if (!process.argv.includes("--demo")) {
    console.log("✔ Setup done. Log in as manager and create your event: http://localhost:3000/admin/login");
    return;
  }

  if (await prisma.event.count()) {
    console.log("• An event already exists – not creating demo data. (Use `npm run db:reset` for a fresh demo.)");
    return;
  }

  const now = Date.now();
  const ev = await prisma.event.create({
    data: {
      name: "Office Secret Santa 2026",
      budgetMin: 50,
      budgetMax: 150,
      joinDeadline: new Date(now + 4 * MIN),
      drawAt: new Date(now + 5 * MIN),
      exchangeDate: new Date(now + 7 * DAY),
      revealDate: new Date(now + 7 * DAY + 4 * 3600_000),
      ruleNoSameDepartment: true,
    },
  });
  await audit(ev.id, "system", "EVENT_CREATED", "Demo event created by the seed script");

  const file = path.join(__dirname, "..", "samples", "sample-employees.csv");
  const buf = fs.readFileSync(file);
  const rows = await parseUploadFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "sample.csv");
  const summary = await commitImport(ev.id, rows, "system");
  console.log(`✔ Imported sample employees: ${summary.added} added`);

  // Demo: everyone except Yusuf has "joined" and filled in a bit of profile.
  const profiles: Record<string, { interests: string[]; wishlist: string; avoid: string }> = {
    "aisha.rahman@example.com": { interests: ["coffee", "reading", "plants"], wishlist: "A good novel", avoid: "Nuts (allergy)" },
    "omar.haddad@example.com": { interests: ["football", "gaming"], wishlist: "", avoid: "" },
    "priya.nair@example.com": { interests: ["yoga", "tea", "art"], wishlist: "Scented candle", avoid: "Chocolate" },
    "fatima.almansoori@example.com": { interests: ["baking", "travel"], wishlist: "", avoid: "Perfume" },
    "james.okafor@example.com": { interests: ["music", "running"], wishlist: "Running socks", avoid: "" },
    "sara.kim@example.com": { interests: ["tech", "puzzles", "coffee"], wishlist: "Desk gadget", avoid: "" },
    "maria.lopez@example.com": { interests: ["photography", "travel"], wishlist: "", avoid: "Sweets" },
  };
  const emps = await prisma.employee.findMany({ where: { eventId: ev.id } });
  for (const e of emps) {
    if (e.email === "yusuf.demir@example.com") {
      await prisma.employee.update({ where: { id: e.id }, data: { invitedAt: new Date() } });
      continue;
    }
    const p = profiles[e.email];
    await prisma.employee.update({
      where: { id: e.id },
      data: {
        invitedAt: new Date(),
        joinedAt: new Date(),
        ...(p ? { interests: JSON.stringify(p.interests), wishlist: p.wishlist, avoid: p.avoid, profileCompletedAt: new Date() } : {}),
      },
    });
  }

  console.log(`✔ Demo event "${ev.name}" created.`);
  console.log(`  Join deadline: ${new Date(now + 4 * MIN).toLocaleString()}`);
  console.log(`  Automatic draw: ${new Date(now + 5 * MIN).toLocaleString()}  (in 5 minutes – keep the app running!)`);
  console.log(`\nManager login → http://localhost:3000/admin/login   ${email} / ${password}`);
  console.log(`Employee login → http://localhost:3000/login   e.g. aisha.rahman@example.com (the link is printed in the terminal)\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
