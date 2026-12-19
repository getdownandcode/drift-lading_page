"use client";

import { useState } from "react";
import { ArrowUpRight, Check, ChevronDown } from "lucide-react";
import { CheckoutModal, type BillingCurrency, type BillingTier } from "@/components/billing/checkout-modal";

const plans: Record<
  BillingCurrency,
  Array<{
    tier: BillingTier;
    name: string;
    badge?: string;
    price: string;
    regularPrice?: string;
    period: string;
    detail: string;
    features: string[];
  }>
> = {
  INR: [
    {
      tier: "solo_pro",
      name: "Solo Pro",
      badge: "Launch offer",
      price: "₹999",
      regularPrice: "₹1,999",
      period: "one-time · 3 Macs",
      detail: "Unlock all local automation features forever with a single payment.",
      features: [
        "Unlimited app, process & download rules",
        "Auto-watch CPU spikes (>60% for 60s)",
        "CLI wrappers & Claude Code hooks",
        "Menu-bar popover & banner history",
        "Activate up to 3 Macs",
      ],
    },
    {
      tier: "founders_pack",
      name: "Founder's Pack",
      badge: "Pro + Skins",
      price: "₹1,699",
      period: "one-time · 3 Macs",
      detail: "Everything in Solo Pro plus every future Kuro notch skin release.",
      features: [
        "Everything in Solo Pro forever",
        "All upcoming Kuro Skin DLC packs",
        "Direct license key inside your account",
        "Zero recurring billing",
      ],
    },
  ],
  USD: [
    {
      tier: "solo_pro",
      name: "Solo Pro",
      badge: "Launch offer",
      price: "$14.99",
      regularPrice: "$24",
      period: "one-time · 3 Macs",
      detail: "Unlock all local automation features forever with a single payment.",
      features: [
        "Unlimited app, process & download rules",
        "Auto-watch CPU spikes (>60% for 60s)",
        "CLI wrappers & Claude Code hooks",
        "Menu-bar popover & banner history",
        "Activate up to 3 Macs",
      ],
    },
    {
      tier: "founders_pack",
      name: "Founder's Pack",
      badge: "Pro + Skins",
      price: "$19.99",
      period: "one-time · 3 Macs",
      detail: "Everything in Solo Pro plus every future Kuro notch skin release.",
      features: [
        "Everything in Solo Pro forever",
        "All upcoming Kuro Skin DLC packs",
        "Direct license key inside your account",
        "Zero recurring billing",
      ],
    },
  ],
};

const faqs = [
  {
    q: "What happens when the 14-day Pro trial finishes?",
    a: "Drift automatically drops to Free Core without interrupting active assertions. Manual keep-awake, one rule, and one coding agent hook continue working.",
  },
  {
    q: "Can Drift ever drain my Mac battery?",
    a: "No. Battery guard releases every held assertion automatically when charge drops below 20% or when watched tasks finish.",
  },
  {
    q: "How does linking my Mac work without manual keys?",
    a: "Sign in from the Drift app once and macOS opens your browser to authorize a short-lived device token via drift://auth/callback.",
  },
  {
    q: "Does Drift send my process list or commands to the cloud?",
    a: "No. Rules, kqueue monitors, and hook events run locally on your Mac.",
  },
];

export default function Pricing() {
  const [currency, setCurrency] = useState<BillingCurrency>("USD");
  const [checkoutTier, setCheckoutTier] = useState<BillingTier | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <section className="chapter pricing-chapter" id="pricing">
      <div className="wrap pricing-inner">
        <div className="pricing-head-row">
          <div className="section-head">
            <h2>Pay once for Pro, keep Free Core forever.</h2>
            <p>Start with a cardless 14-day Pro trial on first launch, or unlock Solo Pro with a single payment.</p>
          </div>

          <div className="currency-switch" role="group" aria-label="Currency">
            <button
              type="button"
              className={currency === "INR" ? "active" : ""}
              aria-pressed={currency === "INR"}
              onClick={() => setCurrency("INR")}
            >
              ₹ INR
            </button>
            <button
              type="button"
              className={currency === "USD" ? "active" : ""}
              aria-pressed={currency === "USD"}
              onClick={() => setCurrency("USD")}
            >
              $ USD
            </button>
          </div>
        </div>

        <div className="pro-grid">
          {plans[currency].map((plan) => {
            const isFeatured = plan.tier === "solo_pro";
            return (
              <article key={plan.tier} className={isFeatured ? "plan-card plan-featured" : "plan-card"}>
                <div className="plan-summary">
                  <div className="plan-card-head">
                    <h3 className="plan-label">{plan.name}</h3>
                    {plan.badge ? <span className="plan-badge">{plan.badge}</span> : null}
                  </div>
                  <div className="plan-price-row">
                    <p className="plan-price tabular-nums">
                      {plan.regularPrice ? <s className="price-strike">{plan.regularPrice}</s> : null}
                      <span>{plan.price}</span>
                    </p>
                    <span className="plan-period">{plan.period}</span>
                  </div>
                  <p className="plan-detail">{plan.detail}</p>
                </div>
                <ul className="plan-features">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <Check size={15} strokeWidth={1.6} aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={isFeatured ? "button button-primary w-full mt-auto" : "button button-secondary w-full mt-auto"}
                  onClick={() => setCheckoutTier(plan.tier)}
                >
                  {isFeatured ? "Buy Solo Pro" : "Get Founder's Pack"}
                  <ArrowUpRight size={15} strokeWidth={1.6} aria-hidden="true" />
                </button>
              </article>
            );
          })}
        </div>

        <div className="faq-section">
          <h3>Questions</h3>
          <div className="faq-list">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div className={`faq-item ${isOpen ? "is-open" : ""}`} key={item.q}>
                  <button
                    type="button"
                    className="faq-trigger"
                    aria-expanded={isOpen}
                    onClick={() => {
                      setOpenFaq(isOpen ? null : idx);
                      window.setTimeout(() => {
                        window.dispatchEvent(new CustomEvent("drift:layout-change"));
                      }, 280);
                    }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown size={16} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                  <div className="faq-answer-wrap" aria-hidden={!isOpen}>
                    <p className="faq-answer">{item.a}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <CheckoutModal
        open={checkoutTier !== null}
        initialTier={checkoutTier ?? "solo_pro"}
        currency={currency}
        onCurrencyChange={setCurrency}
        returnPath="/#pricing"
        onClose={() => setCheckoutTier(null)}
      />
    </section>
  );
}
