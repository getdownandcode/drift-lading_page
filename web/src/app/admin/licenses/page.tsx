import AdminDataPage from "../_components/AdminDataPage";
export default function LicensesPage() { return <AdminDataPage title="License keys" description="Generate promo and team keys, and review redemption history." endpoint="/api/v1/admin/licenses" collection="licenses" action="licenses"/>; }
