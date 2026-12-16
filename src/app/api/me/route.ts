import { requireEmployee, HttpError } from "@/lib/auth";
import { handle, json } from "@/lib/api";
import { getEmployeeDashboard } from "@/lib/employee-view";

/** Everything the logged-in employee may see – built by the privacy boundary in lib/employee-view.ts. */
export const GET = handle(async (req: Request) => {
  const s = await requireEmployee(req);
  const data = await getEmployeeDashboard(s.employeeId);
  if (!data) throw new HttpError(404, "Not found");
  return json(data);
});
