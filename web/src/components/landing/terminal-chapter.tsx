import { Terminal } from "lucide-react";

const steps = [["09:41:02", "UserPromptSubmit", "Kuro notices the task", "working"], ["09:41:18", "Notification", "Claude needs your input", "waiting"], ["09:46:51", "Stop", "The agent finished cleanly", "done"]];

export default function TerminalChapter() {
  return <section className="chapter terminal-chapter"><div className="chapter-inner terminal-layout">
    <div className="terminal-copy" data-reveal><p className="eyebrow">04 / CLAUDE CODE & CLI</p><h2>Your agent works.<br /><em>Drift keeps watch.</em></h2><p>Hooks tell Drift when an agent starts, needs you, or is done. The notch follows along.</p><a href="https://github.com/getdownandcode/Nodo#cli" className="text-link">Read the CLI guide <span>↗</span></a></div>
    <div className="terminal-window" data-reveal><div className="terminal-chrome"><div><i /><i /><i /></div><span><Terminal size={13} /> drift · claude session</span><small>zsh</small></div><div className="terminal-body"><p className="terminal-command"><span>$</span> drift run -- claude</p><p className="terminal-muted">Watching Claude Code hooks…</p>{steps.map(([time, event, detail, mood]) => <div className="hook-row" key={event}><time>{time}</time><span className={`hook-pill ${mood}`}>{event}</span><span className="hook-detail">{detail}</span></div>)}<div className="terminal-prompt"><span>❯</span> <b>_</b><small>SESSION COMPLETE · 00:05:49</small></div></div><div className="terminal-footer"><span className="kuro-face">◡</span><span>Kuro is cheering. The Mac can sleep now.</span><i className="live-dot" /></div></div>
  </div></section>;
}
