"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatBytes, formatDateTime } from "../_components/admin-format";

type CachedRelease = {
  tag_name: string;
  version: string;
  name: string;
  body: string;
  dmg_url: string;
  dmg_size_bytes: number;
  download_count: number;
  published_at: string;
  fetched_at: string;
};

export default function ReleasesPage() {
  const router = useRouter();
  const [release, setRelease] = useState<CachedRelease | null>(null);
  const [message, setMessage] = useState("Loading release cache…");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/v1/admin/releases", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          router.push("/login");
          return null;
        }
        const payload = (await response.json()) as { release?: CachedRelease | null; error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load cached release.");
        return payload;
      })
      .then((payload) => {
        if (!cancelled && payload) {
          setRelease(payload.release ?? null);
          setMessage("");
          setIsError(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIsError(true);
          setMessage(err instanceof Error ? err.message : "Could not load cached release.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function refresh() {
    setBusy(true);
    setIsError(false);
    setMessage("");
    try {
      const response = await fetch("/api/v1/admin/releases/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const payload = (await response.json()) as { release?: CachedRelease; error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not refresh GitHub releases.");
      setRelease(payload.release ?? null);
      setMessage("Release cache refreshed from GitHub.");
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : "Could not refresh GitHub releases.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-page">
      <header className="admin-page-heading">
        <div>
          <p className="eyebrow">DRIFT / OPERATIONS</p>
          <h1>GitHub releases</h1>
          <p>Cached metadata from github.com/getdownandcode/Nodo used by the hero CTA and Sparkle checks.</p>
        </div>
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => void refresh()}>
          {busy ? "Refreshing…" : "Refresh from GitHub"}
        </button>
      </header>

      {message && (
        <p className={`notice ${isError ? "is-error" : ""}`} role="status">
          {message}
        </p>
      )}

      {release ? (
        <div className="account-panel">
          <div className="status-panel">
            <div>
              <p className="eyebrow">LATEST CACHED RELEASE</p>
              <h2>
                {release.name || release.tag_name} <span className="muted">({release.version})</span>
              </h2>
              <p className="muted">
                Published {formatDateTime(release.published_at)} · Cached {formatDateTime(release.fetched_at)}
              </p>
            </div>
            <span className="status-pill is-pro">{release.tag_name}</span>
          </div>

          <div className="metric-grid">
            <article className="metric-card"><p>DMG size</p><strong>{formatBytes(release.dmg_size_bytes)}</strong></article>
            <article className="metric-card"><p>Downloads</p><strong>{release.download_count.toLocaleString()}</strong></article>
            <article className="metric-card"><p>Version</p><strong>{release.version}</strong></article>
            <article className="metric-card">
              <p>DMG asset</p>
              <a className="text-button" href={release.dmg_url} target="_blank" rel="noreferrer">
                Download link ↗
              </a>
            </article>
          </div>

          {release.body && (
            <div className="release-notes">
              <p className="eyebrow">RELEASE NOTES</p>
              <pre>{release.body}</pre>
            </div>
          )}
        </div>
      ) : (
        !message && (
          <div className="account-panel">
            <p className="muted">No release cached yet. Click “Refresh from GitHub” once a release is published.</p>
          </div>
        )
      )}
    </section>
  );
}
