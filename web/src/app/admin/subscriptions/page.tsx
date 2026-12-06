"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyMinor, formatShortDate } from "../_components/admin-format";

type DeviceMini = { id: string; device_name: string; last_seen_at: string };
type TransitionMini = { id: string; from_state: string; to_state: string; trigger_source: string; created_at: string };
type SubscriptionRow = {
  id: string;
  user_id: string;
  email: string;
  plan_tier: string;
  currency: string;
  amount_minor: number;
  status: string;
  current_period_end?: string | null;
  created_at: string;
  active_devices?: DeviceMini[];
  transitions?: TransitionMini[];
};

export default function SubscriptionsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<SubscriptionRow[]>([]);
  const [planTier, setPlanTier] = useState("admin_grant");
  const [message, setMessage] = useState("Loading subscriptions…");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/admin/subscriptions", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      router.push("/login");
      return;
    }
    const payload = (await response.json()) as { subscriptions?: SubscriptionRow[]; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load subscriptions.");
    setRows(payload.subscriptions ?? []);
    setMessage("");
    setIsError(false);
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/admin/subscriptions", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const payload = (await response.json()) as { subscriptions?: SubscriptionRow[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load subscriptions.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) {
          setRows(payload.subscriptions ?? []);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof Error ? err.message : "Could not load subscriptions.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy("grant");
    setIsError(false);
    try {
      const permanent = planTier === "solo_pro" || planTier === "founders_pack" || planTier === "lifetime";
      const response = await fetch("/api/v1/admin/subscriptions/grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: String(data.user_id).trim(),
          plan_tier: planTier,
          currency: String(data.currency || "INR"),
          duration_days: permanent ? 0 : Number(data.duration_days || 0),
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not grant subscription.");
      form.reset();
      await load();
      setMessage("Pro subscription granted.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not grant subscription.");
    } finally {
      setBusy("");
    }
  }

  async function revoke(id: string) {
    setBusy(id);
    setIsError(false);
    try {
      const response = await fetch(`/api/v1/admin/subscriptions/${encodeURIComponent(id)}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not revoke subscription.");
      await load();
      setMessage("Subscription and active device tokens revoked.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not revoke subscription.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>Pro subscribers</h1>
          <p>Manage paid plans, connected Macs, transition logs, and manual grants/revocations.</p>
        </div>
        <span className="admin-count">{rows.length} records</span>
      </header>

      {message && (
        <p className={`notice ${isError ? "is-error" : ""}`} role="status">
          {message}
        </p>
      )}

      <form className="admin-form" onSubmit={grant}>
        <label>
          User ID
          <input name="user_id" placeholder="Clerk user ID (user_...)" required />
        </label>
        <label>
          Plan
          <select name="plan_tier" value={planTier} onChange={(e) => setPlanTier(e.target.value)}>
            <option value="solo_pro">solo_pro</option>
            <option value="founders_pack">founders_pack</option>
            <option value="admin_grant">admin_grant</option>
            <option value="lifetime">lifetime (legacy)</option>
          </select>
        </label>
        <label>
          Currency
          <select name="currency">
            <option value="INR">INR</option>
            <option value="USD">USD</option>
          </select>
        </label>
        <label>
          Duration days (0 = permanent)
          <input
            name="duration_days"
            type="number"
            min="0"
            defaultValue="0"
            disabled={planTier === "solo_pro" || planTier === "founders_pack" || planTier === "lifetime"}
          />
        </label>
        <button className="button button-primary" disabled={busy === "grant"}>
          {busy === "grant" ? "Granting…" : "Grant Pro"}
        </button>
      </form>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Subscriber</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Period end</th>
              <th>Active Macs</th>
              <th>Latest transition</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const devices = row.active_devices ?? [];
              const latest = row.transitions?.[0];
              return (
                <tr key={row.id}>
                  <td>
                    <strong>{row.email || row.user_id}</strong>
                    <div className="muted">
                      <code>{row.user_id}</code>
                    </div>
                  </td>
                  <td>
                    {row.plan_tier}
                    <div className="muted">
                      {row.amount_minor > 0 ? formatCurrencyMinor(row.amount_minor, row.currency) : `${row.currency} · comp`}
                    </div>
                  </td>
                  <td>
                    <span className={`status-pill ${row.status === "active" ? "is-pro" : ""}`}>
                      {row.status.toUpperCase()}
                    </span>
                  </td>
                  <td>{row.current_period_end ? formatShortDate(row.current_period_end) : "Lifetime"}</td>
                  <td>
                    {devices.length ? (
                      <div>
                        <strong>{devices.length}/3</strong>
                        <div className="muted">{devices.map((d) => d.device_name).join(", ")}</div>
                      </div>
                    ) : (
                      <span className="muted">0/3</span>
                    )}
                  </td>
                  <td>
                    {latest ? (
                      <div>
                        <span>
                          {latest.from_state} → {latest.to_state}
                        </span>
                        <div className="muted">{latest.trigger_source}</div>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    {row.status !== "revoked" && (
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={busy === row.id}
                        onClick={() => void revoke(row.id)}
                      >
                        {busy === row.id ? "Revoking…" : "Revoke"}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No subscriptions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
