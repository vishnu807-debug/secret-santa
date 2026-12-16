import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionFromCookies } from "@/lib/auth";
import { getEmployeeDashboard } from "@/lib/employee-view";
import { Reveal } from "./Reveal";

export default async function RevealPage() {
  const s = await getSessionFromCookies();
  if (s?.role !== "EMPLOYEE") redirect("/login");
  const data = await getEmployeeDashboard(s.employeeId);
  if (!data) redirect("/login");
  if (data.event.phase !== "revealed" || !data.santa) {
    return (
      <div className="card text-center">
        <div className="mb-2 text-5xl" aria-hidden>🔒</div>
        <h1 className="h1">Not yet!</h1>
        <p className="mt-2 text-stone-600">Your Secret Santa will be revealed on reveal day.</p>
        <Link href="/me" className="btn-green mt-4">Back to my dashboard</Link>
      </div>
    );
  }
  return <Reveal santa={data.santa} />;
}
