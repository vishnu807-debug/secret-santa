import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

type Client = Prisma.TransactionClient | typeof prisma;

/** Write one line to the audit log. `actor` is "system" or "manager:<email>". */
export async function audit(
  eventId: string | null,
  actor: string,
  action: string,
  details: string | Record<string, unknown> = "",
  client: Client = prisma,
) {
  await client.auditLog.create({
    data: {
      eventId,
      actor,
      action,
      details: typeof details === "string" ? details : JSON.stringify(details),
    },
  });
}
