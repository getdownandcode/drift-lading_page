"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

export interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  accentColor?: string;
  spotlightColor?: string;
}

/**
 * Architectural surface card with hairline resting separation and quiet hover contrast.
 */
export function SpotlightCard({
  children,
  className,
}: SpotlightCardProps) {
  return (
    <div className={className ? `obs-spotlight-card ${className}` : "obs-spotlight-card"}>
      {children}
    </div>
  );
}

export interface BorderBeamProps {
  className?: string;
  duration?: number;
  size?: number;
  colorFrom?: string;
  colorTo?: string;
}

/**
 * Intentionally inert spacer — replaces spinning neon borders with quiet hairline cards.
 */
export function BorderBeam(_props: BorderBeamProps) {
  void _props;
  return null;
}

export interface TracingBeamProps {
  progress?: number;
  railRef?: RefObject<HTMLSpanElement | null>;
  className?: string;
  ariaHidden?: boolean;
}

/**
 * Restraint progress rail using GPU transform scaleY.
 */
export function TracingBeam({ progress = 0, railRef, className, ariaHidden = true }: TracingBeamProps) {
  const clamped = Math.max(0.06, Math.min(1, progress));
  return (
    <div className="story-rail obs-tracing-beam" aria-hidden={ariaHidden}>
      <span
        ref={railRef}
        className={className ? `obs-tracing-beam-fill ${className}` : "obs-tracing-beam-fill"}
        style={{ transform: `scaleY(${clamped})` }}
      />
    </div>
  );
}

export interface AnimatedBeamProps {
  active?: boolean;
  color?: string;
  label?: string;
  className?: string;
}

/**
 * Clean horizontal hook signal line linking terminal activity to notch state.
 */
export function AnimatedBeam({ active = true, color = "#5AB9FC", label, className }: AnimatedBeamProps) {
  const gradId = useId();
  return (
    <div
      className={className ? `obs-animated-beam ${active ? "is-active" : ""} ${className}` : `obs-animated-beam ${active ? "is-active" : ""}`}
      aria-hidden="true"
    >
      <span className="obs-animated-beam-node" style={{ background: color }} />
      <svg className="obs-animated-beam-svg" viewBox="0 0 240 24" preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={color} stopOpacity="0" />
            <stop offset="50%" stopColor={color} stopOpacity="0.85" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="obs-animated-beam-track" d="M 4 12 L 236 12" fill="none" />
        <path
          className="obs-animated-beam-pulse"
          d="M 4 12 L 236 12"
          fill="none"
          stroke={`url(#${gradId})`}
        />
      </svg>
      {label ? <span className="obs-animated-beam-label">{label}</span> : null}
      <span className="obs-animated-beam-node" style={{ background: color }} />
    </div>
  );
}

export interface NumberTickerProps {
  value: string;
  duration?: number;
  className?: string;
}

/**
 * Tabular numeral ticker that animates numeric tokens once on viewport reveal.
 */
export function NumberTicker({ value, duration = 750, className }: NumberTickerProps) {
  const elRef = useRef<HTMLSpanElement>(null);
  const match = /([^0-9.]*)([0-9]+(?:\.[0-9]+)?)(.*)/.exec(value);
  const hasNumeric = Boolean(match);
  const prefix = match?.[1] ?? "";
  const rawNum = match?.[2] ?? "";
  const suffix = match?.[3] ?? "";
  const target = hasNumeric ? Number(rawNum) : 0;
  const decimals = rawNum.includes(".") ? rawNum.split(".")[1].length : 0;

  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (!hasNumeric) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const node = elRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    let rafId = 0;
    let started = false;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry || !entry.isIntersecting || started) return;
        started = true;
        observer.disconnect();

        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          const current = target * eased;
          const formatted = decimals > 0 ? current.toFixed(decimals) : String(Math.round(current));
          setDisplay(`${prefix}${formatted}${suffix}`);
          if (t < 1) {
            rafId = window.requestAnimationFrame(step);
          } else {
            setDisplay(value);
          }
        };
        rafId = window.requestAnimationFrame(step);
      },
      { threshold: 0.35 },
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [decimals, duration, hasNumeric, prefix, suffix, target, value]);

  return (
    <span ref={elRef} className={className ? `obs-number-ticker tabular-nums ${className}` : "obs-number-ticker tabular-nums"}>
      {display}
    </span>
  );
}

export interface LightRaysProps {
  color?: string;
  className?: string;
}

/**
 * Removed decorative ray glows per unslop rules — keeps hero background clean.
 */
export function LightRays(_props: LightRaysProps) {
  void _props;
  return null;
}
