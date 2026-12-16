import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { audit } from "@/lib/audit";
import { requireEvent, sendInvites } from "@/lib/admin";

const Body = z.object({
  // "uninvited": everyone never invited; "notJoined": everyone who hasn't joined; or explicit ids
  target: z.enum(["uninvited", "notJoined", "ids"]),
  ids: z.array(z.string()).max(5000).optional(),
});

export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const { target, ids } = Body.parse(await readJson(req));
  const where =
    target === "uninvited"
      ? { eventId: ev.id, invitedAt: null }
      : target === "notJoined"
        ? { eventId: ev.id, joinedAt: null }
        : { eventId: ev.id, id: { in: ids ?? [] } };
  const list = await prisma.employee.findMany({ where, select: { id: true } });
  const r = await sendInvites(ev, list.map((e) => e.id));
  await audit(ev.id, managerActor(s), "INVITES_SENT", { target, sent: r.sent, failed: r.failed });
  return json(r);
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
