"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk, UserButton } from "@clerk/nextjs";

const sections = [
  { label: "Overview", href: "/admin" },
  { label: "Trials", href: "/admin/trials" },
  { label: "Subscriptions", href: "/admin/subscriptions" },
  { label: "License keys", href: "/admin/licenses" },
  { label: "Discounts", href: "/admin/discounts" },
  { label: "Releases", href: "/admin/releases" },
];

export default function AdminShell({ children, email }: { children: React.ReactNode; email: string }) {
  const pathname = usePathname();
  const { signOut } = useClerk();

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <Link className="wordmark" href="/admin">
          <span className="wordmark-mark">d</span> drift <span>/ CONTROL</span>
        </Link>
        <p className="eyebrow">OPERATIONS</p>
        <nav aria-label="Admin">
          <ul>
            {sections.map(({ label, href }) => {
              const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
              return (
                <li key={href}>
                  <Link href={href} className={active ? "is-active" : ""}>
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="admin-identity">
          <div className="nav-actions">
            <span className="status-pill is-pro">ADMIN</span>
            <UserButton />
          </div>
          <span>{email}</span>
          <button
            type="button"
            className="text-button"
            onClick={() => void signOut({ redirectUrl: "/login" })}
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
