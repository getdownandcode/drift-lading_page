"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Show, UserButton, useAuth, useClerk } from "@clerk/nextjs";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { trackEvent } from "@/lib/analytics";

type Currency = "INR" | "USD";
type Device = { id: string; machine_id?: string; device_name: string; app_version?: string; last_seen_at?: string; created_at?: string };
type Transition = { id?: string; from_state: string; to_state: string; trigger_source: string; created_at: string };
type Summary = {
  trial?: { status: string; trial_started_at?: string; trial_ends_at: string } | null;
  subscription?: {
    status: string;
    plan_tier: string;
    currency: Currency;
    amount_minor?: number;
    current_period_end?: string | null;
    razorpay_subscription_id?: string | null;
    unlocked_addons?: string[];
  } | null;
  devices?: Device[];
  transitions?: Transition[];
};

type CheckoutPayload = {
  configured?: boolean;
  key_id?: string;
  subscription_id?: string;
  order_id?: string;
  amount?: number;
  currency?: Currency;
  error?: string;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function formatDate(value?: string | null) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "—";
}

function formatPlanLabel(tier?: string) {
  if (!tier) return "Pro";
  if (tier === "solo_pro") return "Solo Pro (One-Time)";
  if (tier === "founders_pack") return "Founder's Pack (Pro + DLC)";
  if (tier === "lifetime") return "Lifetime Pro";
  if (tier === "admin_grant") return "Complimentary Pro";
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}

function formatMoney(minor: number, currency: Currency) {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

async function loadRazorpay() {
  if (window.Razorpay) return true;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load payment checkout."));
    document.body.appendChild(script);
  });
  return Boolean(window.Razorpay);
}

