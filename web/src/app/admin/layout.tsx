import { requireAdminPage } from "@/lib/admin-access";
import AdminShell from "./_components/AdminShell";

export const instant = false;

export default async function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const adminUser = await requireAdminPage();
  const label = adminUser.email ?? adminUser.username ?? adminUser.id;
  return <AdminShell email={label}>{children}</AdminShell>;
}
