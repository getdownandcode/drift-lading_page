import AdminDataPage from "../_components/AdminDataPage";
export default function TrialsPage() { return <AdminDataPage title="Trial users" description="Search trial accounts, see expiry state, and grant or extend access." endpoint="/api/v1/admin/trials" collection="trials" search action="trials"/>; }
