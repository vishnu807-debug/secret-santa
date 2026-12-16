"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/participants", label: "Participants" },
  { href: "/admin/upload", label: "Bulk upload" },
  { href: "/admin/departments", label: "Departments" },
  { href: "/admin/rules", label: "Rules" },
  { href: "/admin/audit", label: "Audit log" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav className="border-b border-stone-200 bg-white" aria-label="Manager menu">
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
        {LINKS.map((l) => {
          const active = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium ${active ? "border-santa-600 text-santa-700" : "border-transparent text-stone-600 hover:text-stone-900"}`}
            >
              {l.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
