"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { SignUp } from "@clerk/nextjs";

function sanitizeRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/account";
  return raw;
}

function SignUpWidget() {
  const params = useSearchParams();
  const redirectTarget = sanitizeRedirect(params.get("redirect_url") ?? params.get("next"));
  const signInHref =
    redirectTarget !== "/account"
      ? `/login?redirect_url=${encodeURIComponent(redirectTarget)}`
      : "/login";

  return (
    <SignUp
      path="/sign-up"
      routing="path"
      signInUrl={signInHref}
      fallbackRedirectUrl={redirectTarget}
    />
  );
}

export default function SignUpCatchAllPage() {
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
          <p className="eyebrow">14-DAY FREE TRIAL</p>
          <h1>Create your account.</h1>
          <p className="muted">
            Start your 14-day trial and link up to 3 Macs seamlessly — no credit card required.
          </p>
        </div>

        <Suspense fallback={<div className="auth-card"><p className="muted">Loading sign-up…</p></div>}>
          <SignUpWidget />
        </Suspense>
      </div>

      <p className="legal-note">
        Your Mac’s process names and activity never leave your machine. This account only syncs your Drift access.
      </p>
    </main>
  );
}
