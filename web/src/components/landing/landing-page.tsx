"use client";

import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import Hero from "@/components/landing/hero";
import SleepTrap from "@/components/landing/sleep-trap";
import WatchEngine from "@/components/landing/watch-engine";
import TerminalChapter from "@/components/landing/terminal-chapter";
import CraftChapter from "@/components/landing/craft-chapter";
import Pricing from "@/components/landing/pricing";

gsap.registerPlugin(ScrollTrigger);

function trackEvent(name: string, details?: Record<string, string>) {
  const browserWindow = window as Window & { gtag?: (...args: unknown[]) => void };
  browserWindow.gtag?.("event", name, details);
}

export default function LandingPage() {
  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lenis = reduceMotion ? null : new Lenis({ smoothWheel: true, lerp: 0.09 });
    const tick = (time: number) => lenis?.raf(time * 1000);
    if (lenis) gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    const reveals = gsap.utils.toArray<HTMLElement>("[data-reveal]");
    const animations = reveals.map((element) => gsap.fromTo(element,
      { y: reduceMotion ? 0 : 32, opacity: reduceMotion ? 1 : 0 },
      { y: 0, opacity: 1, duration: 0.8, ease: "power2.out", scrollTrigger: { trigger: element, start: "top 84%", once: true } },
    ));
    const chapterTriggers = gsap.utils.toArray<HTMLElement>(".chapter[id]").map((element) => ScrollTrigger.create({
      trigger: element,
      start: "top 55%",
      once: true,
      onEnter: () => trackEvent(element.id === "pricing" ? "pricing_viewed" : "scroll_chapter_view", { chapter: element.id }),
    }));
    const downloadHandler = () => trackEvent("download_trial_dmg");
    const downloadLinks = document.querySelectorAll<HTMLAnchorElement>('a[href*="github.com/getdownandcode/Nodo/releases"]');
    downloadLinks.forEach((link) => link.addEventListener("click", downloadHandler));
    return () => {
      chapterTriggers.forEach((trigger) => trigger.kill());
      animations.forEach((animation) => animation.scrollTrigger?.kill());
      animations.forEach((animation) => animation.kill());
      downloadLinks.forEach((link) => link.removeEventListener("click", downloadHandler));
      if (lenis) gsap.ticker.remove(tick);
      lenis?.destroy();
    };
  }, []);

  return (
    <main className="landing-shell">
      <header className="site-nav">
        <a className="wordmark" href="#top" aria-label="Drift home"><span className="wordmark-mark">d</span> drift</a>
        <nav aria-label="Main navigation"><a href="#engine">Watch engine</a><a href="#craft">The craft</a><a href="#pricing">Pricing</a></nav>
        <a className="nav-cta" href="/login">Sign in <span>↗</span></a>
      </header>
      <Hero /><SleepTrap /><WatchEngine /><TerminalChapter /><CraftChapter /><Pricing />
      <footer className="site-footer"><a className="wordmark" href="#top"><span className="wordmark-mark">d</span> drift</a><p>Stay in the flow. Let your Mac sleep when the work is done.</p><div><a href="https://github.com/getdownandcode/Nodo/releases/latest">GitHub Releases</a><a href="mailto:hello@getdownandcode.com">Contact</a></div><small>© 2026 Drift for macOS</small></footer>
    </main>
  );
}
