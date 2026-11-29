import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import AdminShell from "./_components/AdminShell";

export const instant = false;

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api.getSession({ headers: await headers() });
  const allowlist = (process.env.ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
  const email = session?.user?.email?.toLowerCase() ?? "";
  if (!session || session.user.role !== "admin" || !allowlist.includes(email)) notFound();
  return <AdminShell email={session.user.email}>{children}</AdminShell>;
}
