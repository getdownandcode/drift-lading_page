import Link from "next/link";

const sections = [
  ["Overview", "/admin"], ["Trials", "/admin/trials"], ["Subscriptions", "/admin/subscriptions"],
  ["License keys", "/admin/licenses"], ["Discounts", "/admin/discounts"], ["Releases", "/admin/releases"],
];

export default function AdminShell({ children, email }: { children: React.ReactNode; email: string }) {
  return <div className="admin-layout"><aside className="admin-sidebar"><Link className="wordmark" href="/admin">DRIFT<span> / CONTROL</span></Link><p className="eyebrow">OPERATIONS</p><nav aria-label="Admin"><ul>{sections.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul></nav><div className="admin-identity"><span className="status-pill is-pro">ADMIN</span><span>{email}</span></div></aside><main className="admin-main">{children}</main></div>;
}
