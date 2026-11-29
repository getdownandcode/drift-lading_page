import AdminDataPage from "../_components/AdminDataPage";
export default function SubscriptionsPage() { return <AdminDataPage title="Pro subscribers" description="Review paid plans, connected Macs, and subscription history." endpoint="/api/v1/admin/subscriptions" collection="subscriptions" action="subscriptions"/>; }
