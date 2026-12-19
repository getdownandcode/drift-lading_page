"use client";

import { useState } from "react";
import { KuroAvatar } from "./kuro-avatar";
import { KURO_MOODS, type KuroMoodKey } from "./kuro-moods";
import { SpotlightCard } from "./primitives";

const rules = [
  { key: "apps", title: "Selected apps" },
  { key: "regex", title: "Running builds" },
  { key: "downloads", title: "Active downloads" },
  { key: "cpu", title: "Heavy CPU" },
  { key: "battery", title: "Stop under 20% battery" },
] as const;

type RuleKey = (typeof rules)[number]["key"];

export default function WatchEngine() {
  const [enabled, setEnabled] = useState<RuleKey[]>(rules.map(({ key }) => key));
  const [cpuAdopted, setCpuAdopted] = useState(false);
  const [cpuDismissed, setCpuDismissed] = useState(false);
  const [lowBattery, setLowBattery] = useState(false);
  const [failedJobs, setFailedJobs] = useState<string[]>([]);

  const batteryGuardTriggered = lowBattery && enabled.includes("battery");
  const watchingCount =
    enabled.filter((key) => key !== "battery" && key !== "cpu").length + Number(cpuAdopted);
  const isHoldingSleep = !batteryGuardTriggered && watchingCount > 0;
  const showCpuSuggestion = enabled.includes("cpu") && !cpuAdopted && !cpuDismissed;

  let mood: KuroMoodKey = "sleepy";
  if (batteryGuardTriggered) {
    mood = "worried";
  } else if (failedJobs.length > 0) {
    mood = "panic";
  } else if (isHoldingSleep) {
    mood = "focused";
  } else if (showCpuSuggestion) {
    mood = "alert";
  }

  function toggleRule(key: RuleKey, checked: boolean) {
    setEnabled((current) => (checked ? [...current, key] : current.filter((item) => item !== key)));
    if (key === "cpu") {
      setCpuAdopted(false);
      setCpuDismissed(false);
    }
  }

  function triggerFailure() {
    setFailedJobs((current) => {
      const nextJob = ["vite build", "cargo test"].find((job) => !current.includes(job));
      return nextJob ? [...current, nextJob] : current;
    });
  }

  const notchLabel = batteryGuardTriggered
    ? "Battery low · Sleeping"
    : isHoldingSleep
      ? `Watching ${watchingCount} ${watchingCount === 1 ? "job" : "jobs"}`
      : "Idle";

  return (
    <section className="chapter engine-chapter" id="engine" aria-labelledby="engine-heading">
      <div className="wrap">
        <SpotlightCard className="engine-console">
          <div className="engine-head-row">
            <div className="section-head">
              <h2 id="engine-heading">Awake for work, never by accident.</h2>
              <p>See when Drift keeps your Mac awake.</p>
            </div>
            <div className="sim-triggers">
              <button type="button" aria-pressed={lowBattery} onClick={() => setLowBattery((value) => !value)}>
                Low battery
              </button>
              <button type="button" onClick={triggerFailure} disabled={failedJobs.length === 2}>
                Failed build
              </button>
            </div>
          </div>

          <div className="sim-content">
            <div className="sim-rules">
              {rules.map(({ key, title }) => (
                <label className="rule-row" key={key}>
                  <span>{title}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={enabled.includes(key)}
                    onChange={(event) => toggleRule(key, event.currentTarget.checked)}
                  />
                  <span className="toggle-track" aria-hidden="true" />
                </label>
              ))}
            </div>

            <div className="notch-terminal">
              <div className="sim-notch" style={{ borderColor: `${KURO_MOODS[mood].rim}44` }}>
                <KuroAvatar mood={mood} size={22} />
                <span>{notchLabel}</span>
              </div>

              <div className="sim-banner-stack" aria-live="polite">
                {batteryGuardTriggered && (
                  <div className="sim-banner is-worried">
                    <strong>Battery at 18%</strong>
                    <button type="button" onClick={() => setLowBattery(false)}>
                      Plug in
                    </button>
                  </div>
                )}

                {failedJobs.map((job) => (
                  <div className="sim-banner is-failed" key={job}>
                    <strong>{job} failed</strong>
                    <button
                      type="button"
                      onClick={() => setFailedJobs((list) => list.filter((item) => item !== job))}
                      aria-label={`Dismiss ${job} failure`}
                    >
                      Dismiss
                    </button>
                  </div>
                ))}

                {showCpuSuggestion && (
                  <div className="sim-banner is-suggestion">
                    <div>
                      <strong>High CPU · cargo</strong>
                      <small>Above 60% for a minute</small>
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

              <p className="sim-status" role="status">
                {isHoldingSleep ? "Keeping Mac awake" : "Safe to sleep"}
              </p>
            </div>
          </div>
        </SpotlightCard>
      </div>
    </section>
  );
}
