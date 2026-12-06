"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatShortDate } from "../_components/admin-format";

type Redemption = { user_id?: string | null; email?: string | null; machine_id?: string | null; redeemed_at: string };
type LicenseRow = {
  id: string;
  key_code: string;
  plan_tier: string;
  duration_days?: number | null;
  max_redemptions: number;
  redemptions_count: number;
  note: string;
  is_active: boolean;
  expires_at?: string | null;
  recent_redemptions?: Redemption[];
};

export default function LicensesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<LicenseRow[]>([]);
  const [planTier, setPlanTier] = useState("admin_grant");
  const [generatedKeys, setGeneratedKeys] = useState<string[]>([]);
  const [message, setMessage] = useState("Loading license keys…");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/admin/licenses", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      router.push("/login");
      return;
    }
    const payload = (await response.json()) as { licenses?: LicenseRow[]; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load licenses.");
    setRows(payload.licenses ?? []);
    setMessage("");
    setIsError(false);
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/admin/licenses", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const payload = (await response.json()) as { licenses?: LicenseRow[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load licenses.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) {
          setRows(payload.licenses ?? []);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof Error ? err.message : "Could not load licenses.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy("create");
    setIsError(false);
    try {
      const response = await fetch("/api/v1/admin/licenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_tier: planTier,
          count: Number(data.count || 1),
          duration_days:
            planTier === "solo_pro" || planTier === "founders_pack" || planTier === "lifetime" || !data.duration_days
              ? null
              : Number(data.duration_days),
          max_redemptions: Number(data.max_redemptions || 1),
          note: String(data.note || "").trim(),
          expires_at: data.expires_at ? new Date(String(data.expires_at)).toISOString() : null,
        }),
      });
      const payload = (await response.json()) as { keys?: string[]; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not generate license keys.");
      setGeneratedKeys(payload.keys ?? []);
      form.reset();
      await load();
      setMessage(`Generated ${payload.keys?.length ?? 0} license key(s).`);
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not generate license keys.");
    } finally {
      setBusy("");
    }
  }

  async function toggleActive(id: string, isActive: boolean) {
    setBusy(id);
    setIsError(false);
    try {
      const response = await fetch(`/api/v1/admin/licenses/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: isActive }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not update key.");
      await load();
      setMessage(isActive ? "Key enabled." : "Key disabled.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not update key.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>License keys</h1>
          <p>Generate single or batch promo/team keys and track redemptions.</p>
        </div>
        <span className="admin-count">{rows.length} keys</span>
      </header>

      {message && (
        <p className={`notice ${isError ? "is-error" : ""}`} role="status">
          {message}
        </p>
      )}

      {generatedKeys.length > 0 && (
        <div className="account-panel">
          <div className="section-heading">
            <strong>Newly generated keys</strong>
            <button
              type="button"
              className="text-button"
              onClick={() => void navigator.clipboard?.writeText(generatedKeys.join("\n"))}
            >
              Copy all
            </button>
          </div>
          <pre className="generated-keys">{generatedKeys.join("\n")}</pre>
        </div>
      )}

      <form className="admin-form" onSubmit={generate}>
        <label>
          Plan
          <select name="plan_tier" value={planTier} onChange={(e) => setPlanTier(e.target.value)}>
            <option value="solo_pro">solo_pro</option>
            <option value="founders_pack">founders_pack</option>
            <option value="admin_grant">admin_grant</option>
            <option value="lifetime">lifetime (legacy)</option>
          </select>
        </label>
        <label>Count (1–50)<input name="count" type="number" min="1" max="50" defaultValue="1" required /></label>
        <label>
          Duration days
          <input
            name="duration_days"
            type="number"
            min="1"
            placeholder={planTier === "admin_grant" ? "365" : "N/A"}
            disabled={planTier !== "admin_grant"}
          />
        </label>
        <label>Max uses<input name="max_redemptions" type="number" min="1" max="10000" defaultValue="1" required /></label>
        <label>Key expires<input name="expires_at" type="datetime-local" /></label>
        <label>Note<input name="note" placeholder="Team / promo batch" /></label>
        <button className="button button-primary" disabled={busy === "create"}>
          {busy === "create" ? "Generating…" : "Generate keys"}
        </button>
      </form>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Key code</th>
              <th>Plan</th>
              <th>Uses</th>
              <th>Status</th>
              <th>Expires</th>
              <th>Recent redemptions</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const recent = row.recent_redemptions ?? [];
              return (
                <tr key={row.id}>
                  <td>
                    <code>{row.key_code}</code>
                    {row.note ? <div className="muted">{row.note}</div> : null}
                  </td>
                  <td>
                    {row.plan_tier}
                    {row.duration_days ? <div className="muted">{row.duration_days}d</div> : null}
                  </td>
                  <td>
                    {row.redemptions_count} / {row.max_redemptions}
                  </td>
                  <td>
                    <span className={`status-pill ${row.is_active ? "is-pro" : ""}`}>
                      {row.is_active ? "ACTIVE" : "DISABLED"}
                    </span>
                  </td>
                  <td>{formatShortDate(row.expires_at)}</td>
                  <td>
                    {recent.length ? (
                      recent.slice(0, 2).map((item, i) => (
                        <div className="muted" key={i}>
                          {item.email || item.user_id || "Mac"} · {formatShortDate(item.redeemed_at)}
                        </div>
                      ))
                    ) : (
                      <span className="muted">Unused</span>
                    )}
                  </td>
                  <td>
                    <div className="admin-actions">
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void navigator.clipboard?.writeText(row.key_code)}
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy === row.id}
                        onClick={() => void toggleActive(row.id, !row.is_active)}
                      >
                        {row.is_active ? "Disable" : "Enable"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No license keys yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
