"use client";

import { useState } from "react";
import { ArrowDownToLine, Battery, Braces, Cpu, Laptop } from "lucide-react";

const rules = [
  { key: "apps", icon: Laptop, title: "App rules", description: "Keep selected apps awake" },
  { key: "regex", icon: Braces, title: "Process match", description: "Watch build and render jobs" },
  { key: "downloads", icon: ArrowDownToLine, title: "Large downloads", description: "Stay awake while bytes move" },
  { key: "cpu", icon: Cpu, title: "CPU suggestion", description: "Suggest above 60% for 60s" },
  { key: "battery", icon: Battery, title: "Battery guard", description: "Stop below 20% battery" },
] as const;

export default function WatchEngine() {
  const [enabled, setEnabled] = useState<string[]>(["apps", "regex", "downloads"]);
  const isWatching = enabled.some((rule) => ["apps", "regex", "downloads", "cpu"].includes(rule));
  const state = isWatching ? "Watching jobs" : enabled.includes("battery") ? "Battery guard ready" : "Ready when you are";
  function toggle(key: string) { setEnabled((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]); }
  return <section className="chapter engine-chapter" id="engine"><div className="chapter-inner engine-layout">
    <div className="engine-copy" data-reveal><p className="eyebrow">03 / THE WATCH ENGINE</p><h2>Awake for work.<br /><em>Never by accident.</em></h2><p>Build a watch profile that responds to real jobs. Try the switches and see the notch react.</p><div className="engine-legend"><span><i className="legend-mint" /> Watching</span><span><i className="legend-blue" /> Suggestion</span></div></div>
    <div className="simulator" data-reveal><div className="sim-top"><span><span className="live-dot" /> DRIFT WATCH ENGINE</span><span>PROFILE / DEV WORK</span></div>
      <div className="sim-content"><div className="sim-rules">{rules.map(({ key, icon: Icon, title, description }) => <label className="rule-row" key={key}><span className="rule-icon"><Icon size={17} /></span><span className="rule-text"><b>{title}</b><small>{description}</small></span><input type="checkbox" checked={enabled.includes(key)} onChange={() => toggle(key)} aria-label={title} /><span className="toggle-track" /></label>)}</div>
        <div className="notch-terminal"><div className="sim-notch"><span className="kuro-face">{isWatching ? "◡" : "·"}</span><span>{isWatching ? "Focused" : "Sleepy"}<i /></span></div><div className="pmset"><div><span>POWER ASSERTION</span><b className={isWatching ? "state-active" : "state-idle"}>{isWatching ? "ACTIVE" : "IDLE"}</b></div><code>pmset -g assertions</code><p>{isWatching ? "Drift is holding the system awake for watched work." : enabled.includes("battery") ? "No watched jobs. Battery guard is ready." : "No watched jobs. Your Mac can rest."}</p></div></div>
      </div><div className="sim-bottom"><span>{state}</span><span>LOCAL RULES · PRIVATE BY DESIGN</span></div>
    </div>
  </div></section>;
}
