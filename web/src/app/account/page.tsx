"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Show, UserButton, useAuth, useClerk } from "@clerk/nextjs";
import { ArrowUpRight, CheckCircle2, KeyRound, Laptop } from "lucide-react";
import {
  CheckoutModal,
  type BillingCurrency,
  type BillingTier,
} from "@/components/billing/checkout-modal";
import { DriftMark } from "@/components/landing/landing-page";
import { trackEvent } from "@/lib/analytics";

type AccountSummary = {
  trial: {
    id: string;
    status: string;
    trial_started_at: string;
    trial_ends_at: string;
    converted_at?: string | null;
  } | null;
  subscription: {
    id: string;
    plan_tier: string;
    currency: BillingCurrency;
    amount_minor: number;
    status: string;
    current_period_end?: string | null;
    razorpay_subscription_id?: string | null;
    unlocked_addons?: string[];
  } | null;
  devices: Array<{
    id: string;
    machine_id: string;
    device_name: string;
    app_version: string;
    last_seen_at: string;
    created_at: string;
  }>;
  transitions?: Array<{
    to_state: string;
  }>;
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

function formatPlanTitle(tier?: string) {
  if (tier === "founders_pack") return "Founder’s Pack";
  if (tier === "solo_pro") return "Solo Pro";
  if (tier === "lifetime") return "Lifetime Pro";
  if (tier === "admin_grant") return "Pro Access";
  return "Drift Pro";
}

function getTrialDaysRemaining(endsAt: string, referenceMs: number) {
  const diff = new Date(endsAt).getTime() - referenceMs;
  if (diff <= 0) return 0;
  return Math.max(1, Math.ceil(diff / 86400000));
}

export default function AccountPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();

  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [busyDevice, setBusyDevice] = useState<string | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const [keyDrawerOpen, setKeyDrawerOpen] = useState(false);
  const [licenseCode, setLicenseCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutTier, setCheckoutTier] = useState<BillingTier>("solo_pro");
  const [checkoutCurrency, setCheckoutCurrency] = useState<BillingCurrency>("INR");

  const applySummaryPayload = useCallback((payload: AccountSummary, requestTimeMs: number) => {
    setSummary(payload);
    setNowMs(requestTimeMs);

    if (payload.subscription?.currency === "USD" || payload.subscription?.currency === "INR") {
      setCheckoutCurrency(payload.subscription.currency);
    }

    const startedAt = payload.trial?.trial_started_at;
    if (startedAt && typeof window !== "undefined") {
      const startedMs = new Date(startedAt).getTime();
      const isFreshSignup = Number.isFinite(startedMs) && requestTimeMs - startedMs < 5 * 60 * 1000;
      const trackedKey = `drift_signup_tracked_${startedAt}`;
      if (isFreshSignup && !window.sessionStorage.getItem(trackedKey)) {
        window.sessionStorage.setItem(trackedKey, "1");
        trackEvent("sign_up", { method: "clerk" });
      }
    }

    if (typeof window !== "undefined") {
      const checkoutParam = new URLSearchParams(window.location.search).get("checkout");
      if (checkoutParam === "success") {
        setMessage("Payment received. Your Drift license is now active.");
      }
    }
  }, []);

  const fetchSummary = useCallback(async () => {
    const response = await fetch("/api/v1/account/summary", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("Could not load your Drift account right now.");
    }
    const payload = (await response.json()) as AccountSummary;
    applySummaryPayload(payload, Date.now());
  }, [applySummaryPayload]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    void fetch("/api/v1/account/summary", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load your Drift account right now.");
        return (await response.json()) as AccountSummary;
      })
      .then((payload) => {
        if (!cancelled) {
          applySummaryPayload(payload, Date.now());
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not load your Drift account right now.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applySummaryPayload, isLoaded, isSignedIn]);

  async function deactivateDevice(deviceID: string) {
    setBusyDevice(deviceID);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/v1/account/devices/${encodeURIComponent(deviceID)}`, {
        method: "DELETE",
      });
      if (!response.ok && response.status !== 204) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error ?? "Could not disconnect device.");
      }
      setMessage("Mac disconnected from your account.");
      await fetchSummary();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not disconnect device.");
    } finally {
      setBusyDevice(null);
    }
  }

  async function handleRedeemLicense(event: FormEvent) {
    event.preventDefault();
    const cleaned = licenseCode.trim();
    if (!cleaned) return;
    setRedeeming(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/v1/licenses/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key_code: cleaned }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "License key could not be redeemed.");
      }
      setLicenseCode("");
      setKeyDrawerOpen(false);
      setMessage("License activated. Pro access is ready on your Macs.");
      await fetchSummary();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "License key could not be redeemed.");
    } finally {
      setRedeeming(false);
    }
  }

  async function handleCancelSubscription() {
    if (!summary?.subscription?.razorpay_subscription_id) return;
    setCanceling(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/v1/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription_id: summary.subscription.razorpay_subscription_id }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not schedule cancellation.");
      }
      setCancelConfirm(false);
      setMessage("Auto-renewal disabled. You keep access through the end of this billing period.");
      await fetchSummary();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule cancellation.");
    } finally {
      setCanceling(false);
    }
  }

  const sub = summary?.subscription ?? null;
  const trial = summary?.trial ?? null;
  const devices = summary?.devices ?? [];
  const hasCancelScheduled = (summary?.transitions ?? []).some((item) => item.to_state === "cancel_scheduled");

  const hasActivePro = sub?.status === "active" || sub?.status === "authenticated";
  const isRecurring = hasActivePro && (sub?.plan_tier === "monthly" || sub?.plan_tier === "yearly");
  const isSoloPro = hasActivePro && sub?.plan_tier === "solo_pro";
  const isFullPermanentPro =
    hasActivePro &&
    (sub?.plan_tier === "founders_pack" || sub?.plan_tier === "lifetime" || sub?.plan_tier === "admin_grant");

  const trialDaysLeft =
    trial?.status === "active" && trial.trial_ends_at && nowMs > 0
      ? getTrialDaysRemaining(trial.trial_ends_at, nowMs)
      : 0;
  const hasActiveTrial = !hasActivePro && trial?.status === "active" && trialDaysLeft > 0;

  let planHeading = "Free Core";
  let planDescription =
    "Core menu bar monitoring stays free forever. Unlock automated rules and Pro controls across up to 3 Macs.";
  let primaryCtaLabel: string | null = "Unlock Solo Pro";
  let primaryCtaTier: BillingTier = "solo_pro";

  if (isFullPermanentPro) {
    planHeading = `${formatPlanTitle(sub?.plan_tier)} · Active`;
    planDescription = "Every Pro feature and future shader unlocked forever across up to 3 linked Macs.";
    primaryCtaLabel = null;
  } else if (isSoloPro) {
    planHeading = "Solo Pro · Active";
    planDescription = "Owned permanently across up to 3 Macs. Upgrade anytime to add future shaders and packs.";
    primaryCtaLabel = "Upgrade to Founder’s Pack";
    primaryCtaTier = "founders_pack";
  } else if (isRecurring) {
    planHeading = "Drift Pro · Active";
    planDescription = hasCancelScheduled
      ? `Auto-renewal ends ${formatDate(sub?.current_period_end)}. You keep full access until then.`
      : `Renews on ${formatDate(sub?.current_period_end)}. Switch to a one-time license anytime.`;
    primaryCtaLabel = "Switch to One-Time Pro";
    primaryCtaTier = "solo_pro";
  } else if (hasActiveTrial) {
    planHeading = `14-day Pro trial · ${trialDaysLeft === 1 ? "1 day left" : `${trialDaysLeft} days left`}`;
    planDescription = `Full Pro access active through ${formatDate(trial?.trial_ends_at)}. No card required.`;
    primaryCtaLabel = "Unlock Solo Pro";
    primaryCtaTier = "solo_pro";
  } else if (trial?.status === "expired") {
    planHeading = "Free Core";
    planDescription = "Your 14-day Pro trial ended. Core stays free, or unlock permanent Pro across up to 3 Macs.";
    primaryCtaLabel = "Unlock Solo Pro";
    primaryCtaTier = "solo_pro";
  }

  return (
    <main className="account-shell">
      <header className="account-header">
        <Link className="wordmark" href="/">
          <DriftMark /> Drift
        </Link>
        <div className="account-header-right">
          <Show when="signed-in">
            <UserButton />
            <button
              type="button"
              onClick={() => void signOut({ redirectUrl: "/" })}
              className="text-button"
            >
              Sign out
            </button>
          </Show>
          <Show when="signed-out">
            <Link className="text-button" href="/login?redirect_url=/account">
              Sign in
            </Link>
          </Show>
        </div>
      </header>

      <Show when="signed-out">
        <section className="account-stack">
          <div className="account-hero-card">
            <h1>Account</h1>
            <p className="muted">
              Sign in with Google or an email verification code to view your plan, connected Macs, and receipts.
            </p>
            <div className="account-hero-actions">
              <Link className="button button-primary" href="/login?redirect_url=/account">
                Sign in <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              <Link className="button button-secondary" href="/">
                Back to home
              </Link>
            </div>
          </div>
        </section>
      </Show>

      <Show when="signed-in">
        <section className="account-stack">
          <div className="account-title-row">
            <h1>Account</h1>
            {!loading ? (
              <a className="button button-secondary" href="drift://auth/callback">
                Open Drift app <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            ) : null}
          </div>

          {error ? (
            <p className="account-feedback is-error" role="alert">
              {error}
            </p>
          ) : null}
          {message ? (
            <p className="account-feedback is-success" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>{message}</span>
            </p>
          ) : null}

          {loading ? (
            <div className="account-hero-card" aria-busy="true">
              <div className="account-loading-line is-title" />
              <div className="account-loading-line is-body" />
            </div>
          ) : (
            <>
              <section className="account-hero-card" aria-labelledby="plan-status-heading">
                <div className="account-hero-copy">
                  <span className={`account-plan-badge${hasActivePro || hasActiveTrial ? " is-active" : ""}`}>
                    {hasActivePro ? "Pro" : hasActiveTrial ? "Trial" : "Core"}
                  </span>
                  <h2 id="plan-status-heading">{planHeading}</h2>
                  <p className="muted">{planDescription}</p>
                </div>

                {primaryCtaLabel ? (
                  <div className="account-hero-actions">
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => {
                        setCheckoutTier(primaryCtaTier);
                        setCheckoutOpen(true);
                      }}
                    >
                      {primaryCtaLabel} <ArrowUpRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <div className="account-hero-actions">
                    <a className="button button-primary" href="drift://auth/callback">
                      Open Drift app <ArrowUpRight size={15} aria-hidden="true" />
                    </a>
                  </div>
                )}
              </section>

              <section className="account-section-card" aria-labelledby="devices-heading">
                <div className="account-section-head">
                  <div className="account-section-title">
                    <Laptop size={16} strokeWidth={1.6} aria-hidden="true" />
                    <h2 id="devices-heading">Connected Macs</h2>
                  </div>
                  <span className="account-count-pill">{devices.length} / 3</span>
                </div>

                {devices.length === 0 ? (
                  <p className="account-empty-copy">
                    No Macs linked yet. Open Drift on macOS and sign in to link up to 3 machines.
                  </p>
                ) : (
                  <ul className="account-device-list">
                    {devices.map((device) => (
                      <li key={device.id} className="account-device-row">
                        <div className="account-device-meta">
                          <strong>{device.device_name || "Mac"}</strong>
                          <span>
                            {device.app_version ? `v${device.app_version} · ` : ""}
                            Last active {formatDate(device.last_seen_at)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="button button-secondary account-disconnect-btn"
                          onClick={() => void deactivateDevice(device.id)}
                          disabled={busyDevice === device.id}
                        >
                          {busyDevice === device.id ? "Disconnecting…" : "Disconnect"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <footer className="account-utility-footer">
                <div className="account-utility-triggers">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setKeyDrawerOpen((open) => !open)}
                    aria-expanded={keyDrawerOpen}
                  >
                    <KeyRound size={14} strokeWidth={1.6} aria-hidden="true" />
                    <span>{keyDrawerOpen ? "Hide license key" : "Have a license key?"}</span>
                  </button>

                  {isRecurring && !hasCancelScheduled && sub?.razorpay_subscription_id ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setCancelConfirm((open) => !open)}
                      aria-expanded={cancelConfirm}
                    >
                      Cancel auto-renewal
                    </button>
                  ) : null}
                </div>

                {keyDrawerOpen ? (
                  <form className="account-key-form" onSubmit={(event) => void handleRedeemLicense(event)}>
                    <label htmlFor="account-license-key" className="sr-only">
                      License key
                    </label>
                    <input
                      id="account-license-key"
                      type="text"
                      placeholder="DRIFT-XXXX-XXXX-XXXX"
                      value={licenseCode}
                      spellCheck={false}
                      autoComplete="off"
                      onChange={(event) => setLicenseCode(event.target.value.toUpperCase())}
                      disabled={redeeming}
                      required
                    />
                    <button type="submit" className="button button-secondary" disabled={redeeming || !licenseCode.trim()}>
                      {redeeming ? "Activating…" : "Activate"}
                    </button>
                  </form>
                ) : null}

                {cancelConfirm ? (
                  <div className="account-cancel-confirm">
                    <p className="muted">
                      Your Pro access stays active until {formatDate(sub?.current_period_end)}, then auto-renewal stops.
                    </p>
                    <div className="device-row-actions">
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void handleCancelSubscription()}
                        disabled={canceling}
                      >
                        {canceling ? "Canceling…" : "Confirm cancellation"}
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setCancelConfirm(false)}
                        disabled={canceling}
                      >
                        Keep plan
                      </button>
                    </div>
                  </div>
                ) : null}
              </footer>
            </>
          )}
        </section>
      </Show>

      <CheckoutModal
        open={checkoutOpen}
        initialTier={checkoutTier}
        currency={checkoutCurrency}
        onCurrencyChange={setCheckoutCurrency}
        returnPath="/account"
        onClose={() => setCheckoutOpen(false)}
        onVerified={() => {
          setCheckoutOpen(false);
          setMessage("Pro license activated across up to 3 Macs.");
          void fetchSummary();
        }}
      />
    </main>
  );
}
