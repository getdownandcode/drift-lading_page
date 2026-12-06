# Drift Web Platform & Admin Portal — Product Requirements (PRD)

## Overview
A production-grade product website, authentication/subscription platform, Go API backend, and isolated Admin Portal for **Drift** (macOS notch companion app). Built to convert visitors with a tactile, hardware-editorial interactive experience, seamlessly unlock Pro inside the Mac app without manual license keys, and manage trials, subscriptions, discounts, promo keys, analytics, and GitHub releases cleanly.

---

## 1. Public Landing Page (`/`)
- **Design Standard:** Hardware Editorial Chapters (no generic SaaS/AI templates, no filler bento grids, no neon purple slop). Every scroll chapter shifts background color, contrast, typography tone, and interactive illustration cleanly using GSAP ScrollTrigger + Lenis.
- **6 Scroll Chapters:**
  1. **Hero — Deep Obsidian (`#050608`):** Real-time interactive 3D WebGL MacBook Pro (Three.js / React Three Fiber) with physical notch housing live Kuro mood switcher (`Sleepy`, `Focused`, `Alert`, `Cheering`, `Panic`), dynamic GitHub Release download CTA (`Download vX.Y.Z for macOS`), and primary `Start 14-Day Trial` / `Get Drift Pro` CTA.
  2. **The Sleep Trap — Warm Daylight Paper (`#F4F1EA`):** Visual story showing how standard macOS sleep kills builds/renders/AI agents vs. Amphetamine-style toggles left on overnight vs. Drift's job-aware `IOPMAssertion`.
  3. **The Watch Engine — Midnight Studio Slate (`#0B111E`):** Interactive simulator where visitors toggle App Rules, Process Regex, Network Downloads, CPU Suggestions (`>60%` for `60s`), and Battery Guard (`<20%`) and see Kuro + `pmset` status react live.
  4. **Claude Code & CLI — Phosphor Terminal (`#07130F`):** Split scrollytelling view of `drift run`, `drift watch --pid`, and Claude Code hooks (`working` -> `waiting` -> `done`) synced to animated notch/stacked banner previews.
  5. **Native Craft & Privacy — Soft Silver Pearl (`#ECEFF3`):** `< 0.5%` idle CPU, `< 60 MB` RAM, Apple Silicon + Intel, notched & non-notched floating pill showcase, zero Mac telemetry guarantee.
  6. **Pricing & Checkout — Deep Carbon (`#080A0F`):** **Free Core & 14-Day Trial** (`₹0` / `$0` forever: manual keep-awake, 1 watch rule, 1 agent integration, 5-item tray, basic Kuro skin; 14-day full Pro trial with zero card/login), **Solo Pro — One-Time Purchase (`₹999` launch / `₹1,999` regular · `$14.99` launch / `$24` regular, up to 3 Macs)**, and **Founder's Pack — Pro + Kuro Skin DLC (`₹1,699` / `$19.99` once)** with `INR ₹` / `USD $` switcher, promo/discount code validator, and one-time Razorpay Order Checkout trigger.

---

## 2. Keyless Subscription UX & Trial-to-Pro Lifecycle
- **Frictionless Trial:** Users can download the DMG from GitHub Releases directly and start a 14-day trial immediately. On first launch, the Mac app registers an anonymous `device_fingerprint` trial in Postgres `trial_users` (zero PII). Web sign-ups also create a `trial_users` row linked to `user_id`.
- **Keyless Pro Activation:** Instead of copying/pasting license keys:
  1. User signs in with **Clerk** on the website (`/login`, `/sign-up`, supporting Google, Slack, Notion, email/password, username, and phone/SMS).
  2. User subscribes via **Razorpay** (or redeems an admin-issued promo/gift key).
  3. Razorpay webhook atomically transitions `trial_users` (`status = 'converted'`) -> `pro_subscriptions` (`status = 'active'`) and logs the event in `subscription_transitions`.
  4. User clicks **"Sign in with Drift"** inside the Mac app (`drift://auth/callback`) -> Mac exchanges a 1-time code for a revocable `device_token` (max 3 active Macs). Pro unlocks automatically across launches and refreshes with 14-day offline grace.

---

## 3. User Account Portal (`/account`)
- Displays current status (`Trial: X days remaining` or `Pro Active — Plan & Renewal Date`).
- Lists connected Macs (up to `3` slots) with remote **Deactivate Device** action.
- **"Open Drift App"** button triggering `drift://auth/callback` for instant Mac sync.
- **Free Core Fallback:** After the 14-day Pro trial ends, Free Core keeps working forever instead of locking out the app (never interrupting an active job).
- **Upgrade / Legacy Cancel:** Upgrade Free/Trial or Solo Pro (`monthly`/`yearly` legacy) to **Solo Pro** / **Founder's Pack** via one-time Razorpay Order, or cancel legacy auto-renewal cleanly via Razorpay API.
- **Redeem Promo / Team Key:** Optional input for users who received a complimentary/team key from the admin.

---

## 4. Isolated Admin Portal (`/admin`)
- **Strict Separation:** No links on public pages or `/account`. Non-admins receive `404` in middleware/SSR and `403` from Go APIs. Enforces DB/Clerk `role === "admin"` AND `ADMIN_EMAILS` allowlist.
- **Admin Modules:**
  1. **Overview & Analytics (`/admin`):** Total visitors (GA4 integration), DMG downloads, sign-ups, active trials, conversion rate (`trial -> pro`), MRR/ARR (`INR` & `USD`), and transition funnel chart.
  2. **Trial Users (`/admin/trials`):** Dedicated view over `trial_users` (`active`, `expiring_soon`, `expired`, `converted`), search, extend trial, or one-click convert/grant Pro.
  3. **Pro Subscribers (`/admin/subscriptions`):** Dedicated view over `pro_subscriptions` + `subscription_transitions` timeline + active device list + revoke/suspend controls.
  4. **License Key Generator & Tracker (`/admin/licenses`):** Generate single or batch promo/team/enterprise keys (`DRIFT-XXXX-XXXX-XXXX`), track redemption status, linked user, and activated Macs, or disable keys.
  5. **Discounts & Coupons (`/admin/discounts`):** Create percentage or fixed discounts (`INR`/`USD`), set redemption limits & expiry, link optional `razorpay_offer_id`, and track coupon redemptions & revenue attributed.
  6. **GitHub Releases (`/admin/releases`):** Live sync with `github.com/getdownandcode/Nodo/releases` showing published tags, DMG sizes, SHA-256 checksums, download counts, and `appcast.xml` alignment.

---

## 5. GitHub Releases & In-App Updates
- Every pushed release tag (`v*`) on GitHub builds universal `Drift.app` + `.dmg`, publishes the release under **GitHub Releases**, and updates Sparkle `appcast.xml`.
- Website hero & download endpoints resolve the latest GitHub Release automatically.
- Drift Mac app checks GitHub Releases + Sparkle and displays a clear **"Update Available (vX.Y.Z)"** button in the Notch Expanded Panel, Menu Bar, and Settings → About.

---

## 6. Google Analytics (GA4)
- **Website GA4 (`gtag.js`):** Tracks `page_view`, `scroll_chapter_view`, `download_trial_dmg`, `sign_up`, `apply_discount`, `begin_checkout`, and `purchase`.
- **Server-Side GA4 Measurement Protocol (Go):** Fires verified `purchase` events directly from the Razorpay webhook handler so ad-blockers never break revenue attribution.
- **Mac App Privacy:** Zero GA4 or third-party analytics inside the macOS binary.
