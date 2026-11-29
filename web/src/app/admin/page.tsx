"use client";

import { useEffect, useState } from "react";

type Overview = Record<string, unknown> & { recent_transitions?: Record<string, unknown>[]; daily_trend?: Record<string, unknown>[]; funnel?: Record<string, number> };
const metrics = ["visitors", "downloads", "total_trials", "active_trials", "converted_trials", "active_pro_subscribers", "conversion_rate"];

export default function AdminOverviewPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [message, setMessage] = useState("Loading overview…");
  useEffect(() => {
    void fetch("/api/v1/admin/overview", { cache: "no-store" }).then(async (response) => {
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Could not load overview.");
      setData(value); setMessage("");
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load overview."));
  }, []);
  return <section className="admin-page"><header className="admin-page-heading"><div><p className="eyebrow">DRIFT / OPERATIONS</p><h1>Overview</h1><p>Recent activity across downloads, trials, and paid plans.</p></div></header>
    {message && <p className="notice" role="status">{message}</p>}
    {data && <><div className="metric-grid">{metrics.map((key) => <article className="metric-card" key={key}><p>{key.replaceAll("_", " ")}</p><strong>{key === "conversion_rate" ? `${Number(data[key]).toFixed(1)}%` : String(data[key] ?? 0)}</strong></article>)}</div>
      <div className="account-columns"><section className="account-panel"><p className="eyebrow">MONTHLY RECURRING REVENUE</p><h2>INR ₹{Number((data.mrr_minor as Record<string, number> | undefined)?.inr ?? 0) / 100}</h2><p className="muted">USD ${Number((data.mrr_minor as Record<string, number> | undefined)?.usd ?? 0) / 100}</p></section><section className="account-panel"><p className="eyebrow">ANNUAL RUN RATE</p><h2>INR ₹{Number((data.arr_minor as Record<string, number> | undefined)?.inr ?? 0) / 100}</h2><p className="muted">USD ${Number((data.arr_minor as Record<string, number> | undefined)?.usd ?? 0) / 100}</p></section></div>
      <section className="account-panel"><p className="eyebrow">30-DAY FUNNEL</p><div className="funnel-list">{Object.entries(data.funnel ?? {}).map(([key, value]) => <div key={key}><span>{key.replaceAll("_", " ")}</span><strong>{value}</strong></div>)}</div></section>
      <section className="account-panel"><p className="eyebrow">RECENT SUBSCRIPTION TRANSITIONS</p><div className="device-list">{data.recent_transitions?.length ? data.recent_transitions.map((item, index) => <article className="device-row" key={String(item.id ?? index)}><strong>{String(item.from_state)} → {String(item.to_state)}</strong><span>{String(item.trigger_source)} · {new Date(String(item.created_at)).toLocaleString()}</span></article>) : <p className="muted">No transitions yet.</p>}</div></section>
    </>}
  </section>;
}
