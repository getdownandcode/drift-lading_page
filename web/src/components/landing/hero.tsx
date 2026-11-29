"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUpRight, Download } from "lucide-react";

const DeviceScene = dynamic(() => import("@/components/landing/device-scene"), { ssr: false, loading: () => <div className="scene-loading" /> });
const moods = ["Sleepy", "Focused", "Alert", "Cheering", "Panic"];
type Release = { version?: string; tag_name?: string; dmg_url?: string };

export default function Hero() {
  const [mood, setMood] = useState(1);
  const [release, setRelease] = useState<Release>({});
  useEffect(() => {
    let active = true;
    void fetch("/api/v1/releases/latest", { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<Release> : null)
      .then((value) => { if (active && value) setRelease(value); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const downloadURL = release.dmg_url ?? "https://github.com/getdownandcode/Nodo/releases/latest";
  const version = release.version ?? release.tag_name;
  return <section className="chapter hero" id="top">
    <div className="hero-copy" data-reveal><p className="eyebrow"><span className="live-dot" /> A little more life in your notch</p>
      <h1>Your Mac can<br /><em>stay in the flow.</em></h1><p className="hero-lede">Drift keeps your Mac awake while the work matters — then lets it rest when the job is done.</p>
      <div className="hero-actions"><a className="button button-mint" href="#pricing">Start your 14-day trial <ArrowUpRight size={17} /></a><a className="button button-quiet" href={downloadURL}><Download size={16} /> Download{version ? ` ${version}` : " for macOS"}</a></div>
      <p className="hero-note">macOS 14+ · Apple silicon & Intel · No account needed to try</p>
    </div>
    <div className="hero-visual" data-reveal><div className="scene-kicker"><span>01 / HARDWARE IN MOTION</span><span>DRIFT · K1</span></div>
      <div className="device-stage"><DeviceScene /><div className="screen-glow" /><div className="notch-demo"><span className="kuro-face">◡</span><span className="notch-status">{moods[mood]} <i /></span></div><div className="scene-caption"><span>LIVE NOTCH PREVIEW</span><strong>Work in progress</strong></div></div>
      <div className="mood-switch" aria-label="Kuro mood switcher">{moods.map((item, index) => <button key={item} className={mood === index ? "selected" : ""} onClick={() => setMood(index)} aria-pressed={mood === index}>{item}</button>)}</div>
    </div>
    <a href="#sleep-trap" className="scroll-cue"><ArrowDown size={14} /> Scroll to see how it works</a><span className="hero-index">01 — 06</span>
  </section>;
}
