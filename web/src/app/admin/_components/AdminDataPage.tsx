"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = { title: string; description: string; endpoint: string; collection: string; search?: boolean; action?: "trials" | "licenses" | "discounts" | "subscriptions" | "releases" };
type Row = Record<string, unknown>;

function display(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function AdminDataPage({ title, description, endpoint, collection, search, action }: Props) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState("Loading…");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (query = "") => {
    const url = new URL(endpoint, window.location.origin);
    if (query) url.searchParams.set("q", query);
    const response = await fetch(url, { cache: "no-store" });
    const payload = await response.json();
    if (response.status === 401 || response.status === 403) { router.push("/login"); return; }
    if (!response.ok) throw new Error(payload.error || "Could not load records.");
    const value = payload[collection];
    setRows(Array.isArray(value) ? value : value && typeof value === "object" ? [value as Row] : []);
    setMessage("");
  }, [collection, endpoint, router]);

  useEffect(() => {
    const url = new URL(endpoint, window.location.origin);
    void fetch(url, { cache: "no-store" }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.push("/login"); return null; }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load records.");
      return payload[collection];
    }).then((value) => {
      const result = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
      setRows(result as Row[]); setMessage("");
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load records."));
  }, [collection, endpoint, router]);

  async function post(url: string, body: Row, method = "POST") {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Action could not be completed.");
      setMessage("Saved."); await load(filter);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Action could not be completed."); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (action === "trials") {
      const id = String(data.id);
      const operation = String(data.operation);
      await post(`/api/v1/admin/trials/${encodeURIComponent(id)}/${operation}`, operation === "extend" ? { days: Number(data.days) } : { user_id: data.user_id, plan_tier: data.plan_tier, currency: data.currency, duration_days: Number(data.duration_days) });
    } else if (action === "licenses") {
      await post("/api/v1/admin/licenses", { plan_tier: data.plan_tier, count: Number(data.count), duration_days: data.duration_days ? Number(data.duration_days) : null, max_redemptions: Number(data.max_redemptions), note: data.note });
    } else if (action === "discounts") {
      const fixed = data.discount_type === "fixed";
      await post("/api/v1/admin/discounts", { code: data.code, description: data.description, discount_type: data.discount_type, percent_off: !fixed && data.percent_off ? Number(data.percent_off) : null, amount_minor: fixed && data.amount_minor ? Number(data.amount_minor) : null, currency: fixed ? data.currency : null, max_redemptions: data.max_redemptions ? Number(data.max_redemptions) : null, expires_at: data.expires_at ? new Date(String(data.expires_at)).toISOString() : null, razorpay_offer_id: data.razorpay_offer_id || "" });
    } else if (action === "subscriptions") {
      await post("/api/v1/admin/subscriptions/grant", { user_id: data.user_id, plan_tier: data.plan_tier, currency: data.currency, duration_days: data.duration_days ? Number(data.duration_days) : 0 });
    }
    event.currentTarget.reset();
  }

  const keys = rows[0] ? Object.keys(rows[0]).filter((key) => !["metadata"].includes(key)) : [];
  return <section className="admin-page">
    <header className="admin-page-heading"><div><p className="eyebrow">DRIFT / OPERATIONS</p><h1>{title}</h1><p>{description}</p></div><span className="admin-count">{rows.length} records</span></header>
    {message && <p className="notice" role="status">{message}</p>}
    {action === "trials" && <form className="admin-form" onSubmit={submit}><label>Trial ID<input name="id" placeholder="UUID" required /></label><label>Action<select name="operation"><option value="extend">Extend</option><option value="convert">Grant Pro</option></select></label><label>Days<input name="days" type="number" min="1" max="365" defaultValue="14" /></label><label>User ID (grant)<input name="user_id" /></label><label>Grant plan<select name="plan_tier"><option>admin_grant</option><option>monthly</option><option>yearly</option><option>lifetime</option></select></label><label>Currency<select name="currency"><option>INR</option><option>USD</option></select></label><label>Grant days<input name="duration_days" type="number" min="0" defaultValue="365" /></label><button className="button button-primary" disabled={busy}>Apply</button></form>}
    {action === "licenses" && <form className="admin-form" onSubmit={submit}><label>Plan<select name="plan_tier"><option>admin_grant</option><option>monthly</option><option>yearly</option><option>lifetime</option></select></label><label>Count<input name="count" type="number" min="1" max="50" defaultValue="1" required /></label><label>Duration days<input name="duration_days" type="number" min="1" /></label><label>Max redemptions<input name="max_redemptions" type="number" min="1" defaultValue="1" required /></label><label>Note<input name="note" /></label><button className="button button-primary" disabled={busy}>Generate keys</button></form>}
    {action === "discounts" && <form className="admin-form" onSubmit={submit}><label>Code<input name="code" required /></label><label>Description<input name="description" /></label><label>Type<select name="discount_type"><option value="percent">Percent</option><option value="fixed">Fixed amount</option></select></label><label>Percent off<input name="percent_off" type="number" min="1" max="100" /></label><label>Amount (minor units)<input name="amount_minor" type="number" min="1" /></label><label>Currency<select name="currency"><option>INR</option><option>USD</option></select></label><label>Max uses<input name="max_redemptions" type="number" min="1" /></label><label>Expires<input name="expires_at" type="datetime-local" /></label><label>Razorpay offer ID<input name="razorpay_offer_id" /></label><button className="button button-primary" disabled={busy}>Create discount</button></form>}
    {action === "subscriptions" && <form className="admin-form" onSubmit={submit}><label>User ID<input name="user_id" required /></label><label>Plan<select name="plan_tier"><option>admin_grant</option><option>monthly</option><option>yearly</option><option>lifetime</option></select></label><label>Currency<select name="currency"><option>INR</option><option>USD</option></select></label><label>Duration days<input name="duration_days" type="number" min="0" defaultValue="0" /></label><button className="button button-primary" disabled={busy}>Grant Pro</button></form>}
    {action === "releases" && <button className="button button-secondary" disabled={busy} onClick={() => void post("/api/v1/admin/releases/refresh", {})}>Refresh GitHub releases</button>}
    {search && <form className="admin-search" onSubmit={(event) => { event.preventDefault(); void load(filter).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Search failed.")); }}><input aria-label="Search records" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search email, status, or ID"/><select aria-label="Trial status" onChange={(event) => { const url = new URL(endpoint, window.location.origin); if (filter) url.searchParams.set("q", filter); if (event.target.value) url.searchParams.set("status", event.target.value); void fetch(url, { cache: "no-store" }).then((response) => response.json()).then((payload) => setRows(payload[collection] ?? [])); }}><option value="">All statuses</option><option>active</option><option>expiring_soon</option><option>expired</option><option>converted</option><option>revoked</option></select><button className="button button-secondary">Search</button></form>}
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr>{keys.map((key) => <th key={key}>{key.replaceAll("_", " ")}</th>)}{action && ["licenses", "discounts", "subscriptions"].includes(action) && <th>Actions</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id ?? row.key_code ?? index)}>{keys.map((key) => <td key={key}>{display(row[key])}</td>)}{action === "subscriptions" && <td><button className="text-button danger" disabled={busy} onClick={() => void post(`/api/v1/admin/subscriptions/${encodeURIComponent(String(row.id))}/revoke`, {})}>Revoke</button></td>}{action === "licenses" && <td><button className="text-button" disabled={busy} onClick={() => void post(`/api/v1/admin/licenses/${encodeURIComponent(String(row.id))}`, { is_active: !row.is_active }, "PATCH")}>{row.is_active ? "Disable" : "Enable"}</button></td>}{action === "discounts" && <td><button className="text-button" disabled={busy} onClick={() => void post(`/api/v1/admin/discounts/${encodeURIComponent(String(row.id))}`, { is_active: !row.is_active }, "PATCH")}>{row.is_active ? "Disable" : "Enable"}</button></td>}</tr>)}{rows.length === 0 && <tr><td colSpan={Math.max(keys.length, 1)} className="muted">No records to show.</td></tr>}</tbody></table></div>
  </section>;
}
