# Drift Web Platform (`Desktop/landing page`)

Production landing page, Go backend API, PostgreSQL database, Better Auth portal, Razorpay subscription engine, GA4 analytics, and isolated Admin Dashboard for **Drift** (the macOS notch companion in `/Users/amarkp/Desktop/nodo`).

## Repository Structure

```text
landing page/
  AGENTS.md                 # Agent rules (mirrored in GEMINI.md and .agent/rules/drift-web.md)
  DESIGN.md                 # Cross-repo overview pointer
  docker-compose.yml        # PostgreSQL 16 service
  .env.example              # Required environment variables template
  db/
    migrations/
      001_init.sql          # Authoritative Postgres DDL
  backend/                  # Go API server (chi + pgx/v5 + JWKS + Razorpay + GitHub Releases + GA4 MP)
  web/                      # Next.js App Router (3D R3F, GSAP, Better Auth, /account, /admin)
  docs/
    PRD.md                  # Product requirements & conversion flows
    ARCHITECTURE.md         # System topology, Better Auth <-> Go JWKS, Mac app sync
    SCHEMA_AND_API.md       # PostgreSQL schema & complete API contract
    DESIGN_SYSTEM.md        # 6-chapter visual themes, 3D MacBook & Kuro illustrations
    TASKS.md                # Phased implementation checklist
    RAZORPAY_AND_GA4.md     # Razorpay plans/webhooks, GA4, and GitHub Releases configuration
```

## Related Mac App Repo
- `/Users/amarkp/Desktop/nodo` (`github.com/getdownandcode/Nodo`)
- Spec & cross-repo implementation plan:
  - `/Users/amarkp/Desktop/nodo/docs/superpowers/specs/2026-11-29-drift-web-auth-release-design.md`
  - `/Users/amarkp/Desktop/nodo/docs/superpowers/plans/2026-11-29-drift-platform-implementation-plan.md`
