import { Moon, Power, Sparkles } from "lucide-react";

export default function SleepTrap() {
  return <section className="chapter sleep-chapter" id="sleep-trap"><div className="chapter-inner sleep-grid">
    <div className="sleep-intro" data-reveal><p className="eyebrow">02 / THE SLEEP TRAP</p><h2>One closed lid.<br /><em>One lost night.</em></h2><p>macOS sleeps when it thinks the work is over. Your render, build, or agent may disagree.</p><span className="chapter-stamp">THE 02:14 AM PROBLEM</span></div>
    <div className="sleep-story" data-reveal>
      <article className="story-row story-dim"><span className="story-number">01</span><div className="story-icon"><Moon size={20} /></div><div><h3>The system sleeps</h3><p>Your display goes dark. So can the job you left running.</p></div><span className="story-state">JOB INTERRUPTED</span></article>
      <article className="story-row story-toggle"><span className="story-number">02</span><div className="story-icon"><Power size={20} /></div><div><h3>The blunt workaround</h3><p>Keep-awake toggles stay on long after you need them.</p></div><span className="story-state">ALL NIGHT</span></article>
      <article className="story-row story-drift"><span className="story-number">03</span><div className="story-icon"><Sparkles size={20} /></div><div><h3>Drift watches the work</h3><p>A job-scoped power assertion ends when the job finishes.</p></div><span className="story-state">RELEASED</span></article>
      <div className="assertion-readout"><span className="pulse" /> <code>PreventUserIdleSystemSleep</code><b>active only while needed</b></div>
    </div>
  </div></section>;
}
