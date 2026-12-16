// Empties a LOCAL development database and recreates the tables.
// Refuses anything that isn't on this computer (localhost), so it can never wipe the live database.
import { execSync } from "node:child_process";
import "dotenv/config";

const url = process.env.DATABASE_URL || "";
let host = "";
try {
  host = new URL(url).hostname;
} catch {
  /* invalid */
}
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  console.error("Refusing to reset: DATABASE_URL is not a database on this computer (localhost).");
  console.error("To reset the live database, do it deliberately in the Neon dashboard.");
  process.exit(1);
}
const env = { ...process.env, DIRECT_URL: process.env.DIRECT_URL || url };
execSync("npx prisma db execute --stdin --schema prisma/schema.prisma", { input: "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;", env, stdio: ["pipe", "inherit", "inherit"] });
execSync("npx prisma db push --skip-generate", { stdio: "inherit", env });
console.log("Local database reset.");
