"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

export default function LoginPage() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const endpoint = mode === "sign-in" ? "/api/auth/sign-in/email" : "/api/auth/sign-up/email";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "sign-in" ? { email: values.email, password: values.password } : { name: values.name, email: values.email, password: values.password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Could not authenticate. Check your details and try again.");
      if (mode === "sign-up") {
        const browserWindow = window as Window & { gtag?: (...args: unknown[]) => void };
        browserWindow.gtag?.("event", "sign_up", { method: "email" });
      }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.assign(next?.startsWith("/") ? next : "/account");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signInWithGoogle() {
    setBusy(true);
    setMessage("");
    try {
      const requestedNext = new URLSearchParams(window.location.search).get("next");
      const callbackURL = requestedNext?.startsWith("/") ? requestedNext : "/account";
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google", callbackURL, errorCallbackURL: "/login?error=google" }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.url !== "string") throw new Error(result.message ?? "Google sign-in is unavailable. Try email and password instead.");
      window.location.assign(result.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start Google sign-in.");
      setBusy(false);
    }
  }

  return (
    <main className="account-shell">
      <Link className="wordmark" href="/">DRIFT<span> / ACCOUNT</span></Link>
      <section className="auth-card">
        <p className="eyebrow">YOUR MAC, IN SYNC</p>
        <h1>{mode === "sign-in" ? "Welcome back." : "Create your account."}</h1>
        <p className="muted">Sign in to manage your trial, Pro plan, and connected Macs.</p>
        <>
          <button className="google-button" type="button" onClick={() => void signInWithGoogle()} disabled={busy || !googleEnabled} aria-describedby={!googleEnabled ? "google-setup-note" : undefined}>
            <span className="google-mark" aria-hidden="true">G</span> {googleEnabled ? "Continue with Google" : "Google sign-in"}
          </button>
          {!googleEnabled && <p className="google-setup-note" id="google-setup-note">Google OAuth credentials are needed to enable this option.</p>}
          <div className="social-divider"><span>or use email</span></div>
        </>
        <form className="stack-form" onSubmit={submit}>
          {mode === "sign-up" && <label>Name<input name="name" autoComplete="name" required minLength={2} /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password<input name="password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} minLength={8} required /></label>
          {message && <p className="form-message" role="alert">{message}</p>}
          <button className="button button-primary" disabled={busy}>{busy ? "Working…" : mode === "sign-in" ? "Sign in" : "Create account"}</button>
        </form>
        <p className="auth-switch">{mode === "sign-in" ? "New to Drift?" : "Already have an account?"} <button type="button" onClick={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setMessage(""); }}>{mode === "sign-in" ? "Create one" : "Sign in"}</button></p>
      </section>
      <p className="legal-note">Your Mac activity stays on your Mac. This account only syncs your Drift access.</p>
    </main>
  );
}