function AccountContent() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [trialDaysLeft, setTrialDaysLeft] = useState(0);
  const [notice, setNotice] = useState("Loading your Drift account…");
  const [error, setError] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [upgradeCurrency, setUpgradeCurrency] = useState<Currency>("INR");
  const [upgradePromo, setUpgradePromo] = useState("");
  const [upgradePromoNote, setUpgradePromoNote] = useState("");
  const [validatedCode, setValidatedCode] = useState("");
  const [upgradeFinalMinor, setUpgradeFinalMinor] = useState<number | null>(null);

  const applySummary = useCallback((payload: Summary) => {
    setSummary(payload);
    if (payload.subscription?.currency === "USD" || payload.subscription?.currency === "INR") {
      setUpgradeCurrency(payload.subscription.currency);
    }
    const trialEndsMs = payload.trial?.trial_ends_at ? new Date(payload.trial.trial_ends_at).getTime() : 0;
    setTrialDaysLeft(trialEndsMs > 0 ? Math.max(0, Math.ceil((trialEndsMs - Date.now()) / (1000 * 60 * 60 * 24))) : 0);

    const startedAt = payload.trial?.trial_started_at ? new Date(payload.trial.trial_started_at).getTime() : 0;
    const isFreshSignup = startedAt > 0 && Date.now() - startedAt < 5 * 60 * 1000;
    if (isFreshSignup && typeof window !== "undefined") {
      const trackedKey = `drift_signup_tracked_${startedAt}`;
      if (!window.sessionStorage.getItem(trackedKey)) {
        window.sessionStorage.setItem(trackedKey, "1");
        trackEvent("sign_up", { method: "clerk" });
      }
    }

    const checkoutParam = new URLSearchParams(window.location.search).get("checkout");
    setNotice(checkoutParam === "success" ? "Payment verified — your Drift Pro access is updated." : "");
  }, []);

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/account/summary", { cache: "no-store" });
    if (response.status === 401) {
      router.push("/login?redirect_url=%2Faccount");
      return;
    }
    const payload = (await response.json()) as Summary & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not load your account.");
    applySummary(payload);
  }, [applySummary, router]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      router.push("/login?redirect_url=%2Faccount");
      return;
    }
    let cancelled = false;
    void fetch("/api/v1/account/summary", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.push("/login?redirect_url=%2Faccount");
          return null;
        }
        const payload = (await response.json()) as Summary & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load your account.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) applySummary(payload);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setNotice("");
          setError(cause instanceof Error ? cause.message : "Could not load your account.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applySummary, isLoaded, isSignedIn, router]);

  async function deactivate(deviceID: string) {
    setBusy(deviceID);
    setError("");
    try {
      const response = await fetch(`/api/v1/account/devices/${encodeURIComponent(deviceID)}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || "Could not deactivate this Mac.");
      }
      setNotice("Mac disconnected. It can be re-linked any time.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not deactivate this Mac.");
    } finally {
      setBusy("");
    }
  }

  async function redeem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("redeem");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/v1/licenses/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key_code: key.trim() }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "That key could not be redeemed.");
      setKey("");
      await load();
      setNotice("Key redeemed. Your Drift Pro access is active.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not redeem that key.");
    } finally {
      setBusy("");
    }
  }

  async function cancelPlan() {
    const subID = summary?.subscription?.razorpay_subscription_id;
    if (!subID) return;
    setBusy("cancel");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/v1/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription_id: subID }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not schedule cancellation.");
      setConfirmCancel(false);
      await load();
      setNotice("Auto-renewal cancelled. You keep Pro access through the end of your current period.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel the plan.");
    } finally {
      setBusy("");
    }
  }

  const sub = summary?.subscription;
  const targetUpgradeTier = sub?.plan_tier === "solo_pro" ? "founders_pack" : "solo_pro";
  const targetUpgradeLabel = targetUpgradeTier === "founders_pack" ? "Founder's Pack" : "Solo Pro";

  async function validateUpgradePromo() {
    setUpgradePromoNote("Checking…");
    setError("");
    try {
      const response = await fetch("/api/v1/discounts/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: upgradePromo.trim(), plan_tier: targetUpgradeTier, currency: upgradeCurrency }),
      });
      const payload = (await response.json()) as { final_amount_minor?: number; error?: string };
      if (!response.ok) throw new Error(payload.error || `Promo code is not valid for ${targetUpgradeLabel}.`);
      const finalMinor = Number(payload.final_amount_minor);
      setValidatedCode(upgradePromo.trim().toUpperCase());
      setUpgradeFinalMinor(finalMinor);
      setUpgradePromoNote(`Applied · ${formatMoney(finalMinor, upgradeCurrency)}`);
      trackEvent("apply_discount", { currency: upgradeCurrency, plan_tier: targetUpgradeTier });
    } catch (cause) {
      setValidatedCode("");
      setUpgradeFinalMinor(null);
      setUpgradePromoNote(cause instanceof Error ? cause.message : "Could not validate code.");
    }
  }

  async function checkoutUpgrade(planTier: "solo_pro" | "founders_pack" = targetUpgradeTier) {
    setBusy("upgrade");
    setError("");
    setNotice("");
    const planLabel = planTier === "founders_pack" ? "Founder's Pack" : "Solo Pro";
    trackEvent("begin_checkout", { currency: upgradeCurrency, plan_tier: planTier });
    try {
      const response = await fetch("/api/v1/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_tier: planTier,
          currency: upgradeCurrency,
          ...(validatedCode ? { discount_code: validatedCode } : {}),
        }),
      });
      const payload = (await response.json()) as CheckoutPayload;
      if (response.status === 401) {
        router.push("/login?redirect_url=%2Faccount");
        return;
      }
      if (!response.ok || payload.configured === false || !payload.key_id) {
        throw new Error(
          payload.configured === false
            ? "Razorpay checkout keys are not configured on this server yet."
            : payload.error || `Could not start ${planLabel} checkout.`,
        );
      }
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Could not load payment checkout.");
      const instance = new window.Razorpay({
        key: payload.key_id,
        amount: payload.amount,
        currency: payload.currency ?? upgradeCurrency,
        name: "Drift",
        description: `Drift ${planLabel} (One-Time)`,
        order_id: payload.order_id,
        handler: async (result: Record<string, string>) => {
          const verify = await fetch("/api/v1/billing/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpay_order_id: result.razorpay_order_id,
              razorpay_payment_id: result.razorpay_payment_id,
              razorpay_signature: result.razorpay_signature,
            }),
          });
          if (verify.ok) {
            trackEvent("purchase", {
              currency: upgradeCurrency,
              plan_tier: planTier,
              transaction_id: result.razorpay_payment_id || result.razorpay_order_id || "",
            });
            await load();
            setNotice(`Drift ${planLabel} is now being finalized!`);
          } else {
            setError("Payment was captured, awaiting webhook confirmation.");
          }
        },
      });
      instance.open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not complete ${planLabel} checkout.`);
    } finally {
      setBusy("");
    }
  }

  const pro = sub?.status === "active";
  const isRecurring = pro && (sub?.plan_tier === "monthly" || sub?.plan_tier === "yearly");
  const isPermanentPro = pro && (sub?.plan_tier === "solo_pro" || sub?.plan_tier === "founders_pack" || sub?.plan_tier === "lifetime");
  const canUpgradeToFounders = pro && sub?.plan_tier === "solo_pro";
  const hasCancelScheduled = Boolean(
    summary?.transitions?.some((item) => item.to_state === "cancel_scheduled") && sub?.status === "active",
  );
  const soloBaseMinor = upgradeCurrency === "INR" ? 99900 : 1499;
  const founderBaseMinor = upgradeCurrency === "INR" ? 169900 : 1999;
  const upgradeBaseMinor = targetUpgradeTier === "founders_pack" ? founderBaseMinor : soloBaseMinor;

  return (
    <main className="account-shell account-wide">
      <header className="account-header">
        <Link className="wordmark" href="/">
          <span className="wordmark-mark">d</span> drift <span>/ ACCOUNT</span>
        </Link>
        <div className="account-header-links">
          <Link className="text-button" href="/#pricing">
            Pricing
          </Link>
          <Show when="signed-in">
            <UserButton />
            <button type="button" onClick={() => void signOut({ redirectUrl: "/" })} className="text-button">
              Sign out
            </button>
          </Show>
          <Show when="signed-out">
            <Link className="text-button" href="/login">
              Sign in
            </Link>
          </Show>
        </div>
      </header>

      <div className="account-heading">
        <p className="eyebrow">YOUR DRIFT ACCESS</p>
        <h1>Account.</h1>
        <p className="muted">Manage your Drift license, 14-day Pro trial, promo keys, and up to 3 connected Macs.</p>
      </div>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="notice is-error" role="alert">
          {error}
        </p>
      )}

      {summary && (
        <>
          <section className="account-panel status-panel">
            <div>
              <p className="eyebrow">CURRENT ACCESS</p>
              <h2>
                {pro
                  ? `Drift Pro · ${formatPlanLabel(sub?.plan_tier)}`
                  : summary.trial?.status === "active"
                  ? `14-day Pro trial · ${trialDaysLeft}d left`
                  : "Free Core"}
              </h2>
              <p className="muted">
                {pro
                  ? isPermanentPro
                    ? `One-time license · never expires${
                        sub?.unlocked_addons?.length ? ` · Add-ons: ${sub.unlocked_addons.join(", ")}` : ""
                      }`
                    : sub?.current_period_end
                    ? `${hasCancelScheduled ? "Ends on" : "Renews"} ${formatDate(sub.current_period_end)}`
                    : `${formatPlanLabel(sub?.plan_tier)} active · ${sub?.currency}`
                  : summary.trial?.status === "active"
                  ? `Full Pro trial ends ${formatDate(summary.trial.trial_ends_at)} — Free Core continues forever afterward.`
                  : "Free Core stays active forever. Upgrade once to unlock unlimited rules, all coding agents, and Pro modules across 3 Macs."}
              </p>
            </div>
            <span className={`status-pill ${pro ? "is-pro" : ""}`}>
              {pro
                ? hasCancelScheduled
                  ? "CANCEL SCHEDULED"
                  : "PRO ACTIVE"
                : summary.trial?.status === "active"
                ? "PRO TRIAL"
                : "FREE CORE"}
            </span>
          </section>

          <section className="account-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">CONNECTED MACS</p>
                <h2>
                  Your Macs <span className="muted">{summary.devices?.length ?? 0} / 3</span>
                </h2>
              </div>
              <a className="button button-secondary" href="drift://auth/callback">
                Open Drift App
              </a>
            </div>
            <div className="device-list">
              {summary.devices?.length ? (
                summary.devices.map((device) => (
                  <article className="device-row" key={device.id}>
                    <div>
                      <strong>{device.device_name || "Mac"}</strong>
                      <p className="muted">
                        {device.app_version ? `Drift ${device.app_version} · ` : ""}
                        Last seen {formatDate(device.last_seen_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-button danger"
                      disabled={busy === device.id}
                      onClick={() => void deactivate(device.id)}
                    >
                      {busy === device.id ? "Removing…" : "Deactivate"}
                    </button>
                  </article>
                ))
              ) : (
                <p className="muted">No Macs linked yet. Open Drift → Settings → License and click Sign in with Drift.</p>
              )}
            </div>
          </section>

          <div className="account-columns">
            <section className="account-panel">
              <p className="eyebrow">PROMO OR TEAM KEY</p>
              <h2>Redeem a key.</h2>
              <p className="muted">Have a complimentary or team code from Drift? Apply it to unlock Pro right away.</p>
              <form className="inline-form" onSubmit={redeem}>
                <input
                  aria-label="License key"
                  value={key}
                  onChange={(event) => setKey(event.target.value.toUpperCase())}
                  placeholder="DRIFT-XXXX-XXXX-XXXX"
                  required
                />
                <button className="button button-primary" disabled={busy === "redeem"}>
                  {busy === "redeem" ? "Checking…" : "Redeem"}
                </button>
              </form>
            </section>

            <section className="account-panel">
              <p className="eyebrow">DRIFT PRO &amp; ADD-ONS</p>
              <h2>
                {isRecurring
                  ? "Switch to One-Time Pro or cancel."
                  : canUpgradeToFounders
                  ? "Add Founder's Skin DLC."
                  : pro
                  ? "License status."
                  : "Unlock Solo Pro once."}
              </h2>

              {!pro || isRecurring || canUpgradeToFounders ? (
                <div className="account-billing-stack">
                  <div className="upgrade-box">
                    <div className="upgrade-box-head">
                      <div>
                        <strong>{canUpgradeToFounders ? "Upgrade to Founder's Pack" : `Buy ${targetUpgradeLabel}`}</strong>
                        <p className="muted">
                          {isRecurring
                            ? `Pay once (${formatMoney(upgradeFinalMinor ?? upgradeBaseMinor, upgradeCurrency)}), cancel legacy recurring renewals automatically.`
                            : canUpgradeToFounders
                            ? `One-time (${formatMoney(upgradeFinalMinor ?? founderBaseMinor, upgradeCurrency)}) · adds future Kuro Skin DLC.`
                            : `One-time purchase (${formatMoney(upgradeFinalMinor ?? upgradeBaseMinor, upgradeCurrency)}) · up to 3 Macs forever.`}
                        </p>
                      </div>
                      <div className="currency-mini" role="group" aria-label="Checkout currency">
                        <button
                          type="button"
                          className={upgradeCurrency === "INR" ? "active" : ""}
                          onClick={() => {
                            setUpgradeCurrency("INR");
                            setValidatedCode("");
                            setUpgradeFinalMinor(null);
                            setUpgradePromoNote("");
                          }}
                        >
                          ₹
                        </button>
                        <button
                          type="button"
                          className={upgradeCurrency === "USD" ? "active" : ""}
                          onClick={() => {
                            setUpgradeCurrency("USD");
                            setValidatedCode("");
                            setUpgradeFinalMinor(null);
                            setUpgradePromoNote("");
                          }}
                        >
                          $
                        </button>
                      </div>
                    </div>

                    <div className="inline-form">
                      <input
                        aria-label="Upgrade promo code"
                        value={upgradePromo}
                        onChange={(event) => setUpgradePromo(event.target.value)}
                        placeholder="Promo code (optional)"
                      />
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={!upgradePromo.trim()}
                        onClick={() => void validateUpgradePromo()}
                      >
                        Apply
                      </button>
                    </div>
                    {upgradePromoNote && <p className="muted">{upgradePromoNote}</p>}

                    <div className="account-header-links">
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={busy === "upgrade"}
                        onClick={() => void checkoutUpgrade(targetUpgradeTier)}
                      >
                        {busy === "upgrade" ? <LoaderCircle size={15} className="spin" /> : null}
                        {canUpgradeToFounders ? "Upgrade to Founder's Pack" : "Buy Solo Pro"} ·{" "}
                        {formatMoney(upgradeFinalMinor ?? upgradeBaseMinor, upgradeCurrency)}
                        <ArrowUpRight size={15} />
                      </button>
                      {!pro && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={busy === "upgrade"}
                          onClick={() => void checkoutUpgrade("founders_pack")}
                        >
                          Founder&apos;s Pack · {formatMoney(founderBaseMinor, upgradeCurrency)}
                        </button>
                      )}
                    </div>
                  </div>

                  {sub?.razorpay_subscription_id && !hasCancelScheduled && (
                    <div className="cancel-box">
                      {!confirmCancel ? (
                        <button type="button" className="text-button danger" onClick={() => setConfirmCancel(true)}>
                          Cancel legacy subscription renewal
                        </button>
                      ) : (
                        <div className="cancel-confirm">
                          <span>Cancel auto-renewal at period end?</span>
                          <div>
                            <button
                              type="button"
                              className="text-button danger"
                              disabled={busy === "cancel"}
                              onClick={() => void cancelPlan()}
                            >
                              {busy === "cancel" ? "Cancelling…" : "Confirm cancel"}
                            </button>
                            <button type="button" className="text-button" onClick={() => setConfirmCancel(false)}>
                              Keep plan
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="muted">
                  {isPermanentPro
                    ? `You own Drift ${formatPlanLabel(sub?.plan_tier)} across up to 3 connected Macs.`
                    : `Your ${formatPlanLabel(sub?.plan_tier)} access is active.`}
                </p>
              )}
            </section>
          </div>

          {summary.transitions && summary.transitions.length > 0 && (
            <section className="account-panel">
              <p className="eyebrow">HISTORY</p>
              <h2>Recent account transitions</h2>
              <div className="device-list">
                {summary.transitions.slice(0, 6).map((item, idx) => (
                  <article className="device-row" key={item.id ?? `${item.created_at}-${idx}`}>
                    <div>
                      <strong>
                        {item.from_state} → {item.to_state}
                      </strong>
                      <p className="muted">{item.trigger_source.replaceAll("_", " ")}</p>
                    </div>
                    <span className="muted">{formatDate(item.created_at)}</span>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <footer className="account-footer">
        Drift keeps your Mac activity private. Account data is used for access and billing only.
      </footer>
    </main>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<main className="account-shell"><p className="muted">Loading account…</p></main>}>
      <AccountContent />
    </Suspense>
  );
}
