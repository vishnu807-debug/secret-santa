import { requireManager, HttpError } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { requireEvent } from "@/lib/admin";
import { getExistingEmails, parseUploadFile, validateRows } from "@/lib/import";
import { assertUploadAllowed } from "../shared";

const MAX_BYTES = 4 * 1024 * 1024; // stays under hosting request-size limits

/** Upload a file → get back every row with its validation result (nothing is saved yet). */
export const POST = handle(async (req: Request) => {
  await requireManager(req);
  const ev = await requireEvent();
  assertUploadAllowed(ev);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") throw new HttpError(400, "Please choose a file.");
  if (file.size > MAX_BYTES) throw new HttpError(400, "File is too large (max 4 MB).");
  let rows;
  try {
    rows = await parseUploadFile(await file.arrayBuffer(), file.name);
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
  return json({ rows: validateRows(rows, await getExistingEmails(ev.id)) });
});
