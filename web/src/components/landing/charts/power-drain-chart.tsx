"use client";

import { useId } from "react";
import type { PowerDrainChartProps, SleepStageId } from "../types";

interface ScenarioMeta {
  id: SleepStageId;
  label: string;
  color: string;
  taskTitle: string;
  taskOutcome: string;
  batteryLabel: string;
  batteryOutcome: string;
  highlightX: number;
  highlightY: number;
  points: readonly [number, number][];
}

const SVG_W = 540;
const SVG_H = 168;
const X0 = 38;
const X1 = 516;
const Y_TOP = 18;
const Y_BOT = 136;

function xPos(t: number): number {
  return X0 + (X1 - X0) * t;
}

function yPos(pct: number): number {
  return Y_BOT - ((Y_BOT - Y_TOP) * pct) / 100;
}

function toSmoothPath(points: readonly [number, number][]): string {
  return points
    .map(([t, pct], idx) => `${idx === 0 ? "M" : "L"}${xPos(t).toFixed(1)},${yPos(pct).toFixed(1)}`)
    .join(" ");
}

function toAreaPath(points: readonly [number, number][]): string {
  const line = toSmoothPath(points);
  const lastX = xPos(points[points.length - 1][0]).toFixed(1);
  const firstX = xPos(points[0][0]).toFixed(1);
  return `${line} L${lastX},${Y_BOT} L${firstX},${Y_BOT} Z`;
}

const SCENARIOS: Record<SleepStageId, ScenarioMeta> = {
  sleep: {
    id: "sleep",
    label: "macOS Sleep",
    color: "#9AA4B2",
    taskTitle: "Work",
    taskOutcome: "Paused",
    batteryLabel: "Battery",
    batteryOutcome: "Saved",
    highlightX: xPos(0.37),
    highlightY: yPos(90),
    points: [
      [0, 98],
      [0.2, 95],
      [0.37, 90],
      [0.65, 90],
      [1, 90],
    ],
  },
  toggle: {
    id: "toggle",
    label: "Manual toggle",
    color: "#E5A93C",
    taskTitle: "Work",
    taskOutcome: "Finished",
    batteryLabel: "Battery",
    batteryOutcome: "18% left",
    highlightX: xPos(1),
    highlightY: yPos(18),
    points: [
      [0, 98],
      [0.2, 95],
      [0.39, 88],
      [0.7, 52],
      [1, 18],
    ],
  },
  drift: {
    id: "drift",
    label: "Drift",
    color: "#5AB9FC",
    taskTitle: "Work",
    taskOutcome: "Finished",
    batteryLabel: "Battery",
    batteryOutcome: "86% left",
    highlightX: xPos(0.39),
    highlightY: yPos(88),
    points: [
      [0, 98],
      [0.2, 95],
      [0.39, 88],
      [0.42, 87.5],
      [1, 86],
    ],
  },
};

const ORDER: SleepStageId[] = ["sleep", "toggle", "drift"];

export function PowerDrainChart({ activeStage, onSelectStage }: PowerDrainChartProps) {
  const gradId = useId();
  const active = SCENARIOS[activeStage];
  const areaGradId = `bat-area-${gradId.replace(/:/g, "")}`;

  return (
    <div className="rounded-[var(--radius-card)] border border-[rgba(213,224,236,0.12)] bg-[rgba(12,16,24,0.88)] p-5 text-[#F2F4F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
      {/* Clean 3-mode comparison tabs */}
      <div
        className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[rgba(213,224,236,0.1)] bg-[rgba(5,7,11,0.75)] p-1"
        role="group"
        aria-label="Compare sleep behaviors"
      >
        {ORDER.map((id) => {
          const item = SCENARIOS[id];
          const selected = activeStage === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectStage?.(id)}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
                selected
                  ? "bg-[#F2F4F7] text-[#05070B]"
                  : "text-[#A7B0BF] hover:text-[#F2F4F7]"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: selected ? "#05070B" : item.color, opacity: selected ? 0.6 : 0.85 }}
              />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Simple single-curve battery timeline */}
      <div className="mt-4 select-none">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Battery preservation from midnight to 6 AM across macOS Sleep, Manual toggle, and Drift"
        >
          <defs>
            <linearGradient id={areaGradId} x1="0" y1={Y_TOP} x2="0" y2={Y_BOT} gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={active.color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={active.color} stopOpacity="0" />
            </linearGradient>
          </defs>

          {[20, 60, 100].map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={X0}
                  y1={y}
                  x2={X1}
                  y2={y}
                  stroke="rgba(213,224,236,0.08)"
                  strokeWidth="1"
                />
                <text x={X0 - 8} y={y + 3} textAnchor="end" fill="#6F7A8C" fontSize="10">
                  {tick}%
                </text>
              </g>
            );
          })}

          {[
            { t: 0, label: "Start" },
            { t: 1, label: "Morning" },
          ].map((tick) => (
            <text
              key={tick.label}
              x={xPos(tick.t)}
              y={SVG_H - 6}
              textAnchor={tick.t === 0 ? "start" : tick.t === 1 ? "end" : "middle"}
              fill="#6F7A8C"
              fontSize="10"
            >
              {tick.label}
            </text>
          ))}

          {ORDER.filter((id) => id !== activeStage).map((id) => (
            <path
              key={id}
              d={toSmoothPath(SCENARIOS[id].points)}
              fill="none"
              stroke="rgba(213,224,236,0.16)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          ))}

          <path d={toAreaPath(active.points)} fill={`url(#${areaGradId})`} />
          <path
            d={toSmoothPath(active.points)}
            fill="none"
            stroke={active.color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <circle cx={active.highlightX} cy={active.highlightY} r="7" fill={active.color} fillOpacity="0.22" />
          <circle cx={active.highlightX} cy={active.highlightY} r="3.6" fill={active.color} stroke="#0C1018" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Plain two-column summary */}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[rgba(213,224,236,0.08)]">
        <div className="rounded-[var(--radius-inset)] bg-[rgba(5,7,11,0.55)] px-3.5 py-2.5">
          <div className="text-[11px] text-[#8B95A6]">{active.taskTitle}</div>
          <div className="mt-0.5 text-sm font-semibold text-[#F2F4F7]">{active.taskOutcome}</div>
        </div>
        <div className="rounded-[var(--radius-inset)] bg-[rgba(5,7,11,0.55)] px-3.5 py-2.5">
          <div className="text-[11px] text-[#8B95A6]">{active.batteryLabel}</div>
          <div className="mt-0.5 text-sm font-semibold" style={{ color: active.color }}>
            {active.batteryOutcome}
          </div>
        </div>
      </div>
    </div>
  );
}
