"use client";

import { useState } from "react";
import { AlertTriangle, ArrowDownToLine, Battery, Braces, Cpu, Laptop, X } from "lucide-react";
import { KuroAvatar } from "./kuro-avatar";
import { KURO_MOODS, type KuroMoodKey } from "./kuro-moods";

const rules = [
  { key: "apps", icon: Laptop, title: "App rules", description: "Keep selected apps awake (Xcode, Docker)" },
  { key: "regex", icon: Braces, title: "Process match", description: "Watch build and render processes" },
  { key: "downloads", icon: ArrowDownToLine, title: "Large downloads", description: "Stay awake while bytes stream" },
  { key: "cpu", icon: Cpu, title: "CPU suggestion", description: "Prompt when a job holds >60% for 60s" },
  { key: "battery", icon: Battery, title: "Battery guard", description: "Release sleep lock below 20% battery" },
] as const;

export default function WatchEngine() {
  const [enabled, setEnabled] = useState<string[]>(["apps", "regex", "downloads", "cpu"]);
  const [cpuAdopted, setCpuAdopted] = useState(false);
  const [cpuDismissed, setCpuDismissed] = useState(false);
  const [lowBattery, setLowBattery] = useState(false);
  const [failedJobs, setFailedJobs] = useState<string[]>([]);

  const batteryGuardTriggered = lowBattery && enabled.includes("battery");
  const watchingCount =
    (["apps", "regex", "downloads"].filter((k) => enabled.includes(k)).length) + (cpuAdopted ? 1 : 0);
  const isHoldingSleep = !batteryGuardTriggered && watchingCount > 0;

  let mood: KuroMoodKey = "sleepy";
  if (batteryGuardTriggered) {
    mood = "worried";
  } else if (failedJobs.length > 0) {
    mood = "panic";
  } else if (enabled.includes("cpu") && !cpuAdopted && !cpuDismissed) {
    mood = isHoldingSleep ? "focused" : "alert";
  } else if (isHoldingSleep) {
    mood = "focused";
  }

  const showCpuSuggestion = enabled.includes("cpu") && !cpuAdopted && !cpuDismissed;
  const moodCfg = KURO_MOODS[mood];

  function toggleRule(key: string) {
    setEnabled((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
      if (key === "cpu" && next.includes("cpu")) {
        setCpuDismissed(false);
      }
      if (key === "cpu" && !next.includes("cpu")) {
        setCpuAdopted(false);
      }
      return next;
    });
  }

  function triggerFailure() {
    setFailedJobs((prev) =>
      prev.includes("vite build") ? (prev.includes("cargo test") ? prev : [...prev, "cargo test"]) : [...prev, "vite build"],
    );
  }

  return (
    <section className="chapter engine-chapter" id="engine">
      <div className="chapter-inner engine-layout">
        <div className="engine-copy" data-reveal>
          <p className="eyebrow">03 / THE WATCH ENGINE</p>
          <h2>
            Awake for work.
            <br />
            <em>Never by accident.</em>
          </h2>
          <p>
            Combine app rules, process patterns, download checks, and battery safety. Toggle rules or simulate spikes to watch Drift’s stacked notch banners react live.
          </p>
          <div className="engine-legend">
            <span>
              <i className="legend-mint" /> Watching
            </span>
            <span>
              <i className="legend-blue" /> CPU Suggestion
            </span>
            <span>
              <i className="legend-amber" /> Stacked Guard
            </span>
          </div>
        </div>

        <div className="simulator" data-reveal>
          <div className="sim-top">
            <span>
              <span className="live-dot" style={{ background: moodCfg.rim }} /> DRIFT WATCH ENGINE
            </span>
            <div className="sim-triggers">
              <button
                type="button"
                className={lowBattery ? "active" : ""}
                onClick={() => setLowBattery((v) => !v)}
              >
                {lowBattery ? "Battery 18%" : "Test <20% Battery"}
              </button>
              <button type="button" onClick={triggerFailure}>
                Simulate Failure
              </button>
            </div>
          </div>

          <div className="sim-content">
            <div className="sim-rules">
              {rules.map(({ key, icon: Icon, title, description }) => (
                <label className="rule-row" key={key}>
                  <span className="rule-icon">
                    <Icon size={17} />
                  </span>
                  <span className="rule-text">
                    <b>{title}</b>
                    <small>{description}</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={enabled.includes(key)}
                    onChange={() => toggleRule(key)}
                    aria-label={title}
                  />
                  <span className="toggle-track" />
                </label>
              ))}
            </div>

            <div className="notch-terminal">
              {/* Primary anchored notch pill */}
              <div className="sim-notch" style={{ borderColor: `${moodCfg.rim}44` }}>
                <KuroAvatar mood={mood} size={22} />
                <span>
                  {batteryGuardTriggered
                    ? "Battery 18% · Guarded"
                    : isHoldingSleep
                    ? `Watching ${watchingCount} ${watchingCount === 1 ? "job" : "jobs"}`
                    : "Sleepy · Ready"}
                </span>
                <i style={{ background: moodCfg.rim }} />
              </div>

              {/* Phase A vertical 8px-gap stacked popup banners */}
              <div className="sim-banner-stack" aria-live="polite">
                {batteryGuardTriggered && (
                  <div className="sim-banner is-worried">
                    <div>
                      <strong>Battery guard active (18%)</strong>
                      <small>Releasing sleep lock to protect charge</small>
                    </div>
                    <button type="button" onClick={() => setLowBattery(false)}>
                      Plug in
                    </button>
                  </div>
                )}

                {failedJobs.map((job) => (
                  <div className="sim-banner is-failed" key={job}>
                    <div>
                      <strong>
                        <AlertTriangle size={12} /> {job} failed
                      </strong>
                      <small>Exited with status 1</small>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFailedJobs((list) => list.filter((item) => item !== job))}
                      aria-label={`Dismiss ${job} failure`}
                    >
                      Dismiss <X size={11} />
                    </button>
                  </div>
                ))}

                {showCpuSuggestion && (
                  <div className="sim-banner is-suggestion">
                    <div>
                      <strong>High CPU (74%) · cargo</strong>
                      <small>Running &gt;60s · Watch this process?</small>
                    </div>
                    <div className="sim-banner-actions">
                      <button type="button" className="accept" onClick={() => setCpuAdopted(true)}>
                        Watch
                      </button>
                      <button type="button" onClick={() => setCpuDismissed(true)}>
                        Ignore
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pmset">
                <div>
                  <span>PMSET ASSERTION</span>
                  <b className={isHoldingSleep ? "state-active" : "state-idle"}>
                    {isHoldingSleep ? "ACTIVE (1)" : "IDLE (0)"}
                  </b>
                </div>
                <code>
                  {isHoldingSleep
                    ? `PreventUserIdleSystemSleep = 1 · ${watchingCount} rule${watchingCount === 1 ? "" : "s"}`
                    : "PreventUserIdleSystemSleep = 0 · Sleep permitted"}
                </code>
                <p>
                  {batteryGuardTriggered
                    ? "Battery dropped below 20%. Drift released its assertion so your Mac doesn’t drain dead."
                    : isHoldingSleep
                    ? "Drift holds an isolated power assertion only until your watched jobs finish."
                    : "No active rules matched. Your Mac is free to sleep normally."}
                </p>
              </div>
            </div>
          </div>

          <div className="sim-bottom">
            <span>{isHoldingSleep ? `Watching ${watchingCount} active source${watchingCount === 1 ? "" : "s"}` : moodCfg.captionTitle}</span>
            <span>8PT VERTICAL STACK · CLICK-THROUGH GAPS</span>
          </div>
        </div>
      </div>
    </section>
  );
}
