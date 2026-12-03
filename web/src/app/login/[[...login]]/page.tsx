"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SignIn } from "@clerk/nextjs";

function sanitizeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/account";
  return raw;
}

function LoginWidget() {
  const params = useSearchParams();
  const redirectTarget = sanitizeRedirect(params.get("redirect_url") ?? params.get("next"));
  const signUpHref =
    redirectTarget !== "/account"
      ? `/sign-up?redirect_url=${encodeURIComponent(redirectTarget)}`
      : "/sign-up";

  return (
    <SignIn
      path="/login"
      routing="path"
      signUpUrl={signUpHref}
      fallbackRedirectUrl={redirectTarget}
    />
  );
}

export default function LoginCatchAllPage() {
  return (
    <main className="account-shell">
      <header className="account-header">
        <Link className="wordmark" href="/">
          <span className="wordmark-mark">d</span> drift <span>/ ACCOUNT</span>
        </Link>
        <Link className="text-button" href="/">
          Back to home
        </Link>
      </header>

      <div className="clerk-auth-wrap">
        <div className="clerk-auth-head">
          <p className="eyebrow">YOUR MAC, IN SYNC</p>
          <h1>Sign in to Drift.</h1>
          <p className="muted">
            Continue with Google, Slack, Notion, email, phone SMS, or username to manage your trial and Macs.
          </p>
        </div>

        <Suspense fallback={<div className="auth-card"><p className="muted">Loading sign-in…</p></div>}>
          <LoginWidget />
        </Suspense>
      </div>

      <p className="legal-note">
        Your Mac’s process names and activity never leave your machine. This account only syncs your Drift access.
      </p>
    </main>
  );
}
