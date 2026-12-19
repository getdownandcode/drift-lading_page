"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { PowerDrainChart } from "./charts/power-drain-chart";
import { SpotlightCard, TracingBeam } from "./primitives";
import { type SleepStageId } from "./types";

gsap.registerPlugin(ScrollTrigger);

interface SleepStage {
  id: SleepStageId;
  className: string;
  title: string;
  accent: string;
}

const stages: readonly SleepStage[] = [
  {
    id: "sleep",
    className: "story-dim",
    title: "macOS sleeps mid-job",
    accent: "#9AA4B2",
  },
  {
    id: "toggle",
    className: "story-toggle",
    title: "Manual toggles drain battery",
    accent: "#E5A93C",
  },
  {
    id: "drift",
    className: "story-drift",
    title: "Drift stops when work ends",
    accent: "#5AB9FC",
  },
];

export default function SleepTrap() {
  const sectionRef = useRef<HTMLElement>(null);
  const beatsRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLSpanElement>(null);
  const activeIndexRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualOverride, setManualOverride] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || manualOverride) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      activeIndexRef.current = 2;
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = "scaleY(1)";
      }
      return;
    }

    const triggerTarget = beatsRef.current ?? el;
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: triggerTarget,
        start: "top 68%",
        end: "bottom 42%",
        onUpdate: (self) => {
          if (progressBarRef.current) {
            progressBarRef.current.style.transform = `scaleY(${Math.max(0.06, self.progress)})`;
          }
          const next = Math.min(2, Math.floor(self.progress * 3));
          if (next !== activeIndexRef.current) {
            activeIndexRef.current = next;
            setActiveIndex(next);
          }
        },
      });
    }, el);

    return () => {
      ctx.revert();
    };
  }, [manualOverride]);

  const active = stages[activeIndex];

  function selectStage(index: number) {
    setManualOverride(true);
    activeIndexRef.current = index;
    setActiveIndex(index);
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = `scaleY(${(index + 1) / stages.length})`;
    }
  }

  function selectStageById(stageId: SleepStageId) {
    const index = stages.findIndex((stage) => stage.id === stageId);
    if (index >= 0) selectStage(index);
  }

  return (
    <section className="chapter sleep-chapter" id="sleep-trap">
      <div className="wrap sleep-split">
        <div className="sleep-sticky-stage">
          <div className="section-head">
            <h2>One closed lid stops your work.</h2>
            <p>Drift keeps your Mac awake only while the job runs.</p>
          </div>

          <PowerDrainChart activeStage={active.id} onSelectStage={selectStageById} />
        </div>

        <div ref={beatsRef} className="sleep-beats-wrap">
          <TracingBeam railRef={progressBarRef} />
          <SpotlightCard className="sleep-beats-card">
            <div className="sleep-beats">
              {stages.map((stage, index) => {
                const isSelected = activeIndex === index;
                return (
                  <button
                    type="button"
                    key={stage.id}
                    className={`sleep-editorial-beat ${stage.className} ${isSelected ? "is-active" : ""}`}
                    style={{ "--beat-accent": stage.accent } as CSSProperties}
                    onClick={() => selectStage(index)}
                    aria-pressed={isSelected}
                  >
                    <h3>{stage.title}</h3>
                  </button>
                );
              })}
            </div>
          </SpotlightCard>
        </div>
      </div>
    </section>
  );
}
