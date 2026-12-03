"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Download } from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { type ReleaseInfo } from "./device-scene";
import { KuroAvatar } from "./kuro-avatar";
import { HERO_MOOD_ORDER, KURO_MOODS, type KuroMoodKey } from "./kuro-moods";

const DeviceScene = dynamic(() => import("@/components/landing/device-scene"), {
  ssr: false,
  loading: () => <div className="scene-loading" aria-hidden="true" />,
});

function formatMegabytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  return ` · ${(bytes / (1024 * 1024)).toFixed(1)} MB DMG`;
}

export default function Hero({ release }: { release: ReleaseInfo }) {
  const [mood, setMood] = useState<KuroMoodKey>("focused");
  const pointer = useRef({ x: 0, y: 0, active: false });

  const cfg = KURO_MOODS[mood];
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
    pointer.current = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), active: true };
  }

  function handlePointerLeave() {
    pointer.current = { x: 0, y: 0, active: false };
  }

  return (
    <section className="chapter hero" id="top">
      <div className="hero-copy" data-reveal>
        <p className="eyebrow">
          <span className="live-dot" style={{ background: cfg.rim, boxShadow: `0 0 12px ${cfg.rim}` }} />
          A little more life in your notch
        </p>
        <h1>
          Your Mac can
          <br />
          <em>stay in the flow.</em>
        </h1>
        <p className="hero-lede">
          Drift keeps your Mac awake while builds, renders, downloads, and AI agents run — then lets it rest when the job is done.
        </p>
        <div className="hero-actions">
          <a className="button button-mint" href="#pricing">
            Start 14-Day Trial <ArrowUpRight size={17} />
          </a>
          <a
            className="button button-quiet"
            href={downloadURL}
            onClick={() => trackEvent("download_trial_dmg", { source: "hero", version: versionLabel ?? "latest" })}
          >
            <Download size={16} />
            {versionLabel ? `Download ${versionLabel}` : "Download for macOS"}
          </a>
        </div>
        <p className="hero-note">
          macOS 14+ · Apple silicon &amp; Intel{formatMegabytes(release.dmg_size_bytes)} · No account needed to try
        </p>
      </div>

      <div className="hero-visual" data-reveal>
        <div className="scene-kicker">
          <span>01 / HARDWARE IN MOTION · MOVE POINTER TO TILT</span>
          <span>DRIFT · KURO</span>
        </div>

        <div
          className="device-stage"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <DeviceScene mood={mood} pointer={pointer} />
          <div className="screen-glow" style={{ background: cfg.glow }} />
        </div>

        <div className="scene-hud" aria-live="polite">
          <KuroAvatar mood={mood} size={26} />
          <div className="scene-hud-copy">
            <span>{cfg.label.toUpperCase()}</span>
            <strong>{cfg.captionTitle}</strong>
          </div>
          <code className="scene-hud-detail">{cfg.captionDetail}</code>
        </div>

        <div className="mood-switch" role="group" aria-label="Kuro mood switcher">
          {HERO_MOOD_ORDER.map((itemKey) => {
            const item = KURO_MOODS[itemKey];
            const selected = mood === itemKey;
            return (
              <button
                key={itemKey}
                type="button"
                className={selected ? "selected" : ""}
                style={selected ? { borderColor: `${item.rim}88`, color: item.rim, background: `${item.rim}16` } : undefined}
                onClick={() => setMood(itemKey)}
                aria-pressed={selected}
              >
                <i className="mood-dot" style={{ background: item.rim }} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <a href="#sleep-trap" className="scroll-cue">
        <ArrowDown size={14} /> Scroll to see how it works
      </a>
      <span className="hero-index">01 — 06</span>
    </section>
  );
}
