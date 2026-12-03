"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyMinor, formatDateTime, formatShortDate } from "./_components/admin-format";

type TrendPoint = {
  day: string;
  visitors: number;
  downloads: number;
  trials: number;
  trial_conversions: number;
};

type Transition = {
  id?: string;
  from_state: string;
  to_state: string;
  trigger_source: string;
  created_at: string;
};

type Overview = {
  visitors: number;
  downloads: number;
  total_trials: number;
  active_trials: number;
  converted_trials: number;
  active_pro_subscribers: number;
  conversion_rate: number;
  mrr_minor?: { inr: number; usd: number };
  arr_minor?: { inr: number; usd: number };
  funnel?: Record<string, number>;
  recent_transitions?: Transition[];
  daily_trend?: TrendPoint[];
};

const metricKeys: { key: keyof Overview; label: string; isPercent?: boolean }[] = [
  { key: "visitors", label: "Visitors" },
  { key: "downloads", label: "DMG downloads" },
  { key: "total_trials", label: "Total trials" },
  { key: "active_trials", label: "Active trials" },
  { key: "converted_trials", label: "Converted trials" },
  { key: "active_pro_subscribers", label: "Active Pro" },
  { key: "conversion_rate", label: "Trial conversion", isPercent: true },
];

export default function AdminOverviewPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [message, setMessage] = useState("Loading overview…");

  useEffect(() => {
    void fetch("/api/v1/admin/overview", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const value = (await response.json()) as Overview & { error?: string };
        if (!response.ok) throw new Error(value.error || "Could not load overview.");
        return value;
      })
      .then((value) => {
        if (value) {
          setData(value);
          setMessage("");
        }
      })
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load overview."));
  }, [router]);

  const trend = data?.daily_trend ?? [];
  const maxTrend = Math.max(
    1,
    ...trend.map((pt) => Math.max(pt.visitors, pt.downloads, pt.trials, pt.trial_conversions)),
  );

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>Overview</h1>
          <p>Downloads, trial starts, conversions, and recurring revenue across INR and USD.</p>
        </div>
      </header>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      {data && (
        <>
          <div className="metric-grid">
            {metricKeys.map(({ key, label, isPercent }) => {
              const raw = Number(data[key] ?? 0);
              return (
                <article className="metric-card" key={key}>
                  <p>{label}</p>
                  <strong>{isPercent ? `${raw.toFixed(1)}%` : raw.toLocaleString()}</strong>
                </article>
              );
            })}
          </div>

          <div className="account-columns">
            <section className="account-panel">
              <p className="eyebrow">MONTHLY RECURRING REVENUE</p>
              <h2>{formatCurrencyMinor(data.mrr_minor?.inr ?? 0, "INR")}</h2>
              <p className="muted">USD {formatCurrencyMinor(data.mrr_minor?.usd ?? 0, "USD")} / month</p>
            </section>
            <section className="account-panel">
              <p className="eyebrow">ANNUAL RUN RATE</p>
              <h2>{formatCurrencyMinor(data.arr_minor?.inr ?? 0, "INR")}</h2>
              <p className="muted">USD {formatCurrencyMinor(data.arr_minor?.usd ?? 0, "USD")} / year</p>
            </section>
          </div>

          <section className="account-panel">
            <div className="admin-chart-head">
              <div>
                <p className="eyebrow">30-DAY ACTIVITY TREND</p>
                <h2>Downloads, trials &amp; conversions</h2>
              </div>
              <div className="engine-legend">
                <span>
                  <i className="legend-blue" /> Visitors
                </span>
                <span>
                  <i className="legend-mint" /> Downloads
                </span>
                <span>
                  <i className="legend-amber" /> Trials / Conv.
                </span>
              </div>
            </div>
            <div className="admin-trend-bars" role="img" aria-label="30 day daily trend chart">
              {trend.map((pt) => (
                <div
                  className="trend-col"
                  key={pt.day}
                  title={`${formatShortDate(pt.day)}: ${pt.visitors} visitors, ${pt.downloads} downloads, ${pt.trials} trials, ${pt.trial_conversions} conversions`}
                >
                  <div className="trend-stack">
                    <span
                      className="bar-visitors"
                      style={{ height: `${Math.max(4, Math.round((pt.visitors / maxTrend) * 100))}%` }}
                    />
                    <span
                      className="bar-downloads"
                      style={{ height: `${Math.max(4, Math.round((pt.downloads / maxTrend) * 100))}%` }}
                    />
                    <span
                      className="bar-trials"
                      style={{ height: `${Math.max(4, Math.round(((pt.trials + pt.trial_conversions) / maxTrend) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="account-columns">
            <section className="account-panel">
              <p className="eyebrow">FUNNEL SUMMARY</p>
              <div className="funnel-list">
                {Object.entries(data.funnel ?? {}).map(([key, value]) => (
                  <div key={key}>
                    <span>{key.replaceAll("_", " ")}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
            </section>

            <section className="account-panel">
              <p className="eyebrow">RECENT TRANSITIONS</p>
              <div className="device-list">
                {data.recent_transitions?.length ? (
                  data.recent_transitions.map((item, index) => (
                    <article className="device-row" key={String(item.id ?? index)}>
                      <div>
                        <strong>
                          {item.from_state} → {item.to_state}
                        </strong>
                        <p className="muted">{item.trigger_source.replaceAll("_", " ")}</p>
                      </div>
                      <span className="muted">{formatDateTime(item.created_at)}</span>
                    </article>
                  ))
                ) : (
                  <p className="muted">No transitions yet.</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </section>
  );
}
