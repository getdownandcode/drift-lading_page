"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { NavAuthControls } from "@/components/auth-nav-controls";
import CraftChapter from "@/components/landing/craft-chapter";
import { type ReleaseInfo } from "@/components/landing/device-scene";
import Hero from "@/components/landing/hero";
import Pricing from "@/components/landing/pricing";
import SleepTrap from "@/components/landing/sleep-trap";
import TerminalChapter from "@/components/landing/terminal-chapter";
import WatchEngine from "@/components/landing/watch-engine";
import { trackEvent } from "@/lib/analytics";

gsap.registerPlugin(ScrollTrigger);

export default function LandingPage() {
  const [release, setRelease] = useState<ReleaseInfo>({});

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

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = reduceMotion ? null : new Lenis({ smoothWheel: true, lerp: 0.09 });
    const tick = (time: number) => lenis?.raf(time * 1000);
    if (lenis) {
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);
    }
    gsap.ticker.lagSmoothing(0);

    const reveals = gsap.utils.toArray<HTMLElement>("[data-reveal]");
    const animations = reveals.map((element) =>
      gsap.fromTo(
        element,
        { y: reduceMotion ? 0 : 28, opacity: reduceMotion ? 1 : 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.75,
          ease: "power2.out",
          scrollTrigger: { trigger: element, start: "top 86%", once: true },
        },
      ),
    );

    const chapterTriggers = gsap.utils.toArray<HTMLElement>(".chapter[id]").map((element) =>
      ScrollTrigger.create({
        trigger: element,
        start: "top 58%",
        once: true,
        onEnter: () => {
          trackEvent("scroll_chapter_view", { chapter: element.id });
          if (element.id === "pricing") {
            trackEvent("pricing_viewed", { chapter: "pricing" });
          }
        },
      }),
    );

    return () => {
      chapterTriggers.forEach((trigger) => trigger.kill());
      animations.forEach((animation) => animation.scrollTrigger?.kill());
      animations.forEach((animation) => animation.kill());
      if (lenis) gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, []);

  const releaseHref = release.dmg_url || "https://github.com/getdownandcode/Nodo/releases/latest";

  return (
    <main className="landing-shell">
      <header className="site-nav">
        <a className="wordmark" href="#top" aria-label="Drift home">
          <span className="wordmark-mark">d</span> drift
        </a>
        <nav aria-label="Main navigation">
          <a href="#engine">Watch engine</a>
          <a href="#cli">CLI &amp; hooks</a>
          <a href="#craft">The craft</a>
          <a href="#pricing">Pricing</a>
        </nav>
        <NavAuthControls />
      </header>

      <Hero release={release} />
      <SleepTrap />
      <WatchEngine />
      <TerminalChapter />
      <CraftChapter />
      <Pricing release={release} />

      <footer className="site-footer">
        <a className="wordmark" href="#top">
          <span className="wordmark-mark">d</span> drift
        </a>
        <p>Stay in the flow. Let your Mac sleep when the work is done.</p>
        <div>
          <a href="#engine">Watch engine</a>
          <a href="#pricing">Pricing</a>
          <Link href="/account">Account</Link>
          <a
            href={releaseHref}
            onClick={() => trackEvent("download_trial_dmg", { source: "footer" })}
          >
            GitHub Releases
          </a>
          <a href="mailto:hello@getdownandcode.com">Contact</a>
        </div>
        <small>© 2026 Drift for macOS · Zero Mac telemetry</small>
      </footer>
    </main>
  );
}
