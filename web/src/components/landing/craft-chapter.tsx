"use client";

import { useState } from "react";
import { Cpu, EyeOff, MemoryStick, Monitor, ShieldCheck } from "lucide-react";
import { KuroAvatar } from "./kuro-avatar";

const specs = [
  { icon: Cpu, value: "< 0.5%", label: "idle CPU target" },
  { icon: MemoryStick, value: "< 60 MB", label: "memory footprint" },
  { icon: Monitor, value: "2 shapes", label: "notch & floating pill" },
  { icon: ShieldCheck, value: "Local first", label: "zero Mac telemetry" },
];

export default function CraftChapter() {
  const [shape, setShape] = useState<"notch" | "pill">("notch");

  return (
    <section className="chapter craft-chapter" id="craft">
      <div className="chapter-inner craft-layout">
        <div data-reveal>
          <p className="eyebrow">05 / NATIVE CRAFT &amp; PRIVACY</p>
          <h2>
            At home on your Mac.
            <br />
            <em>Quiet by design.</em>
          </h2>
          <p>
            Built natively in SwiftUI and AppKit around macOS power management. Zero telemetry inside the app binary, zero cloud watch lists, and zero busywork when idle.
          </p>
          <div className="privacy-note">
            <EyeOff size={17} />
            <span>
              <b>Your Mac’s activity stays on your Mac.</b>
              <small>Drift never uploads process names, terminal arguments, or app windows to a server.</small>
            </span>
          </div>
        </div>

        <div className="spec-sheet" data-reveal>
          <div className="spec-heading">
            <span>DRIFT / HARDWARE SPEC SHEET</span>
            <span>REV. 02</span>
          </div>
          {specs.map(({ icon: Icon, value, label }, index) => (
            <div className="spec-row" key={label}>
              <span className="spec-num">0{index + 1}</span>
              <Icon size={19} />
              <strong>{value}</strong>
              <span>{label}</span>
            </div>
          ))}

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
              External / Non-Notched Pill
            </button>
          </div>

          <div className="hardware-sketch">
            <div className="sketch-bezel">
              {shape === "notch" ? (
                <div className="sketch-notch-live">
                  <KuroAvatar mood="focused" size={18} />
                  <span>Focused · 14:22</span>
                </div>
              ) : (
                <div className="sketch-floating-pill">
                  <KuroAvatar mood="focused" size={18} />
                  <span>Focused · 14:22</span>
                </div>
              )}
              <div className="sketch-caption">
                {shape === "notch" ? "FLUSH NOTCH · #000000" : "TOP FLOATING PILL"}
              </div>
            </div>
          </div>
          <p className="spec-foot">macOS 14+ · Apple silicon + Intel universal binary · Native SwiftUI</p>
        </div>
      </div>
    </section>
  );
}
