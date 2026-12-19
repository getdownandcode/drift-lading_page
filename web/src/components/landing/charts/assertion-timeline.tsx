"use client";

import { useId, useMemo, useRef, useState } from "react";
import type { AssertionTimelineProps } from "../types";

interface TrackDef {
  id: "apps" | "regex" | "downloads" | "cpu";
  label: string;
  sublabel: string;
  startMin: number;
  endMin: number;
}

interface TimeInterval {
  start: number;
  end: number;
}

const MAX_MIN = 60;
const SVG_W = 600;
const SVG_H = 232;

const LABEL_X = 12;
const X_LEFT = 132;
const X_RIGHT = 582;
const PLOT_W = X_RIGHT - X_LEFT;

const TRACK_Y = [24, 54, 84, 114];
const TRACK_H = 18;
const LOCK_TOP = 158;
const LOCK_BOT = 196;
const LOCK_HIGH_Y = LOCK_TOP + 6;
const LOCK_LOW_Y = LOCK_BOT - 4;

const TRACKS: TrackDef[] = [
  { id: "apps", label: "apps", sublabel: "Xcode · Docker", startMin: 4, endMin: 24 },
  { id: "regex", label: "regex", sublabel: "vite|ffmpeg", startMin: 16, endMin: 38 },
  { id: "downloads", label: "downloads", sublabel: ">5 MB/s stream", startMin: 32, endMin: 52 },
  { id: "cpu", label: "cpu", sublabel: "cargo >60% · 60s", startMin: 20, endMin: 46 },
];

function xForMin(min: number): number {
  return X_LEFT + (min / MAX_MIN) * PLOT_W;
}

function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: TimeInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function buildStepPath(intervals: TimeInterval[], closeArea: boolean): string {
  if (intervals.length === 0) {
    return closeArea
      ? ""
      : `M${X_LEFT},${LOCK_LOW_Y} L${X_RIGHT},${LOCK_LOW_Y}`;
  }
  const segments: string[] = [`M${X_LEFT},${LOCK_LOW_Y}`];
  for (const seg of intervals) {
    const sx = xForMin(seg.start).toFixed(1);
    const ex = xForMin(seg.end).toFixed(1);
    segments.push(`L${sx},${LOCK_LOW_Y}`);
    segments.push(`L${sx},${LOCK_HIGH_Y}`);
    segments.push(`L${ex},${LOCK_HIGH_Y}`);
    segments.push(`L${ex},${LOCK_LOW_Y}`);
  }
  segments.push(`L${X_RIGHT},${LOCK_LOW_Y}`);
  if (closeArea) {
    segments.push(`L${X_RIGHT},${LOCK_BOT} L${X_LEFT},${LOCK_BOT} Z`);
  }
  return segments.join(" ");
}

