import { requireManager } from "@/lib/auth";
import { handle, json, readJson } from "@/lib/api";
import { requireEvent } from "@/lib/admin";
import { getExistingEmails, validateRows } from "@/lib/import";
import { RowsBody } from "../shared";

/** Re-check rows after the manager edited them in the preview table. */
export const POST = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  const { rows } = RowsBody.parse(await readJson(req));
  return json({ rows: validateRows(rows, await getExistingEmails(ev.id)) });
});
