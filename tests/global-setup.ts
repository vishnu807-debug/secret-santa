import { execSync } from "node:child_process";

/**
 * Start every test run with an empty test database.
 * Uses TEST_DATABASE_URL (default: a local Postgres database called santa_test).
 * For safety it refuses any database whose name doesn't contain "test".
 */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL || "postgresql://santa:santa@localhost:5432/santa_test";
  const name = new URL(url).pathname.slice(1);
  if (!/test/i.test(name)) throw new Error(`Refusing to wipe "${name}": the test database name must contain "test".`);
  const env = { ...process.env, DATABASE_URL: url, DIRECT_URL: url };
  execSync("npx prisma db execute --stdin --schema prisma/schema.prisma", { input: "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;", env, stdio: ["pipe", "ignore", "inherit"] });
  execSync("npx prisma db push --skip-generate", { env, stdio: "ignore" });
}
