import { z } from "zod";
import { HttpError } from "@/lib/auth";
import type { Event } from "@prisma/client";

export function assertUploadAllowed(ev: Event) {
  if (ev.status !== "SETUP" && ev.status !== "BLOCKED") {
    throw new HttpError(409, 'Bulk upload is closed because the draw has run. Add people one by one – they will be slotted into the draw ("Late changes").');
  }
}

const cell = z.string().max(300).default("");
export const RowsBody = z.object({
  rows: z
    .array(
      z.object({
        rowNumber: z.number().int(),
        name: cell,
        email: cell,
        department: cell,
        employeeCode: cell,
        managerEmail: cell,
        gender: cell,
        ageRange: cell,
      }),
    )
    .max(2000),
  sendInvites: z.boolean().optional(),
});
