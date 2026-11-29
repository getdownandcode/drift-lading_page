# AGENTS.md - Drift Web Platform, Go Backend & Admin Portal

This repository (`/Users/amarkp/Desktop/landing page`) contains the production website, Go backend API, PostgreSQL schema, Better Auth integration, and isolated Admin Portal for **Drift** (paired with the macOS app at `/Users/amarkp/Desktop/nodo`).

Read these before any work, in this order:
1. `docs/PRD.md` - product requirements, scroll chapters, auth, billing, and admin scope
2. `docs/ARCHITECTURE.md` - Next.js BFF + Go backend + Better Auth JWKS + Mac app integration
3. `docs/SCHEMA_AND_API.md` - PostgreSQL tables (`trial_users` vs `pro_subscriptions`), Go REST APIs, and webhooks
4. `docs/DESIGN_SYSTEM.md` - Hardware Editorial Chapters visual spec, 3D scene, and scroll themes
5. `docs/TASKS.md` - phased build order and acceptance criteria
6. `docs/RAZORPAY_AND_GA4.md` - Razorpay plans/webhooks, GA4, and GitHub Releases setup

## Hard Rules
- Work cleanly phase-by-phase from `docs/TASKS.md` and tick checkboxes when verified.
- Never commit secrets, `.env`, Razorpay keys, Better Auth secrets, or GA4 API secrets. Only commit `.env.example`.
- Before claiming any phase is done, run all checks for that stack:
  - Go backend: `cd backend && go test ./... && go vet ./...`
  - Web frontend: `cd web && npm run lint && npm run build`
  - Visual verification: run dev servers and inspect key routes (`/`, `/login`, `/account`, `/admin`) across desktop and mobile viewports.
- **Zero "AI slop" UI:** Follow `docs/DESIGN_SYSTEM.md` strictly. Each scroll chapter has its own distinct color surface, typography rhythm, and purposeful product interaction (no generic purple gradients or filler cards).
- **Strict Table Separation:** Never mix trial state into `pro_subscriptions` or paid state into `trial_users`. Keep `trial_users` and `pro_subscriptions` in separate Postgres tables linked via `converted_from_trial_id` and audited in `subscription_transitions`.
- **Strict Admin Isolation:** Zero links to `/admin` in public navigation or user dashboard. Non-admin requests to `/admin` or `/api/admin/*` must fail closed (`404` for pages, `403` for APIs) using Better Auth `role === "admin"` AND `ADMIN_EMAILS` allowlist checks in both Next.js and Go.
- **Raw-Body Webhook Verification:** Razorpay webhooks (`POST /v1/webhooks/razorpay`) must verify `X-Razorpay-Signature` HMAC-SHA256 against the unparsed raw request body using constant-time `hmac.Equal`.

## Tech Stack
- **Web (`web/`):** Next.js (App Router, TypeScript), Tailwind CSS v4, Three.js + React Three Fiber (`@react-three/fiber`, `@react-three/drei`), GSAP (`ScrollTrigger`), Lenis smooth scroll, Better Auth (`emailAndPassword`, `admin`, `jwt` + JWKS, optional Google/GitHub OAuth), Drizzle ORM (`postgres` driver), Google Analytics 4 (`gtag.js`).
- **Backend (`backend/`):** Go 1.23+, `github.com/go-chi/chi/v5`, `github.com/jackc/pgx/v5`, `github.com/golang-jwt/jwt/v5`, `github.com/MicahParks/keyfunc/v3`.
- **Database (`db/`):** PostgreSQL 16 (Docker Compose for local development; standard `DATABASE_URL` for Neon/Supabase/RDS in production).
