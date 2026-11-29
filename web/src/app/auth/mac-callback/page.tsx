"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function MacCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Preparing your secure sign-in…");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function connect() {
      const params = new URLSearchParams(window.location.search);
      const machineID = params.get("machine_id");
      const deviceName = params.get("device_name") || "Mac";
      if (!machineID) {
        setMessage("This sign-in link is missing the Mac identifier. Start again from Drift’s Settings.");
        return;
      }
      try {
        const response = await fetch("/api/v1/auth/device/code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ machine_id: machineID, device_name: deviceName }),
        });
        if (response.status === 401) {
          const next = `${window.location.pathname}${window.location.search}`;
          router.push(`/login?next=${encodeURIComponent(next)}`);
          return;
        }
        const payload = await response.json();
        if (!response.ok || !payload.code) throw new Error(payload.error || "Could not connect this Mac.");
        if (!cancelled) {
          setMessage("Your Mac is ready. Handing the one-time code to Drift…");
          window.location.assign(`drift://auth/callback?code=${encodeURIComponent(payload.code)}`);
        }
      } catch (error) {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Could not connect this Mac.");
      }
    }
    void connect();
    return () => { cancelled = true; };
  }, [retry, router]);

  return <main className="account-shell"><Link className="wordmark" href="/">DRIFT<span> / MAC SIGN-IN</span></Link><section className="auth-card"><p className="eyebrow">ONE-TIME SECURE LINK</p><h1>Back to your Mac.</h1><p className="muted" role="status">{message}</p><button className="button button-primary" onClick={() => setRetry((value) => value + 1)}>Try again</button><p className="auth-switch">Need an account? <Link href="/login">Sign in first</Link></p></section></main>;
}
