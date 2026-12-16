import { requireManager } from "@/lib/auth";
import { handle } from "@/lib/api";
import { templateCsv, templateXlsx } from "@/lib/import";

export const GET = handle(async (req: Request) => {
  await requireManager(req);
  const format = new URL(req.url).searchParams.get("format");
  if (format === "csv") {
    return new Response(templateCsv(), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="secret-santa-employees-template.csv"' },
    });
  }
  return new Response(new Uint8Array(await templateXlsx()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="secret-santa-employees-template.xlsx"',
    },
  });
});
