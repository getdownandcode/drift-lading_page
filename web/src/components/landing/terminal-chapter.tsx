"use client";

import { useState } from "react";
import { Terminal } from "lucide-react";
import { KuroAvatar } from "./kuro-avatar";
import { type KuroMoodKey } from "./kuro-moods";

const modes = [
  {
    id: "claude",
    label: "drift run -- claude",
    command: "drift run -- claude",
    subtitle: "Watching Claude Code lifecycle hooks…",
    steps: [
      {
        time: "09:41:02",
        event: "UserPromptSubmit",
        detail: "Agent started refactoring auth pipeline",
        badge: "working",
        mood: "focused" as KuroMoodKey,
        timer: "00:00:04",
        notchNote: "Kuro is focused · Claude editing files",
      },
      {
        time: "09:41:18",
        event: "Notification",
        detail: "Claude paused for permission confirmation",
        badge: "waiting",
        mood: "alert" as KuroMoodKey,
        timer: "00:00:16",
        notchNote: "Kuro is waving · Input needed in terminal",
      },
      {
        time: "09:46:51",
        event: "Stop",
        detail: "Task finished cleanly · 0 errors",
        badge: "done",
        mood: "cheering" as KuroMoodKey,
        timer: "00:05:49",
        notchNote: "Kuro is cheering · Releasing sleep lock",
      },
    ],
  },
  {
    id: "pid",
    label: "drift watch --pid",
    command: "drift watch --pid 48219 --name xcodebuild",
    subtitle: "Attached to PID 48219 via kqueue EVFILT_PROC…",
    steps: [
      {
        time: "14:02:11",
        event: "AttachPID",
        detail: "Acquired PreventUserIdleSystemSleep for xcodebuild",
        badge: "working",
        mood: "focused" as KuroMoodKey,
        timer: "00:01:12",
        notchNote: "Watching PID 48219 · Apple Silicon build",
      },
      {
        time: "14:06:23",
        event: "ExitStatus0",
        detail: "Archive signed and exported in 4m 12s",
        badge: "done",
        mood: "cheering" as KuroMoodKey,
        timer: "00:04:12",
        notchNote: "Build finished in 4m 12s. Going back to sleep.",
      },
    ],
  },
] as const;

export default function TerminalChapter() {
  const [modeIndex, setModeIndex] = useState(0);
  const [stepIndex, setStepIndex] = useState(2);

  const mode = modes[modeIndex];
  const safeStepIndex = Math.min(stepIndex, mode.steps.length - 1);
  const currentStep = mode.steps[safeStepIndex];

  return (
    <section className="chapter terminal-chapter" id="cli">
      <div className="chapter-inner terminal-layout">
        <div className="terminal-copy" data-reveal>
          <p className="eyebrow">04 / CLAUDE CODE &amp; CLI</p>
          <h2>
            Your agent works.
            <br />
            <em>Drift keeps watch.</em>
          </h2>
          <p>
            Wrap any command with <code>drift run</code>, attach to a running PID with <code>drift watch --pid</code>, or wire Claude Code hooks so Kuro knows when an agent starts, needs you, or finishes.
          </p>
          <a href="https://github.com/getdownandcode/Nodo#cli" className="text-link">
            Read the CLI &amp; hooks guide <span>↗</span>
          </a>
        </div>

        <div className="terminal-window" data-reveal>
          <div className="terminal-chrome">
            <div>
              <i />
              <i />
              <i />
            </div>
            <div className="terminal-tabs" role="tablist" aria-label="CLI examples">
              {modes.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={modeIndex === idx}
                  className={modeIndex === idx ? "active" : ""}
                  onClick={() => {
                    setModeIndex(idx);
                    setStepIndex(item.steps.length - 1);
                  }}
                >
                  <Terminal size={12} /> {item.label}
                </button>
              ))}
            </div>
            <small>zsh</small>
          </div>

          <div className="terminal-body">
            <p className="terminal-command">
              <span>$</span> {mode.command}
            </p>
            <p className="terminal-muted">{mode.subtitle}</p>

            {mode.steps.map((step, idx) => {
              const selected = safeStepIndex === idx;
              return (
                <button
                  type="button"
                  className={`hook-row ${selected ? "is-selected" : ""}`}
                  key={step.event}
                  onClick={() => setStepIndex(idx)}
                >
                  <time>{step.time}</time>
                  <span className={`hook-pill ${step.badge}`}>{step.event}</span>
                  <span className="hook-detail">{step.detail}</span>
                </button>
              );
            })}

            <div className="terminal-prompt">
              <span>❯</span> <b>_</b>
              <small>
                ELAPSED · {currentStep.timer} · CLICK ANY STEP
              </small>
            </div>
          </div>

          <div className="terminal-footer" aria-live="polite">
            <KuroAvatar mood={currentStep.mood} size={24} />
            <span>{currentStep.notchNote}</span>
            <code className="terminal-timer">{currentStep.timer}</code>
            <i className="live-dot" />
          </div>
        </div>
      </div>
    </section>
  );
}
