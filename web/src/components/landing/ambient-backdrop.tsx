"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

interface AmbientStage {
  id: string;
  image: string;
  position: string;
}

const AMBIENT_STAGES: readonly AmbientStage[] = [
  { id: "top", image: "/figma/gradient-primary.webp", position: "50% 42%" },
  { id: "sleep-trap", image: "/figma/sections/grad-2.webp", position: "32% 52%" },
  { id: "engine", image: "/figma/sections/grad-2.webp", position: "64% 46%" },
  { id: "cli", image: "/figma/sections/grad-3.webp", position: "38% 52%" },
  { id: "craft", image: "/figma/sections/grad-5.webp", position: "44% 50%" },
  { id: "pricing", image: "/figma/sections/grad-6.webp", position: "66% 64%" },
] as const;

export default function AmbientBackdrop() {
  const layerRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let anchors: number[] = [];
    const lastOpacity = new Array<number>(AMBIENT_STAGES.length).fill(-1);

    const measureAnchors = () => {
      anchors = AMBIENT_STAGES.map((stage, idx) => {
        const el = document.getElementById(stage.id);
        if (!el) return idx * window.innerHeight;
        if (idx === 0) {
          return el.offsetTop + Math.min(el.offsetHeight * 0.32, 300);
        }
        return el.offsetTop + Math.min(el.offsetHeight * 0.28, 240);
      });
    };

    const applyBlend = () => {
      if (anchors.length === 0) measureAnchors();
      const focusY = window.scrollY + window.innerHeight * 0.42;
      const last = AMBIENT_STAGES.length - 1;
      const weights = new Array<number>(AMBIENT_STAGES.length).fill(0);

      if (focusY <= anchors[0]) {
        weights[0] = 1;
      } else if (focusY >= anchors[last]) {
        weights[last] = 1;
      } else {
        for (let i = 0; i < last; i += 1) {
          const a = anchors[i];
          const b = anchors[i + 1];
          if (focusY >= a && focusY <= b) {
            const raw = b > a ? (focusY - a) / (b - a) : 1;
            const t = raw * raw * (3 - 2 * raw);
            weights[i] = 1 - t;
            weights[i + 1] = t;
            break;
          }
        }
      }

      layerRefs.current.forEach((el, idx) => {
        if (!el) return;
        const opacity = weights[idx] <= 0.003 ? 0 : weights[idx];
        if (Math.abs(opacity - lastOpacity[idx]) < 0.002) return;
        lastOpacity[idx] = opacity;
        el.style.opacity = opacity === 0 ? "0" : opacity.toFixed(3);
        el.style.visibility = opacity === 0 ? "hidden" : "visible";
      });
    };

    measureAnchors();
    applyBlend();

    const trigger = ScrollTrigger.create({
      start: 0,
      end: "max",
      invalidateOnRefresh: true,
      onUpdate: applyBlend,
      onRefresh: () => {
        measureAnchors();
        applyBlend();
      },
    });

    const handleResize = () => {
      measureAnchors();
      applyBlend();
    };
    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      window.removeEventListener("resize", handleResize);
      trigger.kill();
    };
  }, []);

  return (
    <div className="ambient-backdrop-stack" aria-hidden="true">
      {AMBIENT_STAGES.map((stage, idx) => (
        <div
          key={stage.id}
          ref={(node) => {
            layerRefs.current[idx] = node;
          }}
          className="ambient-grad-layer"
          style={{
            backgroundImage: `url("${stage.image}")`,
            backgroundPosition: stage.position,
            opacity: idx === 0 ? 1 : 0,
            visibility: idx === 0 ? "visible" : "hidden",
          }}
        />
      ))}
    </div>
  );
}
