# Drift Web Platform, Go Backend & Admin Portal — Architecture & Design

See full cross-repo specification in `/Users/amarkp/Desktop/nodo/docs/superpowers/specs/2026-11-29-drift-web-auth-release-design.md`.

## Folder Layout (`/Users/amarkp/Desktop/landing page`)
- `web/` — Next.js App Router (TypeScript, Tailwind CSS v4, React Three Fiber 3D MacBook/Notch showcase, GSAP ScrollTrigger + Lenis, Better Auth server/client with `admin` + `jwt` plugins, Drizzle PG client, GA4)
- `backend/` — Go (`chi`, `pgx/v5`, `golang-jwt/jwt/v5`, `MicahParks/keyfunc/v3`) high-speed API server for entitlements, device sync, Razorpay checkout/webhooks, `trial_users -> pro_subscriptions` atomic transitions, license & discount generation/tracking, GitHub Releases sync, and GA4 Measurement Protocol
- `db/migrations/` — Authoritative PostgreSQL schema (Better Auth tables + separated `trial_users`, `pro_subscriptions`, `subscription_transitions`, `devices`, `license_keys`, `license_redemptions`, `discounts`, `discount_redemptions`, `analytics_events`, `github_releases_cache`)
- `docker-compose.yml` — Local PostgreSQL 16 service + environment bootstrap
