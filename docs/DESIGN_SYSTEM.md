# Drift Website — Design System ("Space Black Obsidian")

## 1. Anti-Slop Creative Principles
- **No Generic SaaS Clichés:** Zero purple-pink gradient blobs, zero floating abstract 3D torus knots, zero uniform 3-column icon-box filler grids, and zero heavy multi-surface color flips.
- **Hardware-First Craft:** Every visual asset is rooted in real macOS mechanics—machined Space Black aluminum bezel geometry, pure `#000000` notch fusion, `pmset -g assertions` output, real Claude Code hook timelines, SVG hardware telemetry graphs, and Kuro's 6 mood states (`Sleepy`, `Focused`, `Alert`, `Cheering`, `Panic`, `Worried`).
- **Unified Obsidian Stage with Atmospheric Rim Lighting:** Instead of abrupt light/dark page flips, the entire landing narrative sits on a continuous **Space Black Obsidian** void (`#060709`). Each scroll act shifts subtle **studio rim lighting**, status accents, and hardware highlights across Mint, Vermilion, Cobalt, Emerald, and Amber.
- **Navbar-Free Continuous Narrative:** The landing route (`/`) removes traditional top marketing navbar links so visitors enter straight into the 3D hardware stage, accompanied only by a minimal floating brand/account pill header (`.floating-header`), a top scroll-progress hairline, Lenis smooth scroll, and GSAP `ScrollTrigger` orchestration (with `/login`, `/account`, and GitHub Releases linked cleanly from CTAs and the footer).
- **Reduced Motion Compliance:** Always respect `@media (prefers-reduced-motion: reduce)`—disable GSAP scroll-zoom/scrub jumps and infinite loops, falling back to crisp static states and opacity reveals.

---

## 2. Color & Surface Tokens

### Void & Glass Ladder (`web/src/components/landing/landing.css` under `.obsidian-landing`)
- **Void Canvas (Primary Page Background):** `#060709` (`--obs-canvas`)
- **Primary Glass Card / Hardware Stage (`Surface 1`):** `#0C0E13` (`--obs-surface-1`)
- **Elevated Well / Inset Console (`Surface 2`):** `#12161E` (`--obs-surface-2`)
- **Active Glass Control (`Surface 3`):** `#181E28` (`--obs-surface-3`)
- **Machined Hairline Borders:** `rgba(244, 246, 251, 0.08)` (`--obs-hairline`), `rgba(244, 246, 251, 0.16)` interactive (`--obs-hairline-interactive`), `rgba(78, 225, 184, 0.36)` mint accent (`--obs-hairline-accent`)
- **Physical Notch Fill:** `#000000` (fused cleanly into display top bezel)

### Ink Hierarchy
- **Primary Ink:** `#F4F6FB` (`--obs-ink`)
- **Secondary / Body Copy Ink:** `#9AA4B2` (`--obs-ink-secondary`)
- **Muted / Mono Metadata Ink:** `#636E7B` (`--obs-ink-mono`)

### Studio Rim Accents
- **Mint (`#4EE1B8`) / Phosphor Emerald (`#34D399`):** Active sleep assertions, Focused/Cheering Kuro states, CLI hooks, primary Solo Pro CTA, and progress hairline.
- **Signal Vermilion (`#E05A2B`) / Panic Coral (`#FF6170`):** Sleep-trap idle interruption / blunt overnight lock warnings and failed job banners.
- **Cobalt Sky (`#6C9CFF` / `#2563EB`):** CPU spike suggestion banners, hardware craft metrics, and Solo Pro `BorderBeam` secondary gradient stop.
- **Amber (`#F59E0B` / `#FC943D`):** Low-battery guard (`<20%`), waiting hooks, and Founder's Pack spotlight accent.

---

## 3. Typography & Tokens

- **Shared corner geometry:** `--radius-control: 999px` for pill buttons and segmented controls, `--radius-card: 24px` for outer cards and checkout, and `--radius-inset: 16px` for nested surfaces. Keep the MacBook bezel and physical notch geometry independent of these UI tokens.

- **Display Font (`--font-display`):** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`) with tight `-0.038em` tracking for headlines, paired with editorial italic serif (`Georgia`) `<em>` accents.
- **UI / Body Font (`--font-ui`):** `Inter` / `-apple-system, BlinkMacSystemFont, "SF Pro Text"` (`1.6`–`1.65` line height).
- **Mono Font (`--font-mono`):** `JetBrains Mono` / `ui-monospace` with `font-variant-numeric: tabular-nums` for elapsed timers, `pmset` output, telemetry scales, pricing figures, and CLI commands.

---

## 4. Hardware Primitives, 3D Stage & SVG Telemetry

- **Interactive Primitives (`web/src/components/landing/primitives.tsx`):**
  - `SpotlightCard({ children, className, accentColor })`: Pointer-tracking radial spotlight surface layered over `#0C0E13` / `#12161E` glass with `rgba(244, 246, 251, 0.08)` hairline edges via `--mx`/`--my` CSS variables.
  - `BorderBeam({ colorFrom, colorTo, duration })`: GPU-composited traveling conic light beam masked to a 1px ring for primary focal highlights (e.g., Solo Pro `#4EE1B8` → `#6C9CFF`, `8s`; collapses cleanly under reduced motion).
  - `TracingBeam`, `AnimatedBeam`, `NumberTicker`, `LightRays`: Supporting scroll-rail, hook-signal pulse, tabular-nums readout, and ambient spotlight cone primitives.
