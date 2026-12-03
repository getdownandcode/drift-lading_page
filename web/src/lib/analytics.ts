"use client";

export type DriftAnalyticsEvent =
  | "page_view"
  | "scroll_chapter_view"
  | "download_trial_dmg"
  | "sign_up"
  | "apply_discount"
  | "begin_checkout"
  | "purchase"
  | "pricing_viewed";

type AnalyticsMetadata = Record<string, string | number | boolean>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const SESSION_STORAGE_KEY = "drift_analytics_session";

function getSessionKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing) return existing;
    const next = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, next);
    return next;
  } catch {
    return "";
  }
}

export function trackEvent(eventName: DriftAnalyticsEvent, metadata?: AnalyticsMetadata): void {
  if (typeof window === "undefined") return;

  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, metadata ?? {});
  } else if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push(["event", eventName, metadata ?? {}]);
  }

  const sessionKey = getSessionKey();
  void fetch("/api/v1/events/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event_name: eventName,
      session_key: sessionKey,
      metadata: metadata ?? {},
    }),
    keepalive: true,
  }).catch(() => undefined);
}
