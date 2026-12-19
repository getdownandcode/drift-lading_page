"use client";

import dynamic from "next/dynamic";
import { ArrowDown, ArrowUpRight, Download } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import type { ReleaseInfo } from "./types";

const DeviceScene = dynamic(() => import("@/components/landing/device-scene"), {
  ssr: false,
  loading: () => <div className="scene-loading" aria-hidden="true" />,
});

export default function Hero({
  release,
  revealed = true,
}: {
  release: ReleaseInfo;
  revealed?: boolean;
}) {
  const downloadURL = release.dmg_url || "https://github.com/getdownandcode/Nodo/releases/latest";
  const versionLabel = release.version
    ? release.version.startsWith("v")
      ? release.version
      : `v${release.version}`
    : release.tag_name;

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    const clampedX = Math.max(-1, Math.min(1, x));
    const clampedY = Math.max(-1, Math.min(1, y));
    event.currentTarget.style.setProperty("--tilt-x", `${(clampedX * 2).toFixed(2)}deg`);
    event.currentTarget.style.setProperty("--tilt-y", `${(-clampedY * 1.4).toFixed(2)}deg`);
  }

  function handlePointerLeave(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.style.setProperty("--tilt-x", "0deg");
    event.currentTarget.style.setProperty("--tilt-y", "0deg");
  }

  return (
    <section className={`chapter hero hero-carbon${revealed ? " is-revealed" : ""}`} id="top">
      <div className="wrap hero-center-stage">
        <div className="hero-copy">
          <h1 className="hero-ease-item" style={{ ["--hero-delay" as string]: "80ms" }}>
            Keep your Mac awake on the job.
          </h1>

          <p className="hero-lede hero-ease-item" style={{ ["--hero-delay" as string]: "160ms" }}>
            Drift watches builds, downloads, and coding agents from your menu bar notch, then sleeps when they finish.
          </p>

          <div className="hero-actions hero-ease-item" style={{ ["--hero-delay" as string]: "230ms" }}>
            <a
              className="button button-primary"
              href={downloadURL}
              onClick={() => trackEvent("download_trial_dmg", { source: "hero", version: versionLabel ?? "latest" })}
            >
              <Download size={16} strokeWidth={1.6} aria-hidden="true" />
              {versionLabel ? `Download ${versionLabel}` : "Download for macOS"}
            </a>
            <a className="button button-secondary" href="#pricing">
              Pricing <ArrowUpRight size={16} strokeWidth={1.6} aria-hidden="true" />
            </a>
          </div>

          <a className="hero-scroll-cue hero-ease-item" href="#laptop-showcase" style={{ ["--hero-delay" as string]: "300ms" }}>
            <span>Scroll to inspect live notch</span>
            <ArrowDown size={14} strokeWidth={1.6} aria-hidden="true" />
          </a>
        </div>

        <div className="hero-laptop-stage" id="laptop-showcase" data-active-mood="focused">
          <div
            className="device-stage"
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
          >
            <DeviceScene mood="focused" />
          </div>
        </div>
      </div>
    </section>
  );
}
