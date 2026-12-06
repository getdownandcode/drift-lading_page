"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatShortDate } from "../_components/admin-format";

type TrialRow = {
  id: string;
  user_id?: string | null;
  device_fingerprint?: string | null;
  email?: string | null;
  source: string;
  status: string;
  trial_started_at: string;
  trial_ends_at: string;
  converted_at?: string | null;
};

type Buckets = {
  active: number;
  expiring_soon: number;
  expired: number;
  converted: number;
  revoked: number;
};

export default function TrialsPage() {
  const router = useRouter();
  const [trials, setTrials] = useState<TrialRow[]>([]);
  const [buckets, setBuckets] = useState<Buckets | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [message, setMessage] = useState("Loading trials…");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(
    async (q = query, st = status) => {
      const url = new URL("/api/v1/admin/trials", window.location.origin);
      if (q.trim()) url.searchParams.set("q", q.trim());
      if (st) url.searchParams.set("status", st);
      const response = await fetch(url, { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        router.push("/login");
        return;
      }
      const payload = (await response.json()) as { trials?: TrialRow[]; status_buckets?: Buckets; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not load trials.");
      setTrials(payload.trials ?? []);
      setBuckets(payload.status_buckets ?? null);
      setMessage("");
      setIsError(false);
    },
    [query, router, status],
  );

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/admin/trials", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const payload = (await response.json()) as { trials?: TrialRow[]; status_buckets?: Buckets; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load trials.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) {
          setTrials(payload.trials ?? []);
          setBuckets(payload.status_buckets ?? null);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof Error ? err.message : "Could not load trials.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function extendTrial(id: string, days: number) {
    setBusy(id);
    setIsError(false);
    try {
      const response = await fetch(`/api/v1/admin/trials/${encodeURIComponent(id)}/extend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not extend trial.");
      await load();
      setMessage(`Extended trial by ${days} days.`);
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not extend trial.");
    } finally {
      setBusy("");
    }
  }

  async function convertTrial(id: string, userId: string, planTier = "admin_grant", durationDays = 365) {
    setBusy(id);
    setIsError(false);
    try {
      const permanent = planTier === "solo_pro" || planTier === "founders_pack" || planTier === "lifetime";
      const response = await fetch(`/api/v1/admin/trials/${encodeURIComponent(id)}/convert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          plan_tier: planTier,
          currency: "INR",
          duration_days: permanent ? 0 : durationDays,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not convert trial.");
      await load();
      setMessage("Trial converted to Pro.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not convert trial.");
    } finally {
      setBusy("");
    }
  }

  async function handleManualAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const id = String(data.id).trim();
    const operation = String(data.operation);
    if (operation === "extend") {
      await extendTrial(id, Number(data.days) || 14);
    } else {
      await convertTrial(id, String(data.user_id || "").trim(), String(data.plan_tier || "admin_grant"), Number(data.duration_days) || 365);
    }
    event.currentTarget.reset();
  }

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>Trial users</h1>
          <p>Inspect trial accounts, extend expiry windows, or convert linked trials to Pro.</p>
        </div>
        <span className="admin-count">{trials.length} shown</span>
      </header>

      {buckets && (
        <div className="metric-grid">
          <article className="metric-card"><p>Active</p><strong>{buckets.active}</strong></article>
          <article className="metric-card"><p>Expiring (7d)</p><strong>{buckets.expiring_soon}</strong></article>
          <article className="metric-card"><p>Expired</p><strong>{buckets.expired}</strong></article>
          <article className="metric-card"><p>Converted</p><strong>{buckets.converted}</strong></article>
        </div>
      )}

      {message && (
        <p className={`notice ${isError ? "is-error" : ""}`} role="status">
          {message}
        </p>
      )}

      <form
        className="admin-search"
        onSubmit={(event) => {
          event.preventDefault();
          void load(query, status).catch((err: unknown) => {
            setIsError(true);
            setMessage(err instanceof Error ? err.message : "Search failed.");
          });
        }}
      >
        <input
          aria-label="Search trial email, user ID, or fingerprint"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search email, user ID, or fingerprint"
        />
        <select
          aria-label="Filter by trial status"
          value={status}
          onChange={(event) => {
            const nextStatus = event.target.value;
            setStatus(nextStatus);
            void load(query, nextStatus).catch((err: unknown) => {
              setIsError(true);
              setMessage(err instanceof Error ? err.message : "Filter failed.");
            });
          }}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="expiring_soon">Expiring soon</option>
          <option value="expired">Expired</option>
          <option value="converted">Converted</option>
          <option value="revoked">Revoked</option>
        </select>
        <button className="button button-secondary" type="submit">
          Search
        </button>
      </form>

      <details className="admin-details">
        <summary>Manual trial action by ID</summary>
        <form className="admin-form" onSubmit={handleManualAction}>
          <label>Trial ID<input name="id" placeholder="UUID" required /></label>
          <label>
            Action
            <select name="operation">
              <option value="extend">Extend</option>
              <option value="convert">Convert to Pro</option>
            </select>
          </label>
          <label>Extend days<input name="days" type="number" min="1" max="365" defaultValue="14" /></label>
          <label>User ID (optional)<input name="user_id" /></label>
          <label>
            Convert tier
            <select name="plan_tier">
              <option value="solo_pro">solo_pro</option>
              <option value="founders_pack">founders_pack</option>
              <option value="admin_grant">admin_grant</option>
              <option value="lifetime">lifetime (legacy)</option>
            </select>
          </label>
          <label>Grant days<input name="duration_days" type="number" min="0" defaultValue="365" /></label>
          <button className="button button-primary" disabled={busy !== ""}>
            Apply
          </button>
        </form>
      </details>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Identity</th>
              <th>Source</th>
              <th>Status</th>
              <th>Started</th>
              <th>Ends</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {trials.map((row) => {
              const eligible = row.status === "active" || row.status === "expired";
              return (
                <tr key={row.id}>
                  <td>
                    <strong>{row.email || row.user_id || "Anonymous Mac"}</strong>
                    <div className="muted">
                      <code>{row.id.slice(0, 8)}</code>
                      {row.device_fingerprint ? ` · fp:${row.device_fingerprint.slice(0, 10)}…` : ""}
                    </div>
                  </td>
                  <td>{row.source}</td>
                  <td>
                    <span className={`status-pill ${row.status === "converted" ? "is-pro" : ""}`}>
                      {row.status.toUpperCase()}
                    </span>
                  </td>
                  <td>{formatShortDate(row.trial_started_at)}</td>
                  <td>{formatShortDate(row.trial_ends_at)}</td>
                  <td>
                    <div className="admin-actions">
                      {eligible && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy === row.id}
                          onClick={() => void extendTrial(row.id, 7)}
                        >
                          +7d
                        </button>
                      )}
                      {eligible && row.user_id && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy === row.id}
                          onClick={() => void convertTrial(row.id, row.user_id ?? "")}
                        >
                          Grant Pro
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {trials.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  No trial records found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
