"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { CpuSparklineChartProps } from "../types";

type ProcessKey = "cargo" | "xcodebuild";

interface CpuSample {
  second: number;
  cpu: number;
}

const SVG_W = 560;
const SVG_H = 198;
const X_LEFT = 42;
const X_RIGHT = 544;
const PLOT_W = X_RIGHT - X_LEFT;
const Y_TOP = 20;
const Y_BOT = 166;
const PLOT_H = Y_BOT - Y_TOP;

const THRESHOLD_PCT = 60;
const ZONE_START_SEC = 30;
const ZONE_END_SEC = 90;

// 46 points from 0s to 90s (step = 2s).
// Points from 30s..90s hold above 60% with an exact 74% mean.
const BASE_CURVES: Record<ProcessKey, number[]> = {
  cargo: [
    14, 15, 16, 15, 18, 21, 19, 23, 27, 32, 39, 48, 56, 62, 65,
    // 30s -> 90s (31 samples; sum = 2294 -> avg = 74.0%)
    67, 71, 74, 76, 73, 78, 81, 77, 72, 75, 79, 82, 76, 71, 69,
    73, 77, 80, 74, 68, 72, 76, 79, 75, 70, 73, 76, 74, 71, 74, 74,
  ],
  xcodebuild: [
    11, 13, 12, 16, 20, 25, 29, 24, 31, 38, 44, 51, 58, 61, 64,
    // 30s -> 90s (31 samples; sum = 2294 -> avg = 74.0%)
    66, 70, 75, 80, 77, 73, 76, 82, 79, 74, 70, 75, 81, 78, 72,
    69, 74, 79, 76, 71, 68, 73, 77, 81, 75, 70, 72, 75, 73, 71, 74,
  ],
};

function xForSec(sec: number): number {
  return X_LEFT + (sec / 90) * PLOT_W;
}

function yForCpu(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Y_BOT - (clamped / 100) * PLOT_H;
}

