"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Device = { id: string; device_name: string; app_version?: string; last_seen_at?: string; created_at?: string };
type Summary = {
  trial?: { status: string; trial_ends_at: string } | null;
  subscription?: { status: string; plan_tier: string; currency: string; current_period_end?: string | null; razorpay_subscription_id?: string | null } | null;
  devices?: Device[];
  transitions?: { from_state: string; to_state: string; trigger_source: string; created_at: string }[];
};

function date(value?: string | null) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "—";
}

export default function AccountPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [message, setMessage] = useState("Loading your Drift account…");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/v1/account/summary", { cache: "no-store" });
    if (response.status === 401) { router.push("/login"); return; }
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Could not load your account.");
    setSummary(payload);
    setMessage("");
  }, [router]);

  useEffect(() => {
    void fetch("/api/v1/account/summary", { cache: "no-store" }).then(async (response) => {
      if (response.status === 401) { router.push("/login"); return null; }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load your account.");
      return payload as Summary;
    }).then((payload) => { if (payload) { setSummary(payload); setMessage(""); } }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load your account."));
  }, [router]);

  async function deactivate(deviceID: string) {
    setBusy(deviceID);
    try {
      const response = await fetch(`/api/v1/account/devices/${encodeURIComponent(deviceID)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not deactivate this Mac.");
      await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not deactivate this Mac."); }
    finally { setBusy(""); }
  }

  async function redeem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy("redeem"); setMessage("");
    try {
      const response = await fetch("/api/v1/licenses/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key_code: key.trim() }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "That key could not be redeemed.");
      setKey(""); setMessage("Key redeemed. Your Drift access is updated."); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not redeem that key."); }
    finally { setBusy(""); }
  }

  async function cancelPlan() {
    setBusy("cancel"); setMessage("");
    try {
      const response = await fetch("/api/v1/billing/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription_id: summary?.subscription?.razorpay_subscription_id ?? "" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not schedule cancellation.");
      setMessage("Cancellation scheduled for the end of your billing period."); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not cancel the plan."); }
    finally { setBusy(""); }
  }

  async function signOut() {
    await fetch("/api/auth/sign-out", { method: "POST" });
    router.push("/");
  }

  const pro = summary?.subscription?.status === "active";
  return (
    <main className="account-shell account-wide">
      <header className="account-header"><Link className="wordmark" href="/">DRIFT<span> / ACCOUNT</span></Link><button type="button" onClick={() => void signOut()} className="text-button">Sign out</button></header>
      <div className="account-heading"><p className="eyebrow">YOUR DRIFT ACCESS</p><h1>Account.</h1><p className="muted">Manage the Macs and subscription connected to Drift.</p></div>
      {message && <p className="notice" role="status">{message}</p>}
      {summary && <>
        <section className="account-panel status-panel"><div><p className="eyebrow">CURRENT PLAN</p><h2>{pro ? "Drift Pro" : summary.trial?.status === "active" ? "Free trial" : "No active plan"}</h2><p className="muted">{pro ? `${summary.subscription?.plan_tier} · ${summary.subscription?.currency}` : summary.trial?.status === "active" ? `Trial ends ${date(summary.trial.trial_ends_at)}` : "Choose a plan to keep Drift working across your Macs."}</p></div><span className={`status-pill ${pro ? "is-pro" : ""}`}>{pro ? "PRO ACTIVE" : summary.trial?.status?.toUpperCase() || "INACTIVE"}</span></section>
        <section className="account-panel"><div className="section-heading"><div><p className="eyebrow">CONNECTED DEVICES</p><h2>Your Macs <span className="muted">{summary.devices?.length ?? 0}/3</span></h2></div><a className="button button-secondary" href="drift://auth/callback">Open Drift</a></div>
          <div className="device-list">{summary.devices?.length ? summary.devices.map((device) => <article className="device-row" key={device.id}><div><strong>{device.device_name || "Mac"}</strong><p className="muted">{device.app_version ? `Drift ${device.app_version} · ` : ""}Last seen {date(device.last_seen_at)}</p></div><button className="text-button danger" disabled={busy === device.id} onClick={() => void deactivate(device.id)}>{busy === device.id ? "Removing…" : "Deactivate"}</button></article>) : <p className="muted">No Macs connected yet. Sign in from Drift Settings to add one.</p>}</div>
        </section>
        <div className="account-columns"><section className="account-panel"><p className="eyebrow">PROMO OR TEAM KEY</p><h2>Redeem a key.</h2><form className="inline-form" onSubmit={redeem}><input aria-label="License key" value={key} onChange={(event) => setKey(event.target.value)} placeholder="DRIFT-XXXX-XXXX-XXXX" required/><button className="button button-primary" disabled={busy === "redeem"}>{busy === "redeem" ? "Checking…" : "Redeem"}</button></form></section>
          <section className="account-panel"><p className="eyebrow">BILLING</p><h2>{pro ? "Subscription" : "Find your plan."}</h2>{pro ? <><p className="muted">{summary.subscription?.plan_tier} · renews {date(summary.subscription?.current_period_end)}</p><button className="text-button danger" onClick={() => void cancelPlan()} disabled={busy === "cancel"}>{busy === "cancel" ? "Updating…" : "Cancel renewal"}</button></> : <Link className="button button-primary" href="/#pricing">View plans</Link>}</section></div>
      </>}
      <footer className="account-footer">Drift keeps your Mac activity private. Account data is used for access and billing only.</footer>
    </main>
  );
}
