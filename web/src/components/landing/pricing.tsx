"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, ChevronDown, LoaderCircle, Tag } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { type ReleaseInfo } from "./device-scene";

type Currency = "INR" | "USD";
type Tier = "solo_pro" | "founders_pack";
type CheckoutPayload = {
  key_id?: string;
  order_id?: string;
  amount?: number;
  currency?: Currency;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

const plans: Record<
  Currency,
  {
    tier: Tier;
    name: string;
    badge?: string;
    price: string;
    regularPrice?: string;
    amountMinor: number;
    period: string;
    detail: string;
    features: string[];
  }[]
> = {
  INR: [
    {
      tier: "solo_pro",
      name: "Solo Pro",
      badge: "LAUNCH OFFER",
      price: "₹999",
      regularPrice: "₹1,999",
      amountMinor: 99900,
      period: " once · 3 Macs",
      detail: "Pay once for all local Pro features permanently. No recurring subscription.",
      features: [
        "Unlimited watch rules & coding agents",
        "Now Playing, Meeting Copilot & Agent Cockpit",
        "BYO phone webhooks, Focus stats & Pro skins",
      ],
    },
    {
      tier: "founders_pack",
      name: "Founder's Pack",
      badge: "PRO + SKIN DLC",
      price: "₹1,699",
      amountMinor: 169900,
      period: " once · 3 Macs",
      detail: "Everything in Solo Pro forever plus all future Kuro Skin DLC releases.",
      features: [
        "Everything in Solo Pro (up to 3 Macs)",
        "Unlocks founders_skins & upcoming skin drops",
        "Synced automatically to Drift on sign-in",
      ],
    },
  ],
  USD: [
    {
      tier: "solo_pro",
      name: "Solo Pro",
      badge: "LAUNCH OFFER",
      price: "$14.99",
      regularPrice: "$24",
      amountMinor: 1499,
      period: " once · 3 Macs",
      detail: "Pay once for all local Pro features permanently. No recurring subscription.",
      features: [
        "Unlimited watch rules & coding agents",
        "Now Playing, Meeting Copilot & Agent Cockpit",
        "BYO phone webhooks, Focus stats & Pro skins",
      ],
    },
    {
      tier: "founders_pack",
      name: "Founder's Pack",
      badge: "PRO + SKIN DLC",
      price: "$19.99",
      amountMinor: 1999,
      period: " once · 3 Macs",
      detail: "Everything in Solo Pro forever plus all future Kuro Skin DLC releases.",
      features: [
        "Everything in Solo Pro (up to 3 Macs)",
        "Unlocks founders_skins & upcoming skin drops",
        "Synced automatically to Drift on sign-in",
      ],
    },
  ],
};

const faqs = [
  {
    q: "What happens after the 14-day Pro trial ends?",
    a: "Free Core keeps working forever—manual keep-awake, 1 watch rule, 1 agent integration, 5-item notch tray, basic Kuro skin, and local notifications. Running jobs are never interrupted at a paywall.",
  },
  {
    q: "Do I need a card or account to start the trial?",
    a: "No. Download the DMG, open Drift, and start watching builds or agents right away. Your Mac registers an anonymous hashed hardware trial with zero personal information.",
  },
  {
    q: "Why one-time pricing instead of a subscription?",
    a: "Local Mac utilities should be owned, not rented. One payment unlocks Solo Pro across up to 3 personal Macs with zero copy-pasted license keys via drift://auth/callback.",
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
  const [currency, setCurrency] = useState<Currency>("USD");
  const [coupon, setCoupon] = useState("");
  const [couponTier, setCouponTier] = useState<Tier>("solo_pro");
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
      setCouponState(`Applied to ${couponTier === "solo_pro" ? "Solo Pro" : "Founder's Pack"} · ${formatMoney(finalMinor, currency)}`);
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
      if (!response.ok || !payload.key_id || !payload.order_id) {
        throw new Error(payload.error ?? "Checkout is not configured yet.");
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
          <p className="eyebrow">06 / PRICING · PAY ONCE, KEEP IT LOCAL</p>
          <h2>
            Free Core forever.
            <br />
            <em>Pay once for Pro.</em>
          </h2>
          <p>Start with a cardless 14-day Pro trial, keep Free Core forever, or unlock Solo Pro with a single payment.</p>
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
            <span className="plan-label">FREE CORE + 14-DAY PRO TRIAL</span>
            <h3>
              {currency === "INR" ? "₹0" : "$0"}
              <small> forever · no card</small>
            </h3>
            <p>14 days of full Pro on first launch, then Free Core keeps working without locking your Mac.</p>
            <ul>
              <li>
                <Check size={15} /> Manual keep-awake, local alerts &amp; basic Kuro skin
              </li>
              <li>
                <Check size={15} /> 1 watch rule, 1 coding agent hook, 5-item tray
              </li>
              <li>
                <Check size={15} /> Running jobs never cut off at paywall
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
              <article className={`plan-card ${plan.tier === "solo_pro" ? "plan-featured" : ""}`} key={plan.tier}>
                <span className="plan-label">{plan.name.toUpperCase()}</span>
                {plan.badge && <span className="popular-tag">{plan.badge}</span>}
                <h3>
                  {hasDiscount ? (
                    <>
                      <s className="price-strike">{plan.price}</s> {formatMoney(validatedDiscount.finalMinor, currency)}
                    </>
                  ) : (
                    <>
                      {plan.regularPrice ? <s className="price-strike">{plan.regularPrice}</s> : null}
                      {plan.price}
                    </>
                  )}
                  <small>{plan.period}</small>
                </h3>
                <p>{plan.detail}</p>
                <ul>
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <Check size={15} /> {feat}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={plan.tier === "solo_pro" ? "button button-mint" : "button button-outline"}
                  disabled={busy !== null}
                  onClick={() => checkout(plan.tier)}
                >
                  {busy === plan.tier ? <LoaderCircle size={16} className="spin" /> : null}
                  {plan.tier === "solo_pro" ? "Buy Solo Pro" : "Get Founder's Pack"} <ArrowUpRight size={15} />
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
            <option value="solo_pro">Solo Pro</option>
            <option value="founders_pack">Founder&apos;s Pack</option>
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
          One-time payments via Razorpay · Unlock up to 3 Macs per account · No subscription required for local Pro.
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
