"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, LoaderCircle, Tag, X } from "lucide-react";
import { trackEvent } from "@/lib/analytics";

export type BillingCurrency = "INR" | "USD";
export type BillingTier = "solo_pro" | "founders_pack";

interface CheckoutPayload {
  configured?: boolean;
  order_id?: string;
  key_id?: string;
  amount?: number;
  currency?: BillingCurrency;
  error?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

const BASE_AMOUNTS: Record<BillingCurrency, Record<BillingTier, { minor: number; regular?: string }>> = {
  INR: {
    solo_pro: { minor: 99900, regular: "₹1,999" },
    founders_pack: { minor: 169900 },
  },
  USD: {
    solo_pro: { minor: 1499, regular: "$24" },
    founders_pack: { minor: 1999 },
  },
};

export function formatBillingMoney(minor: number, currency: BillingCurrency): string {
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

export function CheckoutModal(props: {
  open: boolean;
  initialTier: BillingTier;
  currency: BillingCurrency;
  onCurrencyChange: (next: BillingCurrency) => void;
  returnPath: string;
  onClose: () => void;
  onVerified?: (tier: BillingTier) => void;
}) {
  if (!props.open) return null;
  return <CheckoutModalDialog key={props.initialTier} {...props} />;
}

function CheckoutModalDialog({
  initialTier,
  currency,
  onCurrencyChange,
  returnPath,
  onClose,
  onVerified,
}: {
  open: boolean;
  initialTier: BillingTier;
  currency: BillingCurrency;
  onCurrencyChange: (next: BillingCurrency) => void;
  returnPath: string;
  onClose: () => void;
  onVerified?: (tier: BillingTier) => void;
}) {
  const router = useRouter();
  const [tier, setTier] = useState<BillingTier>(initialTier);
  const [showPromo, setShowPromo] = useState(false);
  const [coupon, setCoupon] = useState("");
  const [couponState, setCouponState] = useState("");
  const [couponError, setCouponError] = useState(false);
  const [couponNeedsLogin, setCouponNeedsLogin] = useState(false);
  const [validatedDiscount, setValidatedDiscount] = useState<{
    code: string;
    tier: BillingTier;
    currency: BillingCurrency;
    finalMinor: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingPromo, setCheckingPromo] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const baseInfo = BASE_AMOUNTS[currency][tier];
  const discountActive =
    validatedDiscount && validatedDiscount.tier === tier && validatedDiscount.currency === currency
      ? validatedDiscount
      : null;
  const finalMinor = discountActive ? discountActive.finalMinor : baseInfo.minor;
  const planTitle = tier === "founders_pack" ? "Founder's Pack" : "Solo Pro";

  function switchCurrency(next: BillingCurrency) {
    onCurrencyChange(next);
    setValidatedDiscount(null);
    setCouponState("");
    setCouponError(false);
    setCouponNeedsLogin(false);
  }

  async function validateCoupon() {
    if (!coupon.trim() || checkingPromo) return;
    setCheckingPromo(true);
    setCouponState("");
    setCouponError(false);
    setCouponNeedsLogin(false);
    setError("");
    try {
      const response = await fetch("/api/v1/discounts/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: coupon.trim(), plan_tier: tier, currency }),
      });
      if (response.status === 401) {
        setValidatedDiscount(null);
        setCouponNeedsLogin(true);
        setCouponState("Sign in first to apply promo codes.");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "That code is not available for this plan.");

      const normalized = coupon.trim().toUpperCase();
      const finalVal = Number(data.final_amount_minor);
      setValidatedDiscount({ code: normalized, tier, currency, finalMinor: finalVal });
      setCouponState(`Applied (${normalized}) — total ${formatBillingMoney(finalVal, currency)}`);
      trackEvent("apply_discount", { currency, plan_tier: tier });
    } catch (cause) {
      setValidatedDiscount(null);
      setCouponError(true);
      setCouponState(cause instanceof Error ? cause.message : "Could not validate that code.");
    } finally {
      setCheckingPromo(false);
    }
  }

  async function startPayment() {
    setBusy(true);
    setError("");
    trackEvent("begin_checkout", { currency, plan_tier: tier });
    try {
      const response = await fetch("/api/v1/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_tier: tier,
          currency,
          ...(discountActive ? { discount_code: discountActive.code } : {}),
        }),
      });
      if (response.status === 401) {
        router.push(`/login?redirect_url=${encodeURIComponent(returnPath)}`);
        return;
      }
      const payload = (await response.json()) as CheckoutPayload;
      if (!response.ok || payload.configured === false || !payload.key_id || !payload.order_id) {
        throw new Error(
          payload.configured === false
            ? "Razorpay checkout keys are not configured on this server yet."
            : payload.error ?? "Could not start checkout.",
        );
      }
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Could not load payment checkout.");
      const instance = new window.Razorpay({
        key: payload.key_id,
        amount: payload.amount,
        currency: payload.currency ?? currency,
        name: "Drift",
        description: tier === "founders_pack" ? "Drift Founder's Pack (Pro + Skin DLC)" : "Drift Solo Pro (One-Time)",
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
              currency,
              plan_tier: tier,
              transaction_id: result.razorpay_payment_id || result.razorpay_order_id || "",
            });
            onClose();
            if (onVerified) {
              onVerified(tier);
            } else {
              router.push("/account?checkout=success");
            }
          } else {
            setError("Payment received; verification pending. Check your account page shortly.");
          }
        },
      });
      instance.open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start checkout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="checkout-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="checkout-modal">
        <div className="checkout-modal-head">
          <div>
            <h2 id="checkout-modal-title">Complete your purchase</h2>
            <p>One-time license for up to 3 Macs.</p>
          </div>
          <button
            type="button"
            className="checkout-close-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close checkout"
          >
            <X size={16} strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        <div className="checkout-plan-selector" role="group" aria-label="Select plan">
          {(["solo_pro", "founders_pack"] as const).map((option) => {
            const active = tier === option;
            const info = BASE_AMOUNTS[currency][option];
            return (
              <button
                key={option}
                type="button"
                className={active ? "checkout-tier-option active" : "checkout-tier-option"}
                aria-pressed={active}
                onClick={() => {
                  setTier(option);
                  setError("");
                }}
              >
                <span>{option === "solo_pro" ? "Solo Pro" : "Founder's Pack"}</span>
                <strong className="tabular-nums">{formatBillingMoney(info.minor, currency)}</strong>
              </button>
            );
          })}
        </div>

        <div className="checkout-meta-bar">
          <span>Currency</span>
          <div className="currency-switch" role="group" aria-label="Checkout currency">
            <button
              type="button"
              className={currency === "INR" ? "active" : ""}
              aria-pressed={currency === "INR"}
              onClick={() => switchCurrency("INR")}
            >
              ₹ INR
            </button>
            <button
              type="button"
              className={currency === "USD" ? "active" : ""}
              aria-pressed={currency === "USD"}
              onClick={() => switchCurrency("USD")}
            >
              $ USD
            </button>
          </div>
        </div>

        <div className="checkout-promo-block">
          {!showPromo && !discountActive ? (
            <button type="button" className="checkout-promo-toggle" onClick={() => setShowPromo(true)}>
              <Tag size={14} strokeWidth={1.6} aria-hidden="true" />
              Have a promo code?
            </button>
          ) : (
            <div className="checkout-promo-form">
              <label htmlFor="modal-promo-code" className="sr-only">
                Promo code
              </label>
              <input
                id="modal-promo-code"
                value={coupon}
                onChange={(event) => setCoupon(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && coupon.trim()) {
                    event.preventDefault();
                    void validateCoupon();
                  }
                }}
                placeholder="Promo code…"
                spellCheck={false}
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => void validateCoupon()}
                disabled={!coupon.trim() || checkingPromo}
              >
                {checkingPromo ? "Checking…" : "Apply"}
              </button>
            </div>
          )}

          {couponState ? (
            <p className={couponError ? "checkout-promo-note is-error" : "checkout-promo-note"} role="status">
              {couponState}{" "}
              {couponNeedsLogin ? (
                <Link href={`/login?redirect_url=${encodeURIComponent(returnPath)}`}>Sign in ↗</Link>
              ) : null}
            </p>
          ) : null}
        </div>

        <div className="checkout-total-row">
          <span>Total due</span>
          <strong className="tabular-nums">
            {discountActive ? (
              <>
                <s className="price-strike">{formatBillingMoney(baseInfo.minor, currency)}</s>{" "}
                {formatBillingMoney(finalMinor, currency)}
              </>
            ) : (
              formatBillingMoney(finalMinor, currency)
            )}
          </strong>
        </div>

        {error ? (
          <p className="checkout-modal-error" role="alert">
            {error}
          </p>
        ) : null}

        <button type="button" className="checkout-pay-btn" disabled={busy} onClick={() => void startPayment()}>
          {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : null}
          Pay {formatBillingMoney(finalMinor, currency)} for {planTitle}
          <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
