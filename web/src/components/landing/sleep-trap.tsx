"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Moon, Power, Sparkles } from "lucide-react";

gsap.registerPlugin(ScrollTrigger);

const stages = [
  {
    id: "sleep",
    number: "01",
    className: "story-dim",
    icon: Moon,
    title: "The system sleeps",
    description: "Your display goes dark. macOS cuts network sockets and pauses the build or agent you left running.",
    state: "JOB INTERRUPTED",
    time: "02:14 AM",
    assertion: "No assertion held · idle sleep triggered",
    readout: "render exited mid-frame",
  },
  {
    id: "toggle",
    number: "02",
    className: "story-toggle",
    icon: Power,
    title: "The blunt workaround",
    description: "Keep-awake toggles stay on long after the work finishes, draining battery through the night.",
    state: "AWAKE ALL NIGHT",
    time: "06:00 AM",
    assertion: "PreventUserIdleSystemSleep · manual lock",
    readout: "still awake 4h after job ended",
  },
  {
    id: "drift",
    number: "03",
    className: "story-drift",
    icon: Sparkles,
    title: "Drift watches the work",
    description: "A job-scoped IOPMAssertion stays active while processes run, then releases cleanly after a 30s grace window.",
    state: "RELEASED CLEANLY",
    time: "02:18 AM",
    assertion: "PreventUserIdleSystemSleep · pid scoped",
    readout: "released on exit · Mac went back to sleep",
  },
] as const;

export default function SleepTrap() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(2);
  const [manualOverride, setManualOverride] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || manualOverride) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: "top 65%",
      end: "bottom 45%",
      onUpdate: (self) => {
        const next = Math.min(2, Math.floor(self.progress * 3));
        setActiveIndex(next);
      },
    });

    return () => {
      trigger.kill();
    };
  }, [manualOverride]);

  const active = stages[activeIndex];

  return (
    <section ref={sectionRef} className="chapter sleep-chapter" id="sleep-trap">
      <div className="chapter-inner sleep-grid">
        <div className="sleep-intro" data-reveal>
          <p className="eyebrow">02 / THE SLEEP TRAP</p>
          <h2>
            One closed lid.
            <br />
            <em>One lost night.</em>
          </h2>
          <p>
            macOS sleeps when it thinks the work is over. Your render, Xcode archive, or coding agent may disagree.
          </p>
          <span className="chapter-stamp">
            {active.time} · {active.state}
          </span>
        </div>

        <div className="sleep-story" data-reveal>
          {stages.map((stage, index) => {
            const Icon = stage.icon;
            const isSelected = activeIndex === index;
            return (
              <button
                type="button"
                key={stage.id}
                className={`story-row ${stage.className} ${isSelected ? "is-active" : ""}`}
                onClick={() => {
                  setManualOverride(true);
                  setActiveIndex(index);
                }}
                aria-pressed={isSelected}
              >
                <span className="story-number">{stage.number}</span>
                <div className="story-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <h3>{stage.title}</h3>
                  <p>{stage.description}</p>
                </div>
                <span className="story-state">{stage.state}</span>
              </button>
            );
          })}

          <div className="assertion-readout" aria-live="polite">
            <span className={`pulse ${active.id === "toggle" ? "pulse-warn" : active.id === "sleep" ? "pulse-off" : ""}`} />
            <code>{active.assertion}</code>
            <b>{active.readout}</b>
          </div>
        </div>
      </div>
    </section>
  );
}
