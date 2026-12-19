"use client";

import { useEffect, useState } from "react";

interface PreloaderProps {
  onRevealing?: () => void;
}

export default function Preloader({ onRevealing }: PreloaderProps) {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"counting" | "splitting" | "done">("counting");

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      queueMicrotask(() => {
        setProgress(100);
        setPhase("done");
        onRevealing?.();
      });
      return;
    }

    let rafId = 0;
    let finishTimer = 0;
    const countDurationMs = 540;
    const splitDurationMs = 460;
    const startMs = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startMs) / countDurationMs);
      // Smooth ease-in-out progress curve
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const pct = Math.min(100, Math.round(eased * 100));
      setProgress(pct);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setPhase("splitting");
        onRevealing?.();
        finishTimer = window.setTimeout(() => {
          setPhase("done");
        }, splitDurationMs);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
    };
  }, [onRevealing]);

  if (phase === "done") return null;

  const isSplitting = phase === "splitting";

  return (
    <div
      className={`drift-preloader${isSplitting ? " is-splitting" : ""}`}
      aria-hidden="true"
    >
      <div className="preloader-shutter preloader-shutter-top" />
      <div className="preloader-shutter preloader-shutter-bottom" />

      <div className="preloader-center-track">
        <span
          className="preloader-center-line"
          style={{ transform: `scaleX(${Math.max(0.01, progress / 100)})` }}
        />
        <span className="preloader-counter tabular-nums">{progress}%</span>
      </div>
    </div>
  );
}
