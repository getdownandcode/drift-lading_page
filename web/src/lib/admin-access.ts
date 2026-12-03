import { notFound } from "next/navigation";
import { ensureClerkUserSynced, type SyncedUser } from "@/lib/clerk-sync";

export function adminEmailAllowed(email?: string | null): boolean {
  if (!email) return false;
  const allowlist = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.trim().toLowerCase());
}

export async function requireAdminPage(): Promise<SyncedUser> {
  const user = await ensureClerkUserSynced();
  if (!user || user.role !== "admin" || !adminEmailAllowed(user.email)) {
    notFound();
  }
  return user;
}
