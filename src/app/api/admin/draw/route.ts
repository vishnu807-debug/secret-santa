import { z } from "zod";
import { managerActor, requireManager, HttpError } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { requireEvent } from "@/lib/admin";
import { executeDraw, lockResults } from "@/lib/draw-service";

const Body = z.object({ action: z.enum(["run", "redraw", "lock"]), confirm: z.literal(true) });

/**
 *  run    – "Run draw now" (manual fallback; works from SETUP or BLOCKED)
 *  redraw – replace results (only while not locked)
 *  lock   – lock results: no more redraws
 * The UI always shows a confirmation dialog; the API also requires confirm: true.
 */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  const { action } = Body.parse(await readJson(req));
  const actor = managerActor(s);

  if (action === "lock") {
    if (!(await lockResults(ev.id, actor))) throw new HttpError(409, "Only a completed, unlocked draw can be locked.");
    return json({ ok: true, message: "Results locked." });
  }
  if (action === "redraw" && ev.status !== "DRAWN") {
    throw new HttpError(409, ev.status === "FINAL" ? "Results are locked – redraw is no longer possible." : "There is no draw to redo yet.");
  }
  const out = await executeDraw(ev.id, actor, action === "redraw" ? "redraw" : "manual");
  if (!out.ok) throw new HttpError(out.skipped ? 409 : 422, out.reason);
  return json({
    ok: true,
    message: `Draw completed with ${out.participants} participants.${out.excluded ? ` ${out.excluded} did not join in time and were not included.` : ""}`,
  });
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
