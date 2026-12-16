import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { getEmployeeDashboard } from "@/lib/employee-view";
import { APP_TIMEZONE } from "@/lib/time";
import { Dashboard } from "./Dashboard";

export default async function MePage() {
  const s = await getSessionFromCookies();
  if (s?.role !== "EMPLOYEE") redirect("/login");
  const data = await getEmployeeDashboard(s.employeeId);
  if (!data) redirect("/login");
  return <Dashboard initial={data} tz={APP_TIMEZONE} />;
}