- **Scroll-Zoom 3D MacBook Pro (`DeviceScene` via React Three Fiber + Drei):**
  - Space Black aluminum unibody shell (`RoundedBox` lid, keyboard deck, Force Touch trackpad) with a live `CanvasTexture` Retina display, `#000000` fused notch, and dynamic Kuro mood point-light reflection.
  - Combines pointer-tilt responsiveness with GSAP scroll-zoom choreography into the narrative, degrading cleanly to `HardwareFallback` when WebGL is unavailable or reduced motion is enabled.
- **SVG Telemetry Graphs (`web/src/components/landing/types.ts`):**
  - `PowerDrainChart`: Interactive SVG battery/power telemetry contrasting interrupted midnight sleep vs. forgotten manual keep-awake drain vs. Drift's job-scoped release.
  - `CpuSparklineChart`: Live SVG CPU utilization curve visualizing the `>60%` for `60s` detection threshold, watch adoption, and `<20%` battery guard release.
  - `AssertionTimeline`: Live SVG `IOPMAssertion` timeline reflecting active watch rules, CPU adoption, and low-battery guard state.

---

## 5. Six Scroll Acts (Unified Obsidian + Shifting Studio Rim Lighting)

| Act | Chapter | Surface & Hairline | Studio Rim Hue | Hero Visual, Telemetry & Interaction |
|-----|---------|--------------------|----------------|--------------------------------------|
| **01** | **Hero — The Notch Companion** | `#060709` Void + `#0C0E13` HUD | **Mint** (`#4EE1B8`, dynamic per Kuro mood) | Navbar-free entry into **scroll-zoom 3D MacBook Pro** (R3F) tracking pointer tilt; fused `#000000` notch + live **Kuro** mood switcher (`Sleepy`, `Focused`, `Alert`, `Cheering`, `Panic`); direct **Start 14-Day Trial** + **Download `vX.Y.Z`** CTAs. |
| **02** | **The Sleep Trap** | `#060709` Void + `#0C0E13` / `#12161E` Glass | **Signal Vermilion** (`#E05A2B`) → Mint (`#4EE1B8`) | Sticky left stage (`PowerDrainChart` SVG battery telemetry + live `IOPMAssertion` readout) paired with `TracingBeam` and 3 GSAP scroll-synced beats (`The system sleeps`, `The blunt workaround`, `Drift watches the work`). |
| **03** | **The Watch Engine** | `#060709` Void + `#0C0E13` / `#12161E` Glass | **Cobalt Sky** (`#6C9CFF`) + Amber (`#F59E0B`) | Interactive `SpotlightCard` Notch Simulator: toggle `App rules`, `Process match`, `Large downloads`, `CPU suggestion`, and `Battery guard`, trigger `<20%` battery / job failure, and watch stacked `8pt` notch banners, `CpuSparklineChart`, `AssertionTimeline`, and `pmset` status update live. |
| **04** | **Claude Code & CLI** | `#060709` Void + `#0C0E13` / `#12161E` Glass | **Phosphor Emerald** (`#34D399`) | Interactive terminal tabs (`drift run -- claude`, `drift watch --pid`) stepping through `UserPromptSubmit` → `Notification` → `Stop` (and `AttachPID` → `ExitStatus0`) connected via `AnimatedBeam` to live Kuro mood & elapsed timer footer. |
| **05** | **Native Craft & Privacy** | `#060709` Void + `#0C0E13` / `#12161E` Glass | **Cobalt / Precision Blue** (`#6C9CFF`) + Mint (`#4EE1B8`) | Architectural hairline ledger (`craft-ledger`) with `NumberTicker` metrics (`< 0.5%` idle CPU, `< 60 MB` RAM, `2 shapes`, `Local first`), interactive `Notched MacBook Pro` vs. `External / Non-Notched Pill` bezel toggle, and local-only zero-telemetry banner. |
| **06** | **Pricing & Checkout** | Existing continuous obsidian background and glass surfaces | Existing Cobalt / Precision Blue accents | Two equal rounded cards for **Solo Pro** (`₹999` / `$14.99`) and **Founder's Pack** (`₹1,699` / `$19.99`), pill `INR` / `USD` switcher, full-width pill purchase buttons, shared Razorpay checkout modal, and collapsed FAQ accordion. Downloads stay in the hero and desktop header. |

---

## 6. Auth, Account & Isolated Admin Consistency

- **Clerk Auth (`/login`, `/sign-up`) & User Portal (`/account`):** Inherits the dark obsidian palette (`#080A0F` / `#10151B` glass panels, `#F4F6FB` ink, `#4EE1B8` Mint primary actions, `rgba(255,255,255,0.16)` hairlines) configured via `clerkAppearance` in `web/src/app/layout.tsx`.
- **Isolated Admin Portal (`/admin`):** Zero links from public navigation or `/account`; matches dark carbon panels (`#080A0F` / `#0D1117` / `#10151B`) with semantic Cobalt/Mint/Amber metrics and fails closed (`404` SSR, `403` Go API) for non-admins.
