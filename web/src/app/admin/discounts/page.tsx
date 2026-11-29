import AdminDataPage from "../_components/AdminDataPage";
export default function DiscountsPage() { return <AdminDataPage title="Discounts & coupons" description="Create and track plan discounts, redemption limits, and attributed savings." endpoint="/api/v1/admin/discounts" collection="discounts" action="discounts"/>; }
