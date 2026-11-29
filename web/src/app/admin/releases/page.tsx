import AdminDataPage from "../_components/AdminDataPage";
export default function ReleasesPage() { return <AdminDataPage title="GitHub releases" description="Review the cached release metadata and refresh it from GitHub." endpoint="/api/v1/admin/releases" collection="release" action="releases"/>; }
