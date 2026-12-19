"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import "./landing.css";
import { NavAuthControls } from "@/components/auth-nav-controls";
import AmbientBackdrop from "@/components/landing/ambient-backdrop";
import CraftChapter from "@/components/landing/craft-chapter";
import type { ReleaseInfo } from "@/components/landing/types";
import Hero from "@/components/landing/hero";
import Preloader from "@/components/landing/preloader";
import Pricing from "@/components/landing/pricing";
import SleepTrap from "@/components/landing/sleep-trap";
import TerminalChapter from "@/components/landing/terminal-chapter";
import WatchEngine from "@/components/landing/watch-engine";
import { trackEvent } from "@/lib/analytics";

gsap.registerPlugin(ScrollTrigger);

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const FOOTER_WORDMARK = [
  "••••    ••••    •••••   •••••   •••••",
  "•   •   •   •     •     •         •",
  "•   •   •   •     •     •         •",
  "•   •   ••••      •     ••••      •",
  "•   •   • •       •     •         •",
  "•   •   •  •      •     •         •",
  "••••    •   •   •••••   •         •",
].join("\n");

export function DriftMark({ size = 24 }: { size?: number }) {
  const uid = useId().replace(/:/g, "");
  const tileClip = `${uid}-tc`;
  const spineClip = `${uid}-sc`;
  const botClip = `${uid}-bc`;
  const bgId = `${uid}-bg`;
  const auraId = `${uid}-au`;
  const rimId = `${uid}-rm`;
  const spineId = `${uid}-sp`;
  const botId = `${uid}-bt`;
  const topId = `${uid}-tp`;
  const topShId = `${uid}-ts`;
  const botShId = `${uid}-bs`;
  const foldShId = `${uid}-fs`;
  const specId = `${uid}-sr`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <clipPath id={tileClip}>
          <rect x="1" y="1" width="254" height="254" rx="60" />
        </clipPath>
        <clipPath id={spineClip}>
          <path d="M63.5 173 C65.5 142 70.5 106 75.5 80 C77.5 68 85 62 94 62 C104 62 109.5 68 108 79 C104 106 99 140 96 172 C94 184 86 192 76 194 C66 195 62 185 63.5 173 Z" />
        </clipPath>
        <clipPath id={botClip}>
          <path d="M78 202 C64 202 59 192 61 180 C63 170 70 165 81 165 H130 C154 165 168 150 168 126 C168 114 165 104 160 95 L196 86 C203 98 206 112 206 128 C206 172 178 202 130 202 H78 Z" />
        </clipPath>
        <linearGradient id={bgId} x1="20" y1="8" x2="236" y2="248" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#FAFCFF" />
          <stop offset="100%" stopColor="#ECF2FA" />
        </linearGradient>
        <radialGradient
          id={auraId}
          cx="0"
          cy="0"
          r="1"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(134 202) scale(78 22)"
        >
          <stop offset="0%" stopColor="#0070FF" stopOpacity="0.22" />
          <stop offset="60%" stopColor="#00A2FF" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rimId} x1="18" y1="14" x2="238" y2="242" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0B1324" stopOpacity="0.08" />
          <stop offset="50%" stopColor="#007BFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#0B1324" stopOpacity="0.10" />
        </linearGradient>
        <linearGradient id={spineId} x1="62" y1="54" x2="104" y2="200" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E2E4D" />
          <stop offset="48%" stopColor="#0B111F" />
          <stop offset="100%" stopColor="#05080F" />
        </linearGradient>
        <linearGradient id={botId} x1="202" y1="104" x2="64" y2="198" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#003AD1" />
          <stop offset="45%" stopColor="#0078FF" />
          <stop offset="100%" stopColor="#54E8FF" />
        </linearGradient>
        <linearGradient id={topId} x1="74" y1="52" x2="198" y2="146" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60F5FF" />
          <stop offset="42%" stopColor="#12A2FF" />
          <stop offset="100%" stopColor="#004DFF" />
        </linearGradient>
        <linearGradient id={topShId} x1="88" y1="88" x2="88" y2="122" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#02050D" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#02050D" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={botShId} x1="82" y1="166" x2="82" y2="134" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#02050D" stopOpacity="0.56" />
          <stop offset="100%" stopColor="#02050D" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={foldShId} x1="184" y1="122" x2="174" y2="168" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#001A63" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#001A63" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={specId} x1="75" y1="52" x2="204" y2="138" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${tileClip})`}>
        <rect x="1" y="1" width="254" height="254" rx="60" fill={`url(#${bgId})`} />
        <ellipse cx="134" cy="202" rx="78" ry="22" fill={`url(#${auraId})`} />
        <path
          d="M63.5 173 C65.5 142 70.5 106 75.5 80 C77.5 68 85 62 94 62 C104 62 109.5 68 108 79 C104 106 99 140 96 172 C94 184 86 192 76 194 C66 195 62 185 63.5 173 Z"
          fill={`url(#${spineId})`}
        />
        <g clipPath={`url(#${spineClip})`}>
          <rect x="58" y="84" width="54" height="38" fill={`url(#${topShId})`} />
          <rect x="56" y="134" width="50" height="34" fill={`url(#${botShId})`} />
        </g>
        <path
          d="M78 202 C64 202 59 192 61 180 C63 170 70 165 81 165 H130 C154 165 168 150 168 126 C168 114 165 104 160 95 L196 86 C203 98 206 112 206 128 C206 172 178 202 130 202 H78 Z"
          fill={`url(#${botId})`}
        />
        <g clipPath={`url(#${botClip})`}>
          <path d="M164 126 C178 121 193 128 208 144 L190 186 L154 156 Z" fill={`url(#${foldShId})`} />
        </g>
        <path
          d="M74 71 C77 58 87 52 102 52 H134 C178 52 206 82 206 126 C206 132 205.5 138 204 143 C192 129 180 122 168 126 C168 103 154 88 130 88 H91 C79 88 72 82 74 71 Z"
          fill={`url(#${topId})`}
        />
        <path
          d="M75.5 71 C78 59 87.5 53.5 102 53.5 H134 C177 53.5 204.5 82.5 204.5 126 C204.5 131 204 136 203 141"
          stroke={`url(#${specId})`}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <rect x="2" y="2" width="252" height="252" rx="59" stroke={`url(#${rimId})`} strokeWidth="4" />
      </g>
    </svg>
  );
}

