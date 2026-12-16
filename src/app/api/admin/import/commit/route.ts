import { managerActor, requireManager } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { requireEvent, sendInvites } from "@/lib/admin";
import { commitImport } from "@/lib/import";
import { assertUploadAllowed, RowsBody } from "../shared";

/** Save the valid rows (invalid rows are skipped and returned for the error report). */
export const POST = handle(async (req: Request) => {
  const s = await requireManager(req);
  const ev = await requireEvent();
  assertUploadAllowed(ev);
  const { rows, sendInvites: invite } = RowsBody.parse(await readJson(req));
  const summary = await commitImport(ev.id, rows, managerActor(s));
  const inv = invite ? await sendInvites(ev, summary.newEmployeeIds) : { sent: 0, failed: 0, error: null };
  return json({
    added: summary.added,
    updated: summary.updated,
    skipped: summary.skipped,
    invited: inv.sent,
    inviteFailed: inv.failed,
    inviteError: inv.error,
    newEmployeeIds: summary.newEmployeeIds,
  });
});

// Allow up to 60 seconds (draws and bulk emails to ~200 people) on serverless hosts.
export const maxDuration = 60;