export function AssertionTimeline({
  enabledRules,
  cpuAdopted,
  batteryGuarded,
}: AssertionTimelineProps) {
  const rawId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  const [hoveredTrack, setHoveredTrack] = useState<string | null>(null);

  const gradIds = useMemo(
    () => ({
      lockMint: `${rawId}-lock-mint`,
      lockAmber: `${rawId}-lock-amber`,
    }),
    [rawId],
  );

  const trackStates = useMemo(() => {
    return TRACKS.map((track) => {
      if (track.id === "cpu") {
        const ruleOn = enabledRules.includes("cpu");
        const locking = cpuAdopted;
        const suggested = ruleOn && !cpuAdopted;
        return { ...track, ruleOn, locking, suggested };
      }
      const ruleOn = enabledRules.includes(track.id);
      return { ...track, ruleOn, locking: ruleOn, suggested: false };
    });
  }, [enabledRules, cpuAdopted]);

  const activeLockIntervals = useMemo(() => {
    const raw = trackStates
      .filter((t) => t.locking)
      .map((t) => ({ start: t.startMin, end: t.endMin }));
    return mergeIntervals(raw);
  }, [trackStates]);

  const activeLockCount = trackStates.filter((t) => t.locking).length;
  const isAssertionHeld = activeLockCount > 0 && !batteryGuarded;

  // When batteryGuarded triggers with active rules, clamp/release the assertion cleanly
  // inside the earliest merged lock window to show PreventUserIdleSystemSleep dropping 1 -> 0.
  const guardReleaseMin = useMemo(() => {
    if (!batteryGuarded || activeLockIntervals.length === 0) return null;
    const first = activeLockIntervals[0];
    return Math.min(first.start + 8, first.end - 1);
  }, [batteryGuarded, activeLockIntervals]);

  const effectiveLockIntervals = useMemo(() => {
    if (!batteryGuarded) return activeLockIntervals;
    if (guardReleaseMin === null) return [];
    const first = activeLockIntervals[0];
    if (!first || guardReleaseMin <= first.start) return [];
    return [{ start: first.start, end: guardReleaseMin }];
  }, [batteryGuarded, activeLockIntervals, guardReleaseMin]);

  const lockLinePath = useMemo(
    () => buildStepPath(effectiveLockIntervals, false),
    [effectiveLockIntervals],
  );
  const lockAreaPath = useMemo(
    () => buildStepPath(effectiveLockIntervals, true),
    [effectiveLockIntervals],
  );
  const suppressedGhostPath = useMemo(
    () => (batteryGuarded && activeLockIntervals.length > 0 ? buildStepPath(activeLockIntervals, false) : ""),
    [batteryGuarded, activeLockIntervals],
  );

  const inspectMin =
    hoverMin ??
    (guardReleaseMin !== null
      ? Math.min(MAX_MIN, guardReleaseMin + 6)
      : activeLockIntervals[0]
        ? Math.round((activeLockIntervals[0].start + activeLockIntervals[0].end) / 2)
        : 30);

  const matchingAtInspect = trackStates.filter(
    (t) => t.locking && inspectMin >= t.startMin && inspectMin <= t.endMin,
  );
  const lockedAtInspect = effectiveLockIntervals.some(
    (seg) => inspectMin >= seg.start && inspectMin <= seg.end,
  );

  function updatePointer(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = Math.max(0, Math.min(1, (svgX - X_LEFT) / PLOT_W));
    setHoverMin(Math.round(ratio * MAX_MIN));
  }

  const timeTicks = [0, 15, 30, 45, 60];
  const statusColor = batteryGuarded
    ? "#E5A93C"
    : isAssertionHeld
      ? "#5AB9FC"
      : "#9BA1AD";

  return (
    <div
      className="p-4 sm:p-5 text-[#F2F3F5]"
      style={{ fontFamily: "var(--font-mono)" }}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[rgba(242,243,245,0.08)]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-full shrink-0 transition-colors duration-200 motion-reduce:transition-none"
            style={{ backgroundColor: statusColor }}
          />
          <span className="text-[11px] text-[#9BA1AD] truncate">
            Assertion timeline · source → OS lock
          </span>
        </div>

        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] tabular-nums transition-colors duration-200 motion-reduce:transition-none"
          style={{
            borderColor: `${statusColor}55`,
            backgroundColor: `${statusColor}14`,
            color: statusColor,
          }}
        >
          {isAssertionHeld
            ? `PreventUserIdleSystemSleep = 1`
            : `PreventUserIdleSystemSleep = 0`}
        </span>
      </div>

      {/* Multi-Track Gantt + Step Lock SVG */}
      <div className="relative mt-2.5 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block cursor-crosshair"
          style={{ touchAction: "pan-y" }}
          role="img"
          aria-label="Horizontal multi-track assertion timeline showing apps, regex, downloads, and cpu sources feeding into PreventUserIdleSystemSleep"
          onPointerMove={(e) => updatePointer(e.clientX)}
          onPointerDown={(e) => updatePointer(e.clientX)}
          onPointerLeave={() => {
            setHoverMin(null);
            setHoveredTrack(null);
          }}
          onPointerCancel={() => {
            setHoverMin(null);
            setHoveredTrack(null);
          }}
        >
          <defs>
            <linearGradient id={gradIds.lockMint} x1="0" y1={LOCK_HIGH_Y} x2="0" y2={LOCK_BOT} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5AB9FC" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#5AB9FC" stopOpacity="0.03" />
            </linearGradient>
            <linearGradient id={gradIds.lockAmber} x1="0" y1={LOCK_HIGH_Y} x2="0" y2={LOCK_BOT} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E5A93C" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#E5A93C" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Column header labels */}
          <text x={LABEL_X} y="13" fill="#6B7280" fontSize="9">
            Watch sources
          </text>
          <text x={X_RIGHT} y="13" textAnchor="end" fill="#636E7B" fontSize="8.5" letterSpacing="0.08em">
            60m WINDOW
          </text>

          {/* Vertical time gridlines */}
          {timeTicks.map((m) => {
            const x = xForMin(m);
            return (
              <g key={`tick-${m}`}>
                <line
                  x1={x}
                  y1={20}
                  x2={x}
                  y2={LOCK_BOT}
                  stroke="rgba(244,246,251,0.07)"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={SVG_H - 8}
                  textAnchor={m === 0 ? "start" : m === MAX_MIN ? "end" : "middle"}
                  fill="#636E7B"
                  fontSize="9"
                >
                  {String(m).padStart(2, "0")}m
                </text>
              </g>
            );
          })}

          {/* 4 Source Tracks */}
          {trackStates.map((track, index) => {
            const y = TRACK_Y[index];
            const bx = xForMin(track.startMin);
            const bw = xForMin(track.endMin) - bx;
            const isRowFocused = hoveredTrack === track.id;

            let barColor = "#636E7B";
            let fillOpacity = 0.08;
            let strokeOpacity = 0.25;
            let dashed = false;

            if (track.locking) {
              barColor = batteryGuarded ? "#E5A93C" : "#5AB9FC";
              fillOpacity = batteryGuarded ? 0.14 : 0.22;
              strokeOpacity = batteryGuarded ? 0.6 : 0.85;
              dashed = batteryGuarded;
            } else if (track.suggested) {
              barColor = batteryGuarded ? "#E5A93C" : "#3ECF8E";
              fillOpacity = 0.14;
              strokeOpacity = 0.72;
              dashed = true;
            }

            return (
              <g
                key={track.id}
                onPointerEnter={() => setHoveredTrack(track.id)}
                onPointerLeave={() => setHoveredTrack(null)}
                className="transition-opacity duration-200 motion-reduce:transition-none"
                style={{
                  opacity: hoveredTrack && !isRowFocused ? 0.55 : 1,
                }}
              >
                {/* Track background rail */}
                <rect
                  x={X_LEFT}
                  y={y}
                  width={PLOT_W}
                  height={TRACK_H}
                  rx="4"
                  fill="rgba(244,246,251,0.025)"
                  stroke="rgba(244,246,251,0.05)"
                  strokeWidth="1"
                />

                {/* Left track title + sublabel */}
                <text
                  x={LABEL_X}
                  y={y + 11.5}
                  fill={track.locking || track.suggested ? "#F4F6FB" : "#636E7B"}
                  fontSize="10"
                  fontWeight={track.locking ? "600" : "400"}
                >
                  {track.label}
                </text>
                <text x={X_LEFT - 10} y={y + 11.5} textAnchor="end" fill="#636E7B" fontSize="8">
                  {track.id === "cpu" && track.suggested
                    ? "prompt"
                    : track.locking
                      ? "active"
                      : "off"}
                </text>

                {/* Active/Suggested Gantt span bar */}
                <rect
                  x={bx}
                  y={y + 2}
                  width={bw}
                  height={TRACK_H - 4}
                  rx="3"
                  fill={barColor}
                  fillOpacity={fillOpacity}
                  stroke={barColor}
                  strokeOpacity={strokeOpacity}
                  strokeDasharray={dashed ? "4 3" : undefined}
                  strokeWidth="1.2"
                  className="transition-colors duration-200 motion-reduce:transition-none"
                />

                {/* Bar label */}
                <text
                  x={bx + 7}
                  y={y + 12}
                  fill={track.locking || track.suggested ? "#F4F6FB" : "#636E7B"}
                  fontSize="8.2"
                  opacity={track.locking || track.suggested ? 0.92 : 0.65}
                >
                  {track.sublabel}
                </text>

                {/* Vertical flow connector into OS lock lane when locking */}
                {track.locking && !batteryGuarded && (
                  <line
                    x1={bx + 2}
                    y1={y + TRACK_H - 1}
                    x2={bx + 2}
                    y2={LOCK_HIGH_Y}
                    stroke="#5AB9FC"
                    strokeOpacity={isRowFocused ? 0.65 : 0.22}
                    strokeDasharray="2 2"
                    strokeWidth="1"
                  />
                )}
              </g>
            );
          })}

          {/* Separator & OS-Level Lock Header */}
          <line
            x1={LABEL_X}
            y1={144}
            x2={X_RIGHT}
            y2={144}
            stroke="rgba(244,246,251,0.08)"
            strokeWidth="1"
          />
          <text x={LABEL_X} y={LOCK_HIGH_Y + 4} fill="#9AA4B2" fontSize="8.5" letterSpacing="0.06em">
            OS ASSERTION
          </text>
          <text x={LABEL_X} y={LOCK_LOW_Y + 1} fill="#636E7B" fontSize="8">
            0 · sleep ok
          </text>

          {/* Level 1 & Level 0 horizontal guide lines */}
          <line
            x1={X_LEFT}
            y1={LOCK_HIGH_Y}
            x2={X_RIGHT}
            y2={LOCK_HIGH_Y}
            stroke="rgba(244,246,251,0.06)"
            strokeDasharray="2 3"
            strokeWidth="1"
          />
          <line
            x1={X_LEFT}
            y1={LOCK_LOW_Y}
            x2={X_RIGHT}
            y2={LOCK_LOW_Y}
            stroke="rgba(244,246,251,0.1)"
            strokeWidth="1"
          />
          <text x={X_LEFT - 6} y={LOCK_HIGH_Y + 3} textAnchor="end" fill="#9AA4B2" fontSize="8.5">
            1
          </text>
          <text x={X_LEFT - 6} y={LOCK_LOW_Y + 3} textAnchor="end" fill="#636E7B" fontSize="8.5">
            0
          </text>

          {/* Suppressed ghost lock outline when Battery Guard drops to 0 */}
          {suppressedGhostPath && (
            <path
              d={suppressedGhostPath}
              fill="none"
              stroke="#F59E0B"
              strokeOpacity="0.26"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
          )}

          {/* OS-Level PreventUserIdleSystemSleep Lock Fill + Step Waveform */}
          {lockAreaPath && (
            <path
              d={lockAreaPath}
              fill={`url(#${batteryGuarded ? gradIds.lockAmber : gradIds.lockMint})`}
            />
          )}
          <path
            d={lockLinePath}
            fill="none"
            stroke={
              batteryGuarded
                ? "#E5A93C"
                : activeLockCount > 0
                  ? "#5AB9FC"
                  : "rgba(242,243,245,0.28)"
            }
            strokeWidth="2.1"
            strokeLinejoin="round"
            className="transition-colors duration-200 motion-reduce:transition-none"
          />

          {/* Battery Guard vertical release marker when triggered */}
          {batteryGuarded && guardReleaseMin !== null && (
            <g>
              <line
                x1={xForMin(guardReleaseMin)}
                y1={20}
                x2={xForMin(guardReleaseMin)}
                y2={LOCK_BOT}
                stroke="#F59E0B"
                strokeOpacity="0.7"
                strokeDasharray="3 2"
                strokeWidth="1.2"
              />
              <circle
                cx={xForMin(guardReleaseMin)}
                cy={LOCK_LOW_Y}
                r="3.5"
                fill="#F59E0B"
                stroke="#0C0E13"
                strokeWidth="1.4"
              />
              <rect
                x={Math.min(X_RIGHT - 134, xForMin(guardReleaseMin) + 6)}
                y={LOCK_HIGH_Y - 1}
                width="128"
                height="16"
                rx="4"
                fill="#1D160B"
                stroke="rgba(245,158,11,0.5)"
                strokeWidth="1"
              />
              <text
                x={Math.min(X_RIGHT - 70, xForMin(guardReleaseMin) + 70)}
                y={LOCK_HIGH_Y + 9.5}
                textAnchor="middle"
                fill="#FBBF24"
                fontSize="8"
              >
                &lt;20% · dropped to 0
              </text>
            </g>
          )}

          {/* Hover Scrub Crosshair */}
          {hoverMin !== null && (
            <g pointerEvents="none">
              <line
                x1={xForMin(inspectMin)}
                y1={20}
                x2={xForMin(inspectMin)}
                y2={LOCK_BOT}
                stroke="rgba(244,246,251,0.34)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <circle
                cx={xForMin(inspectMin)}
                cy={lockedAtInspect ? LOCK_HIGH_Y : LOCK_LOW_Y}
                r="3.2"
                fill={batteryGuarded ? "#E5A93C" : lockedAtInspect ? "#5AB9FC" : "#9BA1AD"}
                stroke="#13151A"
                strokeWidth="1.4"
              />
            </g>
          )}
        </svg>
      </div>

      {/* HTML Summary Footer */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-[rgba(242,243,245,0.08)] text-[10px] tabular-nums">
        <div className="flex flex-wrap items-center gap-1.5">
          {trackStates.map((track) => {
            const pillColor = track.locking
              ? batteryGuarded
                ? "#E5A93C"
                : "#5AB9FC"
              : track.suggested
                ? "#3ECF8E"
                : "#6B7280";
            return (
              <span
                key={track.id}
                className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px]"
                style={{
                  borderColor: track.locking || track.suggested ? `${pillColor}40` : "rgba(244,246,251,0.08)",
                  color: track.locking || track.suggested ? "#F4F6FB" : "#636E7B",
                  backgroundColor: track.locking || track.suggested ? `${pillColor}12` : "transparent",
                }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: pillColor }}
                />
                {track.label}
              </span>
            );
          })}
        </div>

        <div className="text-right">
          {hoverMin !== null ? (
            <span className="text-[#9AA4B2]">
              {String(inspectMin).padStart(2, "0")}m · {matchingAtInspect.length}{" "}
              {matchingAtInspect.length === 1 ? "source" : "sources"} ·{" "}
              <strong style={{ color: statusColor }}>
                {lockedAtInspect ? "LOCK = 1" : "SLEEP PERMITTED (0)"}
              </strong>
            </span>
          ) : (
            <span style={{ color: statusColor }}>
              {batteryGuarded
                ? "0 · Sleep permitted (Battery <20% guard)"
                : isAssertionHeld
                  ? `1 · Locked by ${activeLockCount} active ${activeLockCount === 1 ? "rule" : "rules"}`
                  : "0 · Sleep permitted (no matching rules)"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
