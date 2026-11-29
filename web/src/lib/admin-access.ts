import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";

export function adminEmailAllowed(email?: string | null): boolean {
  if (!email) return false;
  const allowlist = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.trim().toLowerCase());
}

export async function requireAdminPage(): Promise<void> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user.role !== "admin" || !adminEmailAllowed(session.user.email)) notFound();
}
