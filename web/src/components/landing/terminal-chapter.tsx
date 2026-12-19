"use client";

import { useState } from "react";
import {
  CalendarClock,
  FolderUp,
  Headphones,
  Layers,
  Pause,
  Play,
  Timer,
  Video,
} from "lucide-react";
import { KuroAvatar } from "./kuro-avatar";

const timerPresets = ["30m", "1h", "2h", "4h", "Until Stopped"] as const;

const focusModes = [
  { id: "deep", label: "Deep Work", duration: "50:00", phase: "Awake ON" },
  { id: "sprint", label: "Quick Sprint", duration: "25:00", phase: "Awake ON" },
] as const;

const shelfFiles = [
  { name: "Q4-Launch-Deck.pdf", size: "4.2 MB", kind: "PDF" },
  { name: "Hero-Gradient.webp", size: "464 KB", kind: "Image" },
] as const;

export default function TerminalChapter() {
  const [selectedPreset, setSelectedPreset] = useState<string>("1h");
  const [mediaPlaying, setMediaPlaying] = useState(true);
  const [focusIdx, setFocusIdx] = useState(0);
  const [lateCopied, setLateCopied] = useState(false);

  const activeFocus = focusModes[focusIdx];

  return (
    <section className="chapter bento-chapter" id="cli">
      <div className="wrap bento-shell">
        <div className="bento-head-row">
          <div className="section-head">
            <h2>Every essential control inside one quiet notch.</h2>
            <p>
              Keep your Mac awake with one tap, track upcoming meetings, control playback, and drop temporary files straight onto your notch shelf.
            </p>
          </div>
          <span className="bento-caption-pill">
            <Layers size={14} strokeWidth={1.6} aria-hidden="true" />
            <span>Hover cards to inspect layers</span>
          </span>
        </div>

        <div className="bento-grid">
          {/* Card 1: Exploded Layered Watch Stack & Quick Timers (Figma Bento Cards fan effect) */}
          <article className="bento-card bento-card-wide bento-card-aurora">
            <div className="bento-card-head">
              <div className="bento-title-group">
                <KuroAvatar mood="focused" size={28} />
                <div>
                  <h3>Instant Keep-Awake &amp; App Watch</h3>
                  <p>One-tap duration capsules alongside automatic detection</p>
                </div>
              </div>
              <span className="bento-status-chip is-accent">Active · {selectedPreset}</span>
            </div>

            <div className="bento-explode-deck" aria-label="Watched apps stack">
              <div className="explode-layer explode-layer-back">
                <span>Chrome · Downloading SDK</span>
                <code>4.2 GB remaining</code>
              </div>
              <div className="explode-layer explode-layer-mid">
                <span>Figma · Rendering Export</span>
                <code>Awake held</code>
              </div>
              <div className="explode-layer explode-layer-front">
                <span>Xcode · Archiving Build</span>
                <code>14:22 active</code>
              </div>
            </div>

            <div className="bento-pill-row" role="group" aria-label="Keep awake duration presets">
              {timerPresets.map((preset) => {
                const active = selectedPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`bento-pill-btn${active ? " is-selected" : ""}`}
                    aria-pressed={active}
                    onClick={() => setSelectedPreset(preset)}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </article>

          {/* Card 2: Now Playing & Bluetooth Accessory Battery */}
          <article className="bento-card">
            <div className="bento-card-head">
              <div className="bento-title-group">
                <span className="bento-icon-box">
                  <Headphones size={16} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <div>
                  <h3>Now Playing</h3>
                  <p>AirPods Pro · 88%</p>
                </div>
              </div>
              <button
                type="button"
                className="bento-circle-btn"
                aria-label={mediaPlaying ? "Pause music preview" : "Play music preview"}
                onClick={() => setMediaPlaying((playing) => !playing)}
              >
                {mediaPlaying ? <Pause size={14} /> : <Play size={14} />}
              </button>
            </div>

            <div className="bento-audio-telemetry">
              <div className="bento-telemetry-row">
                <span>Left 88% · Right 90%</span>
                <code>Case 94%</code>
              </div>
              <div className="bento-progress-track" aria-hidden="true">
                <span className={`bento-progress-fill${mediaPlaying ? " is-active" : ""}`} />
              </div>
              <div className="bento-telemetry-row">
                <span>02:14</span>
                <span>03:48</span>
              </div>
            </div>

            <div className="bento-media-widget">
              <div className="bento-track-info">
                <strong>Midnight Focus Streams</strong>
                <span>Spotify · Awake while streaming</span>
              </div>
              <div className={`bento-waveform${mediaPlaying ? " is-playing" : ""}`} aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          </article>

          {/* Card 3: Focus Timer & Meeting Guard */}
          <article className="bento-card">
            <div className="bento-card-head">
              <div className="bento-title-group">
                <span className="bento-icon-box">
                  <Timer size={16} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <div>
                  <h3>Focus Sprint</h3>
                  <p>{activeFocus.phase}</p>
                </div>
              </div>
              <span className="bento-status-chip is-positive">{activeFocus.duration}</span>
            </div>

            <div className="bento-focus-tabs" role="group" aria-label="Focus duration modes">
              {focusModes.map((mode, idx) => (
                <button
                  key={mode.id}
                  type="button"
                  className={`bento-pill-btn${focusIdx === idx ? " is-selected" : ""}`}
                  aria-pressed={focusIdx === idx}
                  onClick={() => setFocusIdx(idx)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </article>

          {/* Card 4: Calendar Meetings & Drag-and-Drop File Shelf */}
          <article className="bento-card bento-card-wide">
            <div className="bento-split-modules">
              <div className="bento-sub-pane">
                <div className="bento-sub-head">
                  <CalendarClock size={15} strokeWidth={1.6} aria-hidden="true" />
                  <span>Next Meeting</span>
                  <small>in 6m</small>
                </div>
                <div className="bento-meeting-row">
                  <div>
                    <strong>Product Design Review</strong>
                    <span>Google Meet · Camera ready</span>
                  </div>
                  <div className="bento-meeting-actions">
                    <button
                      type="button"
                      className="bento-mini-btn"
                      onClick={() => setLateCopied((v) => !v)}
                    >
                      {lateCopied ? "Copied 5m note" : "Running late"}
                    </button>
                    <span className="bento-mini-btn is-primary">
                      <Video size={12} aria-hidden="true" /> Join
                    </span>
                  </div>
                </div>
              </div>

              <div className="bento-sub-pane">
                <div className="bento-sub-head">
                  <FolderUp size={15} strokeWidth={1.6} aria-hidden="true" />
                  <span>Notch File Shelf</span>
                  <small>2 items</small>
                </div>
                <div className="bento-shelf-list">
                  {shelfFiles.map((file) => (
                    <div key={file.name} className="bento-shelf-chip">
                      <strong>{file.name}</strong>
                      <span>
                        {file.kind} · {file.size}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
