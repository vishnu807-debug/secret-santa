import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth";
import { TopBar } from "@/components/Shell";
import { LogoutButton } from "@/components/LogoutButton";
import { AdminNav } from "./AdminNav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await getSessionFromCookies();
  if (!s) redirect("/admin/login");
  if (s.role !== "MANAGER") redirect("/me");
  return (
    <div className="flex min-h-screen flex-col">
      <TopBar href="/admin">
        <span className="hidden text-sm text-pine-100 sm:inline">{s.admin.email}</span>
        <LogoutButton />
      </TopBar>
      <AdminNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
