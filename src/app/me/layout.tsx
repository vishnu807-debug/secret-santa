import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { TopBar } from "@/components/Shell";
import { LogoutButton } from "@/components/LogoutButton";

export default async function MeLayout({ children }: { children: React.ReactNode }) {
  const s = await getSessionFromCookies();
  if (!s) redirect("/login");
  if (s.role !== "EMPLOYEE") redirect("/admin");
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar href="/me">
        <LogoutButton />
      </TopBar>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
