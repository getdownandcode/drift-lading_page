"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Check, LoaderCircle, Tag } from "lucide-react";

type Currency = "INR" | "USD";
type Tier = "monthly" | "yearly" | "lifetime";
type CheckoutPayload = { key_id?: string; subscription_id?: string; order_id?: string; amount?: number; currency?: Currency; name?: string };
declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void }; } }
const plans: Record<Currency, { tier: Tier; name: string; price: string; period: string; detail: string }[]> = {
  INR: [{ tier: "monthly", name: "Monthly", price: "₹199", period: "/ month", detail: "Billed monthly" }, { tier: "yearly", name: "Yearly", price: "₹1,499", period: "/ year", detail: "Save 37% · billed yearly" }, { tier: "lifetime", name: "Lifetime", price: "₹3,499", period: " once", detail: "One payment. Yours to keep." }],
  USD: [{ tier: "monthly", name: "Monthly", price: "$3.99", period: "/ month", detail: "Billed monthly" }, { tier: "yearly", name: "Yearly", price: "$24", period: "/ year", detail: "Save 50% · billed yearly" }, { tier: "lifetime", name: "Lifetime", price: "$49", period: " once", detail: "One payment. Yours to keep." }],
};

async function loadRazorpay() {
  if (window.Razorpay) return true;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script"); script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(); script.onerror = () => reject(new Error("Could not load payment checkout.")); document.body.appendChild(script);
  });
  return Boolean(window.Razorpay);
}

export default function Pricing() {
  const router = useRouter();
  const [currency, setCurrency] = useState<Currency>("INR");
  const [coupon, setCoupon] = useState("");
  const [couponState, setCouponState] = useState("");
  const [discount, setDiscount] = useState("");
  const [busy, setBusy] = useState<Tier | null>(null);
  const [error, setError] = useState("");
  async function validateCoupon(tier: Tier) {
    setCouponState("Checking…"); setError("");
    try {
      const response = await fetch("/api/v1/discounts/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: coupon, plan_tier: tier, currency }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "That code is not available for this plan.");
      setDiscount(coupon.trim().toUpperCase());
      const finalAmount = Number(data.final_amount_minor) / 100;
      setCouponState(`Code applied · ${new Intl.NumberFormat(undefined, { style: "currency", currency }).format(finalAmount)}`);
      const browserWindow = window as Window & { gtag?: (...args: unknown[]) => void };
      browserWindow.gtag?.("event", "apply_discount", { currency, plan_tier: tier });
    } catch (cause) { setDiscount(""); setCouponState(cause instanceof Error ? cause.message : "Could not validate that code."); }
  }
  async function checkout(tier: Tier) {
    setBusy(tier); setError("");
    const browserWindow = window as Window & { gtag?: (...args: unknown[]) => void };
    browserWindow.gtag?.("event", "begin_checkout", { currency, plan_tier: tier });
    try {
      const response = await fetch("/api/v1/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan_tier: tier, currency, ...(discount ? { discount_code: discount } : {}) }) });
      const payload = await response.json() as CheckoutPayload & { error?: string };
      if (response.status === 401) { router.push(`/login?next=${encodeURIComponent("/#pricing")}`); return; }
      if (!response.ok || !payload.key_id) throw new Error(payload.error ?? "Checkout is not configured yet.");
      await loadRazorpay();
      if (!window.Razorpay) throw new Error("Could not load payment checkout.");
      const instance = new window.Razorpay({ key: payload.key_id, amount: payload.amount, currency: payload.currency ?? currency, name: "Drift", description: `${tier} plan`, order_id: payload.order_id, subscription_id: payload.subscription_id, handler: async (result: Record<string, string>) => {
        const verify = await fetch("/api/v1/billing/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ razorpay_order_id: result.razorpay_order_id, razorpay_subscription_id: result.razorpay_subscription_id, razorpay_payment_id: result.razorpay_payment_id, razorpay_signature: result.razorpay_signature }) });
        if (verify.ok) router.push("/account?checkout=success");
      } });
      instance.open();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start checkout."); }
    finally { setBusy(null); }
  }
  return <section className="chapter pricing-chapter" id="pricing"><div className="chapter-inner pricing-inner">
    <div className="pricing-heading" data-reveal><p className="eyebrow">06 / PRICING, TRIAL & CHECKOUT</p><h2>Try it for two weeks.<br /><em>Keep the good nights.</em></h2><p>Fourteen days to see the difference. No card needed to start your trial.</p><div className="currency-switch" role="group" aria-label="Currency"><button className={currency === "INR" ? "active" : ""} onClick={() => setCurrency("INR")}>₹ INR</button><button className={currency === "USD" ? "active" : ""} onClick={() => setCurrency("USD")}>$ USD</button></div></div>
    <div className="plan-grid" data-reveal><article className="trial-card"><span className="plan-label">START HERE</span><h3>14 days free</h3><p>Full access to Drift Pro. Download the app and start watching work today.</p><ul><li><Check size={15} /> All watch rules</li><li><Check size={15} /> Claude Code hooks</li><li><Check size={15} /> No card required</li></ul><a href="https://github.com/getdownandcode/Nodo/releases/latest" className="button button-light">Download Drift <ArrowUpRight size={16} /></a></article>
      {plans[currency].map((plan) => <article className={`plan-card ${plan.tier === "yearly" ? "plan-featured" : ""}`} key={plan.tier}><span className="plan-label">{plan.name.toUpperCase()}</span>{plan.tier === "yearly" && <span className="popular-tag">BEST VALUE</span>}<h3>{plan.price}<small>{plan.period}</small></h3><p>{plan.detail}</p><button className="button button-outline" disabled={busy !== null} onClick={() => checkout(plan.tier)}>{busy === plan.tier ? <LoaderCircle size={16} className="spin" /> : null}Get {plan.name}<ArrowUpRight size={15} /></button></article> )}</div>
    <div className="coupon-row" data-reveal><Tag size={17} /><label htmlFor="coupon-code">Have a promo code?</label><input id="coupon-code" value={coupon} onChange={(event) => setCoupon(event.target.value)} placeholder="Enter code" /><button onClick={() => validateCoupon("yearly")} disabled={!coupon.trim()}>Apply</button><span role="status">{couponState}</span></div>{error && <p className="checkout-error" role="alert">{error}</p>}
    <p className="pricing-foot">Payments processed securely by Razorpay. Cancel a subscription any time from your account.</p>
  </div></section>;
}
