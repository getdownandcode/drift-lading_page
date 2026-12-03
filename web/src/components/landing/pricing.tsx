"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, ChevronDown, LoaderCircle, Tag } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { type ReleaseInfo } from "./device-scene";

type Currency = "INR" | "USD";
type Tier = "monthly" | "yearly" | "lifetime";
type CheckoutPayload = {
  key_id?: string;
  subscription_id?: string;
  order_id?: string;
  amount?: number;
  currency?: Currency;
  name?: string;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

const plans: Record<Currency, { tier: Tier; name: string; price: string; amountMinor: number; period: string; detail: string }[]> = {
  INR: [
    { tier: "monthly", name: "Monthly", price: "₹199", amountMinor: 19900, period: "/ month", detail: "Billed monthly · cancel any time" },
    { tier: "yearly", name: "Yearly", price: "₹1,499", amountMinor: 149900, period: "/ year", detail: "Save 37% · billed annually" },
    { tier: "lifetime", name: "Lifetime", price: "₹3,499", amountMinor: 349900, period: " once", detail: "One payment. Yours to keep." },
  ],
  USD: [
    { tier: "monthly", name: "Monthly", price: "$3.99", amountMinor: 399, period: "/ month", detail: "Billed monthly · cancel any time" },
    { tier: "yearly", name: "Yearly", price: "$24", amountMinor: 2400, period: "/ year", detail: "Save 50% · billed annually" },
    { tier: "lifetime", name: "Lifetime", price: "$49", amountMinor: 4900, period: " once", detail: "One payment. Yours to keep." },
  ],
};

const faqs = [
  {
    q: "Do I need an account or card for the 14-day trial?",
    a: "No. Download the DMG, open Drift, and start watching builds or agents right away. Your Mac registers an anonymous hashed hardware trial with zero personal information.",
  },
  {
    q: "How does keyless Mac activation work?",
    a: "No license key copy-pasting needed. Sign in once on the web, click Sign in with Drift in the app, and Drift links up to 3 Macs securely via drift://auth/callback.",
  },
  {
    q: "Can I upgrade from Monthly or Yearly to Lifetime later?",
    a: "Yes. You can switch to Lifetime or cancel automatic renewal directly from your Account page at any time.",
  },
  {
    q: "What happens when my Mac is offline?",
    a: "Once connected, Drift verifies your status cleanly with a 14-day offline grace period so flights and trains never interrupt your work.",
  },
];

function formatMoney(minor: number, currency: Currency): string {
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

export default function Pricing({ release }: { release: ReleaseInfo }) {
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>("INR");
  const [coupon, setCoupon] = useState("");
  const [couponTier, setCouponTier] = useState<Tier>("yearly");
  const [couponState, setCouponState] = useState("");
  const [couponNeedsLogin, setCouponNeedsLogin] = useState(false);
  const [validatedDiscount, setValidatedDiscount] = useState<{ code: string; tier: Tier; currency: Currency; finalMinor: number } | null>(null);
  const [busy, setBusy] = useState<Tier | null>(null);
  const [error, setError] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const downloadURL = release.dmg_url || "https://github.com/getdownandcode/Nodo/releases/latest";

  async function validateCoupon() {
    setCouponState("Checking…");
    setCouponNeedsLogin(false);
    setError("");
    try {
      const response = await fetch("/api/v1/discounts/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: coupon.trim(), plan_tier: couponTier, currency }),
      });
      if (response.status === 401) {
        setValidatedDiscount(null);
        setCouponNeedsLogin(true);
        setCouponState("Sign in first to validate and apply promo codes.");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "That code is not available for this plan.");

      const normalized = coupon.trim().toUpperCase();
      const finalMinor = Number(data.final_amount_minor);
      setValidatedDiscount({ code: normalized, tier: couponTier, currency, finalMinor });
      setCouponState(`Applied to ${couponTier} · ${formatMoney(finalMinor, currency)}`);
      trackEvent("apply_discount", { currency, plan_tier: couponTier });
    } catch (cause) {
      setValidatedDiscount(null);
      setCouponState(cause instanceof Error ? cause.message : "Could not validate that code.");
    }
  }

  async function checkout(tier: Tier) {
    setBusy(tier);
    setError("");
    trackEvent("begin_checkout", { currency, plan_tier: tier });
    try {
      const discountCode =
        validatedDiscount && validatedDiscount.tier === tier && validatedDiscount.currency === currency
          ? validatedDiscount.code
          : undefined;
      const response = await fetch("/api/v1/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_tier: tier, currency, ...(discountCode ? { discount_code: discountCode } : {}) }),
      });
      if (response.status === 401) {
        router.push(`/login?next=${encodeURIComponent("/#pricing")}`);
        return;
      }
      const payload = (await response.json()) as CheckoutPayload & { error?: string };
      if (!response.ok || !payload.key_id) {
        throw new Error(payload.error ?? "Checkout is not configured yet.");
      }
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Could not load payment checkout.");
      const instance = new window.Razorpay({
        key: payload.key_id,
        amount: payload.amount,
        currency: payload.currency ?? currency,
        name: "Drift",
        description: `Drift Pro (${tier})`,
        order_id: payload.order_id,
        subscription_id: payload.subscription_id,
        handler: async (result: Record<string, string>) => {
          const verify = await fetch("/api/v1/billing/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpay_order_id: result.razorpay_order_id,
              razorpay_subscription_id: result.razorpay_subscription_id,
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
            router.push("/account?checkout=success");
          } else {
            setError("Payment was received, but verification is pending. Check your account page shortly.");
          }
        },
      });
      instance.open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start checkout.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="chapter pricing-chapter" id="pricing">
      <div className="chapter-inner pricing-inner">
        <div className="pricing-heading" data-reveal>
          <p className="eyebrow">06 / PRICING, TRIAL &amp; CHECKOUT</p>
          <h2>
            Try it for two weeks.
            <br />
            <em>Keep the good nights.</em>
          </h2>
          <p>Fourteen days to feel the difference. No card required to start.</p>
          <div className="currency-switch" role="group" aria-label="Currency">
            <button
              type="button"
              className={currency === "INR" ? "active" : ""}
              onClick={() => {
                setCurrency("INR");
                setValidatedDiscount(null);
                setCouponState("");
              }}
            >
              ₹ INR
            </button>
            <button
              type="button"
              className={currency === "USD" ? "active" : ""}
              onClick={() => {
                setCurrency("USD");
                setValidatedDiscount(null);
                setCouponState("");
              }}
            >
              $ USD
            </button>
          </div>
        </div>

        <div className="plan-grid" data-reveal>
          <article className="trial-card">
            <span className="plan-label">START HERE</span>
            <h3>14 days free</h3>
            <p>Full access to Drift Pro. Download the app and start watching work today.</p>
            <ul>
              <li>
                <Check size={15} /> All watch rules &amp; battery guard
              </li>
              <li>
                <Check size={15} /> Claude Code hooks &amp; CLI
              </li>
              <li>
                <Check size={15} /> No card or sign-in required
              </li>
            </ul>
            <a
              href={downloadURL}
              className="button button-light"
              onClick={() => trackEvent("download_trial_dmg", { source: "pricing" })}
            >
              Download Drift <ArrowUpRight size={16} />
            </a>
          </article>

          {plans[currency].map((plan) => {
            const hasDiscount =
              validatedDiscount && validatedDiscount.tier === plan.tier && validatedDiscount.currency === currency;
            return (
              <article className={`plan-card ${plan.tier === "yearly" ? "plan-featured" : ""}`} key={plan.tier}>
                <span className="plan-label">{plan.name.toUpperCase()}</span>
                {plan.tier === "yearly" && <span className="popular-tag">BEST VALUE</span>}
                <h3>
                  {hasDiscount ? (
                    <>
                      <s className="price-strike">{plan.price}</s> {formatMoney(validatedDiscount.finalMinor, currency)}
                    </>
                  ) : (
                    plan.price
                  )}
                  <small>{plan.period}</small>
                </h3>
                <p>{plan.detail}</p>
                <button
                  type="button"
                  className="button button-outline"
                  disabled={busy !== null}
                  onClick={() => checkout(plan.tier)}
                >
                  {busy === plan.tier ? <LoaderCircle size={16} className="spin" /> : null}
                  Get {plan.name} <ArrowUpRight size={15} />
                </button>
              </article>
            );
          })}
        </div>

        <div className="coupon-row" data-reveal>
          <Tag size={17} />
          <label htmlFor="coupon-code">Promo code</label>
          <input
            id="coupon-code"
            value={coupon}
            onChange={(event) => setCoupon(event.target.value)}
            placeholder="ENTER CODE"
          />
          <select
            aria-label="Plan for promo code"
            value={couponTier}
            onChange={(event) => setCouponTier(event.target.value as Tier)}
          >
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
            <option value="lifetime">Lifetime</option>
          </select>
          <button type="button" onClick={() => void validateCoupon()} disabled={!coupon.trim()}>
            Apply
          </button>
          <span role="status">
            {couponState}{" "}
            {couponNeedsLogin ? (
              <Link className="coupon-signin" href="/login?next=%2F%23pricing">
                Sign in ↗
              </Link>
            ) : null}
          </span>
        </div>
        {error && (
          <p className="checkout-error" role="alert">
            {error}
          </p>
        )}

        <p className="pricing-foot">
          Payments processed securely by Razorpay · Up to 3 Macs per account · Cancel or upgrade to Lifetime any time.
        </p>

        <div className="faq-section" data-reveal>
          <p className="eyebrow">FREQUENTLY ASKED</p>
          <div className="faq-list">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div className={`faq-item ${isOpen ? "is-open" : ""}`} key={item.q}>
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <ChevronDown size={16} />
                  </button>
                  {isOpen && <p className="faq-answer">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
