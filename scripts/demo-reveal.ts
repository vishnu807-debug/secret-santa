/**
 * DEMO ONLY: `npm run demo:reveal` – pretend it's reveal day for the current event,
 * so you can try the reveal page without waiting. Don't use this on a real event.
 */
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { audit } from "../src/lib/audit";

async function main() {
  const ev = await prisma.event.findFirst({ orderBy: { createdAt: "desc" } });
  if (!ev) throw new Error("No event");
  if (!["DRAWN", "FINAL"].includes(ev.status)) throw new Error("The draw hasn't run yet – wait for it (or press Run draw now) first.");
  const now = Date.now();
  await prisma.event.update({ where: { id: ev.id }, data: { exchangeDate: new Date(now - 60_000), revealDate: new Date(now - 30_000) } });
  await audit(ev.id, "system", "DEMO_REVEAL", "Reveal date moved to now by the demo script");
  console.log("✔ It's reveal day! Employees can now open /me/reveal. (Reveal emails go out within a minute.)");
}
main().finally(() => prisma.$disconnect());
