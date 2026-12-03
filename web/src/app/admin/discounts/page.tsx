"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatCurrencyMinor, formatShortDate } from "../_components/admin-format";

type DiscountRedemption = { email?: string | null; amount_saved_minor: number; currency: string; redeemed_at: string };
type DiscountRow = {
  id: string;
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  percent_off?: number | null;
  amount_minor?: number | null;
  currency?: string | null;
  razorpay_offer_id?: string | null;
  max_redemptions?: number | null;
  redemptions_count: number;
  is_active: boolean;
  expires_at?: string | null;
  amount_saved_minor_total: number;
  recent_redemptions?: DiscountRedemption[];
};

export default function DiscountsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<DiscountRow[]>([]);
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [message, setMessage] = useState("Loading discounts…");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/admin/discounts", { cache: "no-store" });
    if (response.status === 401 || response.status === 403) {
      router.push("/login");
      return;
    }
    const payload = (await response.json()) as { discounts?: DiscountRow[]; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load discounts.");
    setRows(payload.discounts ?? []);
    setMessage("");
    setIsError(false);
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/admin/discounts", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const payload = (await response.json()) as { discounts?: DiscountRow[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load discounts.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) {
          setRows(payload.discounts ?? []);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof Error ? err.message : "Could not load discounts.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy("create");
    setIsError(false);
    try {
      const offer = String(data.razorpay_offer_id || "").trim();
      const response = await fetch("/api/v1/admin/discounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: String(data.code || "").trim().toUpperCase(),
          description: String(data.description || "").trim(),
          discount_type: discountType,
          percent_off: discountType === "percent" ? Number(data.percent_off) : null,
          amount_minor: discountType === "fixed" ? Number(data.amount_minor) : null,
          currency: discountType === "fixed" ? String(data.currency || "INR") : null,
          max_redemptions: data.max_redemptions ? Number(data.max_redemptions) : null,
          expires_at: data.expires_at ? new Date(String(data.expires_at)).toISOString() : null,
          razorpay_offer_id: offer ? offer : null,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not create discount.");
      form.reset();
      await load();
      setMessage("Discount created.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not create discount.");
    } finally {
      setBusy("");
    }
  }

  async function toggle(id: string, nextActive: boolean) {
    setBusy(id);
    setIsError(false);
    try {
      const response = await fetch(`/api/v1/admin/discounts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: nextActive }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not update discount.");
      await load();
      setMessage(nextActive ? "Discount enabled." : "Discount disabled.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not update discount.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>Discounts &amp; coupons</h1>
          <p>Create percentage or fixed promo codes, link Razorpay offers, and track savings.</p>
        </div>
        <span className="admin-count">{rows.length} coupons</span>
      </header>

      {message && (
        <p className={`notice ${isError ? "is-error" : ""}`} role="status">
          {message}
        </p>
      )}

      <form className="admin-form" onSubmit={create}>
        <label>Code (3–32)<input name="code" placeholder="LAUNCH25" minLength={3} maxLength={32} required /></label>
        <label>Description<input name="description" placeholder="Launch week offer" /></label>
        <label>
          Type
          <select name="discount_type" value={discountType} onChange={(e) => setDiscountType(e.target.value as "percent" | "fixed")}>
            <option value="percent">Percent</option>
            <option value="fixed">Fixed amount</option>
          </select>
        </label>
        {discountType === "percent" ? (
          <label>Percent off (1–100)<input name="percent_off" type="number" min="1" max="100" required /></label>
        ) : (
          <>
            <label>Amount (minor units)<input name="amount_minor" type="number" min="1" placeholder="50000 = ₹500" required /></label>
            <label>
              Currency
              <select name="currency">
                <option value="INR">INR</option>
                <option value="USD">USD</option>
              </select>
            </label>
          </>
        )}
        <label>Max uses<input name="max_redemptions" type="number" min="1" /></label>
        <label>Expires<input name="expires_at" type="datetime-local" /></label>
        <label>Razorpay offer ID<input name="razorpay_offer_id" placeholder="offer_... (optional)" /></label>
        <button className="button button-primary" disabled={busy === "create"}>
          {busy === "create" ? "Creating…" : "Create discount"}
        </button>
      </form>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Value</th>
              <th>Uses</th>
              <th>Total saved</th>
              <th>Status</th>
              <th>Expires</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <code>{row.code}</code>
                  {row.description ? <div className="muted">{row.description}</div> : null}
                  {row.razorpay_offer_id ? <div className="muted">Offer: {row.razorpay_offer_id}</div> : null}
                </td>
                <td>
                  {row.discount_type === "percent"
                    ? `${row.percent_off ?? 0}% off`
                    : formatCurrencyMinor(row.amount_minor ?? 0, row.currency ?? "INR")}
                </td>
                <td>
                  {row.redemptions_count}
                  {row.max_redemptions ? ` / ${row.max_redemptions}` : " / ∞"}
                </td>
                <td>{formatCurrencyMinor(row.amount_saved_minor_total || 0, row.currency ?? "INR")}</td>
                <td>
                  <span className={`status-pill ${row.is_active ? "is-pro" : ""}`}>
                    {row.is_active ? "ACTIVE" : "DISABLED"}
                  </span>
                </td>
                <td>{formatShortDate(row.expires_at)}</td>
                <td>
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy === row.id}
                    onClick={() => void toggle(row.id, !row.is_active)}
                  >
                    {row.is_active ? "Disable" : "Enable"}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  No discount codes yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
