// Deletes the LOCAL SQLite database file and recreates an empty one.
// Only works for SQLite "file:" databases – it refuses to touch anything else.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import "dotenv/config";

const url = process.env.DATABASE_URL || "";
if (!url.startsWith("file:")) {
  console.error("Refusing to reset: DATABASE_URL is not a local SQLite file.");
  process.exit(1);
}
const file = path.resolve("prisma", url.replace(/^file:/, ""));
for (const f of [file, file + "-journal"]) fs.rmSync(f, { force: true });
execSync("npx prisma db push --skip-generate", { stdio: "inherit" });
console.log("Local database reset:", file);
