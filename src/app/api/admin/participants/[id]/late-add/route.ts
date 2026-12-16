import { z } from "zod";
import { prisma } from "@/lib/db";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { requireEvent } from "@/lib/admin";
import { isDrawn } from "@/lib/event";
import { lateAdd } from "@/lib/draw-service";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ resolution: z.enum(["redraw", "ignoreRules"]).optional() });

/** Put an employee who is not yet in the loop into it (after the draw). */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  if (!isDrawn(ev.status)) throw new HttpError(409, "The draw hasn't run yet – everyone who joins will be included automatically.");
  const emp = await prisma.employee.findFirst({ where: { id: (await params).id, eventId: ev.id } });
  if (!emp) throw new HttpError(404, "Employee not found");
  const { resolution } = Body.parse(await readJson(req));
  try {
    return json({ lateChange: await lateAdd(ev, emp.id, managerActor(s), resolution) });
  } catch (err) {
    throw new HttpError(409, (err as Error).message);
  }
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
