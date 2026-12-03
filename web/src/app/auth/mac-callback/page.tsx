"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useClerk } from "@clerk/nextjs";
import { Check, Copy } from "lucide-react";

function MacCallbackContent() {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [message, setMessage] = useState("Preparing your secure Mac sign-in…");
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [deepLink, setDeepLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!isLoaded) return;
    const next = `${window.location.pathname}${window.location.search}`;
    if (!isSignedIn) {
      router.push(`/login?redirect_url=${encodeURIComponent(next)}`);
      return;
    }

    let cancelled = false;
    async function connect() {
      setError("");
      const params = new URLSearchParams(window.location.search);
      const machineID = params.get("machine_id")?.trim();
      const deviceName = params.get("device_name")?.trim() || "Mac";
      if (!machineID) {
        setError("This sign-in link is missing the Mac identifier. Start again from Drift Settings → License.");
        setMessage("");
        return;
      }
      try {
        const response = await fetch("/api/v1/auth/device/code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ machine_id: machineID, device_name: deviceName }),
        });
        if (response.status === 401) {
          router.push(`/login?redirect_url=${encodeURIComponent(next)}`);
          return;
        }
        const payload = (await response.json()) as { code?: string; error?: string };
        if (!response.ok || !payload.code) {
          throw new Error(payload.error || "Could not connect this Mac.");
        }
        const target = `drift://auth/callback?code=${encodeURIComponent(payload.code)}`;
        if (!cancelled) {
          setCode(payload.code);
          setDeepLink(target);
          setMessage(`Ready to link "${deviceName}". Opening Drift…`);
          window.location.assign(target);
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not connect this Mac.");
          setMessage("");
        }
      }
    }
    void connect();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, retry, router]);

  async function copyCode() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <main className="account-shell">
      <header className="account-header">
        <Link className="wordmark" href="/">
          <span className="wordmark-mark">d</span> drift <span>/ MAC SIGN-IN</span>
        </Link>
        <Link className="text-button" href="/account">
          Account
        </Link>
      </header>

      <section className="auth-card">
        <p className="eyebrow">ONE-TIME SECURE LINK</p>
        <h1>Back to your Mac.</h1>
        {message && (
          <p className="muted" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="form-message" role="alert">
            {error}
          </p>
        )}

        <div className="mac-callback-actions">
          {deepLink ? (
            <a className="button button-primary" href={deepLink}>
              Open Drift App
            </a>
          ) : null}
          <button className="button button-secondary" type="button" onClick={() => setRetry((value) => value + 1)}>
            Generate new link
          </button>
        </div>

        {code && (
          <div className="code-fallback">
            <span>One-time code (valid 5 min)</span>
            <div>
              <code>{code}</code>
              <button type="button" className="text-button" onClick={() => void copyCode()} aria-label="Copy code">
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <p className="auth-switch">
          Using a different account?{" "}
          <button
            type="button"
            onClick={() =>
              void signOut({
                redirectUrl: `/login?redirect_url=${encodeURIComponent(
                  typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/account",
                )}`,
              })
            }
          >
            Switch account
          </button>
        </p>
      </section>
    </main>
  );
}

export default function MacCallbackPage() {
  return (
    <Suspense fallback={<main className="account-shell"><p className="muted">Loading Mac sign-in…</p></main>}>
      <MacCallbackContent />
    </Suspense>
  );
}