export function CpuSparklineChart({
  cpuEnabled,
  cpuAdopted,
  batteryGuarded,
}: CpuSparklineChartProps) {
  const rawId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const isHoveringRef = useRef(false);

  const [processName, setProcessName] = useState<ProcessKey>("cargo");
  const [tick, setTick] = useState(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    const timer = window.setInterval(() => {
      if (!mq.matches && !isHoveringRef.current) {
        setTick((prev) => (prev + 1) % 30);
      }
    }, 1100);

    return () => window.clearInterval(timer);
  }, []);

  const ids = useMemo(
    () => ({
      areaGrad: `${rawId}-cpu-area`,
      zoneGrad: `${rawId}-cpu-zone`,
      zoneClip: `${rawId}-cpu-zone-clip`,
    }),
    [rawId],
  );

  // Subtle zero-sum phase wave across the sustained window so live rolling motion
  // keeps the 60s window average locked right around 74%
  const samples = useMemo<CpuSample[]>(() => {
    const base = BASE_CURVES[processName];
    return base.map((val, idx) => {
      const second = idx * 2;
      if (second < ZONE_START_SEC || tick === 0) {
        return { second, cpu: val };
      }
      const wave = Math.round(Math.sin((idx + tick) * 0.65) * 2);
      return { second, cpu: Math.max(64, Math.min(86, val + wave)) };
    });
  }, [processName, tick]);

  const windowAvg = useMemo(() => {
    const windowSamples = samples.filter((s) => s.second >= ZONE_START_SEC);
    const sum = windowSamples.reduce((acc, s) => acc + s.cpu, 0);
    return Math.round(sum / windowSamples.length);
  }, [samples]);

  const { linePath, areaPath } = useMemo(() => {
    const line = samples
      .map((pt, idx) => `${idx === 0 ? "M" : "L"}${xForSec(pt.second).toFixed(1)},${yForCpu(pt.cpu).toFixed(1)}`)
      .join(" ");
    const area = `${line} L${xForSec(90).toFixed(1)},${Y_BOT} L${xForSec(0).toFixed(1)},${Y_BOT} Z`;
    return { linePath: line, areaPath: area };
  }, [samples]);

  // Determine visual theme from state
  let accentColor = "#6B7280";
  let statusLabel = `${windowAvg}% avg · 60s window`;
  let stateBadge = "CPU watch off";
  let curveOpacity = 0.55;

  if (batteryGuarded) {
    accentColor = "#E5A93C";
    statusLabel = `${windowAvg}% avg · released (<20%)`;
    stateBadge = "Guarded <20%";
    curveOpacity = 0.55;
  } else if (cpuEnabled && cpuAdopted) {
    accentColor = "#3ECF8E";
    statusLabel = `${windowAvg}% avg · 60s window`;
    stateBadge = "Watching PID";
    curveOpacity = 1;
  } else if (cpuEnabled) {
    accentColor = "#5AB9FC";
    statusLabel = `${windowAvg}% avg · 60s window`;
    stateBadge = ">60% detected";
    curveOpacity = 1;
  }

  const thresholdY = yForCpu(THRESHOLD_PCT);
  const zoneX0 = xForSec(ZONE_START_SEC);
  const zoneX1 = xForSec(ZONE_END_SEC);
  const zoneW = zoneX1 - zoneX0;

  const activeIdx = hoverIdx ?? samples.length - 1;
  const activePoint = samples[activeIdx];
  const pointX = xForSec(activePoint.second);
  const pointY = yForCpu(activePoint.cpu);
  const inQualifyingZone = activePoint.second >= ZONE_START_SEC && activePoint.cpu >= THRESHOLD_PCT;

  function updatePointer(clientX: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = Math.max(0, Math.min(1, (svgX - X_LEFT) / PLOT_W));
    const idx = Math.round(ratio * (samples.length - 1));
    isHoveringRef.current = true;
    setHoverIdx(idx);
  }

  function clearPointer() {
    isHoveringRef.current = false;
    setHoverIdx(null);
  }

  const yTicks = [0, 25, 50, 60, 75, 100];
  const xTicks = [0, 15, 30, 45, 60, 75, 90];

  return (
    <div
      className="p-4 sm:p-5 text-[#F2F3F5]"
      style={{ fontFamily: "var(--font-mono)" }}
    >
      {/* Header & Process Switch + Readout Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[rgba(242,243,245,0.08)]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-full shrink-0 transition-colors duration-200 motion-reduce:transition-none"
            style={{ backgroundColor: accentColor }}
          />
          <span className="text-[11px] text-[#9BA1AD]">
            CPU load · 0s → 90s
          </span>

          <div
            className="inline-flex rounded-full border border-[rgba(244,246,251,0.1)] bg-[#0C0E13] p-0.5 text-[9.5px]"
            role="group"
            aria-label="Simulated high CPU process"
          >
            {(["cargo", "xcodebuild"] as const).map((proc) => {
              const selected = processName === proc;
              return (
                <button
                  key={proc}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setProcessName(proc)}
                  className={`rounded-full px-2 py-0.5 transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                    selected
                      ? "bg-[#F4F6FB]/[0.11] text-[#F4F6FB]"
                      : "text-[#636E7B] hover:text-[#9AA4B2]"
                  }`}
                >
                  {proc}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Readout Pill */}
        <div
          className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] tabular-nums transition-colors duration-200 motion-reduce:transition-none"
          style={{
            borderColor: `${accentColor}55`,
            backgroundColor: `${accentColor}16`,
            color: cpuEnabled || batteryGuarded ? accentColor : "#9AA4B2",
          }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <span>{statusLabel}</span>
        </div>
      </div>

      {/* Sparkline SVG */}
      <div className="relative mt-2.5 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block cursor-crosshair"
          style={{ touchAction: "pan-y" }}
          role="img"
          aria-label={`CPU load sparkline for ${processName} over 90 seconds showing sustained load above 60 percent threshold for 60 seconds`}
          onPointerMove={(e) => updatePointer(e.clientX)}
          onPointerDown={(e) => updatePointer(e.clientX)}
          onPointerLeave={clearPointer}
          onPointerCancel={clearPointer}
        >
          <defs>
            <linearGradient id={ids.areaGrad} x1="0" y1={Y_TOP} x2="0" y2={Y_BOT} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={accentColor} stopOpacity={cpuEnabled && !batteryGuarded ? "0.24" : "0.1"} />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
            </linearGradient>

            <linearGradient id={ids.zoneGrad} x1="0" y1={Y_TOP} x2="0" y2={thresholdY} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={accentColor} stopOpacity={batteryGuarded ? "0.12" : cpuEnabled ? "0.28" : "0.06"} />
              <stop offset="100%" stopColor={accentColor} stopOpacity={batteryGuarded ? "0.04" : cpuEnabled ? "0.1" : "0.02"} />
            </linearGradient>

            <clipPath id={ids.zoneClip}>
              <rect x={zoneX0} y={Y_TOP} width={zoneW} height={thresholdY - Y_TOP} />
            </clipPath>
          </defs>

          {/* Horizontal Y gridlines */}
          {yTicks.map((pct) => {
            const y = yForCpu(pct);
            const isThresh = pct === THRESHOLD_PCT;
            return (
              <g key={`y-${pct}`}>
                <line
                  x1={X_LEFT}
                  y1={y}
                  x2={X_RIGHT}
                  y2={y}
                  stroke={
                    isThresh
                      ? cpuEnabled || batteryGuarded
                        ? `${accentColor}77`
                        : "rgba(244,246,251,0.22)"
                      : "rgba(244,246,251,0.08)"
                  }
                  strokeDasharray={isThresh ? "4 4" : undefined}
                  strokeWidth={isThresh ? "1.1" : "1"}
                />
                {pct !== 75 && (
                  <text
                    x={X_LEFT - 7}
                    y={y + 3}
                    textAnchor="end"
                    fill={isThresh ? (cpuEnabled || batteryGuarded ? accentColor : "#9AA4B2") : "#636E7B"}
                    fontSize="8.8"
                  >
                    {pct}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Vertical X gridlines & labels */}
          {xTicks.map((sec) => {
            const x = xForSec(sec);
            return (
              <g key={`x-${sec}`}>
                <line
                  x1={x}
                  y1={Y_TOP}
                  x2={x}
                  y2={Y_BOT}
                  stroke="rgba(244,246,251,0.06)"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={SVG_H - 9}
                  textAnchor={sec === 0 ? "start" : sec === 90 ? "end" : "middle"}
                  fill="#636E7B"
                  fontSize="9"
                >
                  {sec}s
                </text>
              </g>
            );
          })}

          {/* >60% for 60s qualifying trigger band (30s -> 90s) */}
          <rect
            x={zoneX0}
            y={Y_TOP}
            width={zoneW}
            height={thresholdY - Y_TOP}
            fill={accentColor}
            fillOpacity={batteryGuarded ? 0.05 : cpuEnabled ? 0.08 : 0.02}
            className="transition-opacity duration-200 motion-reduce:transition-none"
          />
          <line
            x1={zoneX0}
            y1={Y_TOP}
            x2={zoneX0}
            y2={Y_BOT}
            stroke={cpuEnabled || batteryGuarded ? `${accentColor}66` : "rgba(242,243,245,0.12)"}
            strokeDasharray="2 3"
            strokeWidth="1"
          />

          {/* Threshold label badge */}
          <g transform={`translate(${X_LEFT + 6}, ${thresholdY - 15})`}>
            <rect
              x="0"
              y="0"
              width="92"
              height="13"
              rx="3"
              fill="#13151A"
              fillOpacity="0.92"
            />
            <text
              x="4"
              y="9.5"
              fill={cpuEnabled || batteryGuarded ? accentColor : "#9BA1AD"}
              fontSize="8.5"
            >
              60% threshold
            </text>
          </g>

          {/* Zone title inside top right */}
          <g transform={`translate(${zoneX1 - 140}, ${Y_TOP + 5})`}>
            <rect
              x="0"
              y="0"
              width="134"
              height="16"
              rx="4"
              fill="#13151A"
              fillOpacity="0.92"
              stroke={cpuEnabled || batteryGuarded ? `${accentColor}55` : "rgba(242,243,245,0.12)"}
              strokeWidth="1"
            />
            <text
              x="67"
              y="10.5"
              textAnchor="middle"
              fill={cpuEnabled || batteryGuarded ? accentColor : "#9BA1AD"}
              fontSize="8.5"
            >
              {batteryGuarded
                ? "Guarded · released <20%"
                : cpuAdopted
                  ? ">60% · 60s locked"
                  : cpuEnabled
                    ? ">60% for 60s · trigger"
                    : ">60% for 60s · ignored"}
            </text>
          </g>

          {/* Base area + clipped trigger zone highlight area */}
          <g
            className="transition-opacity duration-200 motion-reduce:transition-none"
            style={{ opacity: curveOpacity }}
          >
            <path d={areaPath} fill={`url(#${ids.areaGrad})`} />
            <path
              d={areaPath}
              fill={`url(#${ids.zoneGrad})`}
              clipPath={`url(#${ids.zoneClip})`}
            />

            {/* Main sparkline curve */}
            <path
              d={linePath}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={batteryGuarded ? "4 3" : undefined}
            />
          </g>

          {/* Interactive Crosshair & Live Beacon */}
          <g pointerEvents="none">
            {hoverIdx !== null && (
              <line
                x1={pointX}
                y1={Y_TOP}
                x2={pointX}
                y2={Y_BOT}
                stroke="rgba(244,246,251,0.3)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            )}

            <circle
              cx={pointX}
              cy={pointY}
              r="7"
              fill={accentColor}
              fillOpacity={cpuEnabled && !batteryGuarded ? 0.25 : 0.14}
            />
            <circle
              cx={pointX}
              cy={pointY}
              r="3.2"
              fill={accentColor}
              stroke="#0C0E13"
              strokeWidth="1.4"
            />

            {hoverIdx !== null && (
              <g
                transform={`translate(${
                  activePoint.second >= 46 ? pointX - 102 : pointX + 8
                }, ${Math.max(Y_TOP + 2, pointY - 24)})`}
              >
                <rect
                  x="0"
                  y="0"
                  width="94"
                  height="19"
                  rx="4"
                  fill="#0C0E13"
                  fillOpacity="0.94"
                  stroke="rgba(244,246,251,0.18)"
                  strokeWidth="1"
                />
                <text x="7" y="12.5" fill="#F4F6FB" fontSize="8.8">
                  {activePoint.second}s · {activePoint.cpu}% CPU
                </text>
              </g>
            )}
          </g>
        </svg>
      </div>

      {/* Bottom Summary Strip */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[rgba(244,246,251,0.08)] text-[10px] tabular-nums">
        <div className="flex items-center gap-2.5 text-[#9AA4B2]">
          <span>
            {hoverIdx !== null ? `t = ${activePoint.second}s` : "NOW (90s)"} ·{" "}
            <strong className="text-[#F4F6FB] font-medium">{activePoint.cpu}%</strong>
          </span>
          <span className="text-[#636E7B]">
            {inQualifyingZone
              ? `+${activePoint.cpu - THRESHOLD_PCT}% over 60% floor`
              : "Below 60% floor"}
          </span>
        </div>

        <span
          className="font-medium"
          style={{ color: accentColor }}
        >
          {stateBadge}
        </span>
      </div>
    </div>
  );
}
