import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { CenteredCard } from "@/components/Shell";

export default async function Home() {
  const s = await getSessionFromCookies();
  if (s?.role === "MANAGER") redirect("/admin");
  if (s?.role === "EMPLOYEE") redirect("/me");
  return (
    <CenteredCard>
      <div className="text-center">
        <div className="mb-2 text-5xl" aria-hidden>🎁</div>
        <h1 className="h1">Office Secret Santa</h1>
        <p className="mt-2 text-stone-600">Log in with your work email – we&apos;ll send you a one-time link. No passwords needed.</p>
        <Link href="/login" className="btn-primary mt-6 w-full py-3 text-base">
          Employee login
        </Link>
        <Link href="/admin/login" className="mt-4 inline-block text-sm text-stone-500 underline hover:text-stone-800">
          Event Manager login
        </Link>
      </div>
    </CenteredCard>
  );
}
