"use client";

import { useState } from "react";
import { Cpu, MemoryStick, Monitor, ShieldCheck, type LucideIcon } from "lucide-react";
import { KuroAvatar } from "./kuro-avatar";
import { NumberTicker } from "./primitives";

interface CraftSpec {
  icon: LucideIcon;
  value: string;
  label: string;
  detail: string;
}

const specs: readonly CraftSpec[] = [
  {
    icon: Cpu,
    value: "< 0.5%",
    label: "Idle CPU usage",
    detail: "kqueue event listeners with zero polling loops",
  },
  {
    icon: MemoryStick,
    value: "< 60 MB",
    label: "Memory footprint",
    detail: "Native SwiftUI and AppKit binary",
  },
  {
    icon: Monitor,
    value: "2 shapes",
    label: "Notch and floating pill",
    detail: "Adapts cleanly between MacBook screen and external monitors",
  },
  {
    icon: ShieldCheck,
    value: "Local first",
    label: "Zero Mac telemetry",
    detail: "Process names, paths, and assertions never leave your Mac",
  },
];

export default function CraftChapter() {
  const [shape, setShape] = useState<"notch" | "pill">("notch");

  return (
    <section className="chapter craft-chapter" id="craft">
      <div className="wrap craft-shell">
        <div className="craft-head-row">
          <div className="section-head">
            <h2>Built natively for macOS.</h2>
            <p>
              Small AppKit binary engineered around IOKit assertions with zero cloud telemetry or watch-list syncing.
            </p>
          </div>
          <div className="shape-toggle" role="group" aria-label="Mac display geometry">
            <button
              type="button"
              className={shape === "notch" ? "active" : ""}
              onClick={() => setShape("notch")}
            >
              Notched MacBook Pro
            </button>
            <button
              type="button"
              className={shape === "pill" ? "active" : ""}
              onClick={() => setShape("pill")}
            >
              External display pill
            </button>
          </div>
        </div>

        <div className="craft-ledger">
          {specs.map(({ icon: Icon, value, label, detail }) => (
            <div className="craft-ledger-row" key={label}>
              <Icon size={16} strokeWidth={1.6} className="craft-row-icon" aria-hidden="true" />
              <strong className="craft-row-val">
                <NumberTicker value={value} />
              </strong>
              <span className="craft-row-label">{label}</span>
              <span className="craft-row-detail">{detail}</span>
            </div>
          ))}
        </div>

        <div className="craft-hardware-stage">
          <div className="craft-bezel">
            <div className="craft-menubar" aria-hidden="true">
              <span>Finder · Terminal · Xcode</span>
              <span>100% · Tue 02:14</span>
            </div>

            <div className={`sketch-pill-morph ${shape === "pill" ? "is-pill" : "is-notch"} relative z-10`}>
              <KuroAvatar mood="focused" size={20} />
              <span>Focused · 14:22</span>
            </div>

            <p className="craft-stage-caption">
              {shape === "notch"
                ? "Sits flush inside the built-in hardware notch"
                : "Detaches into a compact floating pill on external monitors"}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
