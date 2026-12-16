// Build steps on Vercel (set as the build command in vercel.json):
//  1. work out the database addresses from the Neon/Vercel settings
//  2. generate the database client
//  3. create/update the tables (never deletes data – it stops with an error instead)
//  4. create the Event Manager account if it doesn't exist yet (no demo data)
//  5. build the website
import { execSync } from "node:child_process";

const env = { ...process.env };
env.DATABASE_URL ||= env.POSTGRES_PRISMA_URL || env.POSTGRES_URL || "";
env.DIRECT_URL ||= env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL;
if (!env.DATABASE_URL) {
  console.error("\n✖ No database connected. In Vercel: Storage → connect a Neon Postgres database, then redeploy.\n");
  process.exit(1);
}
if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 10) {
  console.error("\n✖ Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 10 characters) in Vercel → Settings → Environment Variables, then redeploy.\n");
  process.exit(1);
}
const run = (cmd) => execSync(cmd, { stdio: "inherit", env });
run("npx prisma generate");
run("npx prisma db push --skip-generate");
run("npx tsx prisma/seed.ts");
run("npx next build");