export default function LandingPage() {
  const [release, setRelease] = useState<ReleaseInfo>({});
  const [heroRevealed, setHeroRevealed] = useState(false);
  const shellRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/v1/releases/latest", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<ReleaseInfo>) : null))
      .then((value) => {
        if (active && value) setRelease(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    trackEvent("page_view", { path: "/" });
    [
      "/figma/gradient-primary.webp",
      "/figma/gradient-secondary.webp",
      "/figma/celestial-laptop-shell.webp",
      "/figma/sections/grad-1.webp",
      "/figma/sections/grad-2.webp",
      "/figma/sections/grad-3.webp",
      "/figma/sections/grad-5.webp",
      "/figma/sections/grad-6.webp",
    ].forEach((src) => {
      const img = new window.Image();
      img.src = src;
      void img.decode?.().catch(() => undefined);
    });
  }, []);

  useIsomorphicLayoutEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = reduceMotion
      ? null
      : new Lenis({
          smoothWheel: true,
          lerp: 0.18,
          wheelMultiplier: 1,
          anchors: true,
          syncTouch: false,
        });

    const tick = (time: number) => lenis?.raf(time * 1000);
    if (lenis) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick, false, true);
      gsap.ticker.lagSmoothing(0);
    }

    ScrollTrigger.config({ ignoreMobileResize: true });

    const ctx = gsap.context(() => {
      if (progressRef.current) {
        ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (self) => {
            if (progressRef.current) {
              progressRef.current.style.transform = `scaleX(${self.progress})`;
            }
          },
        });
      }

      gsap.utils.toArray<HTMLElement>(".chapter[id]").forEach((element) => {
        ScrollTrigger.create({
          trigger: element,
          start: "top 58%",
          once: true,
          onEnter: () => {
            queueMicrotask(() => {
              trackEvent("scroll_chapter_view", { chapter: element.id });
              if (element.id === "pricing") {
                trackEvent("pricing_viewed", { chapter: "pricing" });
              }
            });
          },
        });
      });
    }, shellRef);

    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (cancelled) return;
      lenis?.resize();
      ScrollTrigger.refresh();
    });

    const handleLayoutChange = () => {
      lenis?.resize();
      ScrollTrigger.refresh();
    };
    window.addEventListener("drift:layout-change", handleLayoutChange);

    return () => {
      cancelled = true;
      window.removeEventListener("drift:layout-change", handleLayoutChange);
      ctx.revert();
      if (lenis) gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, []);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const headings = shell.querySelectorAll<HTMLElement>(".chapter .section-head, .faq-section > h3");
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset.scrollReveal = "visible";
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.15 });

    for (const heading of headings) {
      heading.dataset.scrollReveal = "pending";
      observer.observe(heading);
    }

    return () => {
      observer.disconnect();
      for (const heading of headings) delete heading.dataset.scrollReveal;
    };
  }, []);

  const releaseHref = release.dmg_url || "https://github.com/getdownandcode/Nodo/releases/latest";

  return (
    <main ref={shellRef} className="landing-shell carbon-landing">
      <AmbientBackdrop />
      <Preloader onRevealing={() => setHeroRevealed(true)} />

      <div className="scroll-progress" aria-hidden="true">
        <span ref={progressRef} />
      </div>

      <header className="site-header">
        <div className="wrap header-inner">
          <a className="wordmark" href="#top" aria-label="Drift home">
            <DriftMark />
            <span>Drift</span>
          </a>
          <div className="header-actions">
            <a
              className="button button-secondary header-download"
              href={releaseHref}
              onClick={() => trackEvent("download_trial_dmg", { source: "header" })}
            >
              <Download size={14} strokeWidth={1.6} aria-hidden="true" />
              Download Drift
            </a>
            <NavAuthControls />
          </div>
        </div>
      </header>

      <Hero release={release} revealed={heroRevealed} />
      <SleepTrap />
      <WatchEngine />
      <TerminalChapter />
      <CraftChapter />
      <Pricing />

      <footer className="site-footer">
        <div className="wrap footer-inner">
          <a className="footer-home" href="#top" aria-label="Drift, back to top">
            <pre className="footer-wordmark" aria-hidden="true">{FOOTER_WORDMARK}</pre>
          </a>
          <nav className="footer-links" aria-label="Footer">
            <Link href="/account">Account</Link>
            <a
              href={releaseHref}
              onClick={() => trackEvent("download_trial_dmg", { source: "footer" })}
            >
              Releases
            </a>
            <a href="mailto:hello@getdownandcode.com">Contact</a>
          </nav>
          <small>© 2026 Drift for macOS</small>
        </div>
      </footer>
    </main>
  );
}
