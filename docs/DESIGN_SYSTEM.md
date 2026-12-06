# Drift Website — Design System ("Hardware Editorial Chapters")

## 1. Anti-Slop Creative Principles
- **No generic SaaS clichés:** Zero purple-pink gradient blobs, zero floating 3D abstract torus knots, zero uniform 3-column icon-box filler grids.
- **Hardware-First Craft:** Every visual asset is rooted in real macOS mechanics—machined aluminum bezel geometry, pure `#000000` notch fusion, `pmset -g assertions` output, real Claude Code hook timelines, and Kuro's actual 8 mood states.
- **Per-Scroll Chapter Transitions:** Each section owns a distinct surface, ink palette, accent hue, and layout cadence so scrolling feels like turning chapters in a hardware lookbook.
- **Reduced Motion Compliance:** Always respect `@media (prefers-reduced-motion: reduce)`—disable GSAP pin/scrub jumps and fall back to crisp opacity reveals.

---

## 2. Typography & Tokens

- **Display Font:** `Plus Jakarta Sans` / `Space Grotesk` (tight `-0.035em` tracking for headlines).
- **Body Font:** `Inter` / `-apple-system, BlinkMacSystemFont, "SF Pro Text"` (`1.6` line height, crisp readability).
- **Mono Font:** `JetBrains Mono` / `ui-monospace` (`tabular-nums` for timers, `pmset` output, pricing, and CLI commands).

---

## 3. Six Scroll Chapters (Palette & Interactive Components)

| # | Chapter | Background | Primary Ink | Accent | Hero Visual / Motion |
|---|---------|-----------|-------------|--------|----------------------|
| 1 | **Hero — The Notch Companion** | `#050608` (Obsidian) | `#F4F6FB` | `#4EE1B8` (Mint) | **3D WebGL MacBook Pro** (React Three Fiber) tracking pointer tilt; glowing screen displays live interactive **Notch + Kuro** mood pills (`Sleepy`, `Focused`, `Alert`, `Cheering`, `Panic`); direct **Download DMG (`vX.Y.Z`)** + **Get Drift Pro** CTAs. |
| 2 | **The Sleep Trap** | `#F4F1EA` (Warm Daylight Paper) | `#111318` | `#E05A2B` (Signal Vermilion) | Editorial split story: GSAP-pinned scroll comparison contrasting a stalled midnight render vs. forgotten Amphetamine toggle vs. Drift's job-scoped `IOPMAssertion` release grace. |
| 3 | **The Watch Engine** | `#0B111E` (Midnight Studio Slate) | `#EDF2FF` | `#6C9CFF` (Cobalt Sky) | Interactive macOS Notch Simulator: toggle `App Rules`, `Process Regex`, `CPU >60% Suggestion`, `Download Heuristic`, and `Battery <20% Guard` and watch stacked notch popups + live `pmset` readout update. |
| 4 | **Claude Code & CLI** | `#07130F` (Phosphor Terminal) | `#E9FFF6` | `#34D399` (Phosphor Emerald) | Scrollytelling terminal (`drift run`, `drift watch --pid`, `claude-code` `UserPromptSubmit` / `Notification` / `Stop` hooks) paired with a live notch mood & elapsed timer preview. |
| 5 | **Native Craft & Privacy** | `#ECEFF3` (Soft Silver Pearl) | `#0F141E` | `#2563EB` (Clean Precision Blue) | Architectural hardware spec sheet: `< 0.5%` idle CPU, `< 60 MB` RAM, Apple Silicon + Intel universal binary, notched vs. floating pill geometry preview, local-only privacy promise. |
| 6 | **Pricing, Trial & Checkout** | `#080A0F` (Deep Carbon) | `#F4F6FB` | `#4EE1B8` + `#F59E0B` | **Free Core + 14-Day Trial** (`₹0` / `$0`) + **Solo Pro — One-Time (`₹999` launch / `₹1,999` regular · `$14.99` launch / `$24` regular)** + **Founder's Pack — Pro + Kuro Skin DLC (`₹1,699` / `$19.99` once)**, instant `INR ₹` / `USD $` switcher, live discount code validator, Razorpay Order Checkout modal, FAQ accordion, and minimal footer. |
