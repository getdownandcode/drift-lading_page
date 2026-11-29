import { Cpu, EyeOff, MemoryStick, Monitor, ShieldCheck } from "lucide-react";

const specs = [{ icon: Cpu, value: "< 0.5%", label: "idle CPU target" }, { icon: MemoryStick, value: "< 60 MB", label: "memory target" }, { icon: Monitor, value: "2 shapes", label: "notch & floating pill" }, { icon: ShieldCheck, value: "Local first", label: "your process list stays yours" }];

export default function CraftChapter() {
  return <section className="chapter craft-chapter" id="craft"><div className="chapter-inner craft-layout">
    <div data-reveal><p className="eyebrow">05 / NATIVE CRAFT & PRIVACY</p><h2>At home on your Mac.<br /><em>Quiet by design.</em></h2><p>Built around macOS power management. No telemetry from the app, no cloud watch list, no busywork when idle.</p><div className="privacy-note"><EyeOff size={17} /><span><b>Your Mac’s activity stays on your Mac.</b><small>Drift doesn’t send process names or app activity to a server.</small></span></div></div>
    <div className="spec-sheet" data-reveal><div className="spec-heading"><span>DRIFT / TECHNICAL NOTES</span><span>REV. 01</span></div>{specs.map(({ icon: Icon, value, label }, index) => <div className="spec-row" key={label}><span className="spec-num">0{index + 1}</span><Icon size={19} /><strong>{value}</strong><span>{label}</span></div>)}<div className="hardware-sketch"><div className="sketch-notch" /><div className="sketch-caption">NOTCHED DISPLAY</div><div className="sketch-pill"><i /> floating pill · non-notched</div></div><p className="spec-foot">macOS 14+ · Apple silicon + Intel · native SwiftUI</p></div>
  </div></section>;
}
