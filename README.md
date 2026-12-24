# CorridorZero

Emergency inter-hospital transfer coordination for ambulance crews, referring clinics, and receiving ER bays.

- Web App: [`https://corridorzero.thesamstudios.in`](https://corridorzero.thesamstudios.in)
- API: [`https://api.corridorzero.thesamstudios.in`](https://api.corridorzero.thesamstudios.in)
- Repository: [`https://github.com/DevInfinix/CorridorZero`](https://github.com/DevInfinix/CorridorZero)

![CI Status](https://github.com/DevInfinix/CorridorZero/actions/workflows/ci.yml/badge.svg)
[![License: PolyForm Noncommercial 1.0.0](https://img.shields.io/badge/License-PolyForm%20Noncommercial%201.0.0-252E2B.svg)](LICENSE)

## Why This Exists

Inter-hospital transfers fail when dispatch relies on phone calls and straight-line distance. Indian tertiary trauma studies report that 47% of trauma cases arrive as secondary transfers from another facility. In Maharashtra 108 EMS data, inter-hospital transfer travel averages 74.3 minutes.

Sending a critical patient to the nearest building accomplishes little if the access road is flooded, traffic is gridlocked, or another ambulance just took the last ICU bed. CorridorZero replaces phone tag with live route scoring, atomic bed reservations, and synchronized ER bay preparation.

## What It Does

- **Split Sandbox and Operations entry (`/`):** Switch directly between an isolated interactive simulation (`Explore Live Simulation`) and the authenticated clinical platform (`Sign In to Operations`).
- **Three role-focused portals:**
  - `Live Route` for ambulance crews (turn-by-turn ETA, flood detours, connectivity banner, 1-tap `Choose another hospital` override).
  - `Hospitals` for dispatch and referring clinicians (TTDC-ranked shortlist, capability match, open ICU bed state, penalty breakdown).
  - `ER Portal` for receiving bays (live SSE pre-alert feed, countdown timer, bay readiness toggles, confirm/release controls).
- **TTDC matching:** Ranks eligible facilities by Total Time to Definitive Care: drive time plus flood-polygon delays, bay prep time, and uncertainty slack when upstream traffic data degrades.
- **ACID ICU bed soft-locks:** Claims a bed inside one PostgreSQL transaction using `SELECT ... FOR UPDATE` with a 15-minute TTL. If a concurrent claim takes the last bed first, the API rolls back cleanly and suggests Rank #2.
- **Monsoon flood routing:** Stores active waterlogging and closure polygons in PostGIS (`ST_Intersects`) to penalize or avoid impassable corridors.
- **4-state offline tunnel mode:** Keeps ambulance updates durable in IndexedDB across `ONLINE`, `DEGRADED`, `OFFLINE_QUEUED`, and `RECOVERING` states.
- **DPDPA 2023 Sec 7(f) privacy:** Minimizes fields to emergency medical essentials, runs free-text notes through a regex PII scrubber, never persists raw patient names, phone numbers, or Aadhaar numbers, and schedules transient transfer payloads for purge 15 minutes after handover.

## Architecture Overview

```mermaid
flowchart LR
  subgraph Z1["Zone 1: Client PWA (Cloudflare Pages)"]
    LP["Landing (/)"]
    AMB["Live Route"]
    HOSP["Hospitals"]
    ER["ER Portal"]
    OQ["Offline Queue FSM"]
    LP --> AMB
    LP --> HOSP
    LP --> ER
    AMB <--> OQ
  end

  subgraph Z2["Zone 2: API & Routing Engine (Render / FastAPI)"]
    API["REST + RBAC"]
    TTDC["TTDC + Flood Scoring"]
    LOCK["ACID Soft-Lock Service"]
    SSE["SSE Pre-Alert Hub"]
    PII["PII Scrubber"]
    CG["Cache / Singleflight / Quota"]
    API --> PII
    API --> TTDC
    API --> LOCK
    LOCK --> SSE
    TTDC --> CG
  end

  subgraph Z3["Zone 3: Neon PostgreSQL + PostGIS"]
    DB["Hospitals, Beds, Hazards & Audit Logs"]
  end

  subgraph Z4["Zone 4: Providers & Edge"]
    EXT["TomTom / ORS / Valhalla / Open-Meteo / Gemini"]
    ESP["ESP32-S3 Edge Unit (M3 Contract / M4 Rollout)"]
  end

  Z1 <-->|"HTTPS + SSE"| Z2
  Z2 <-->|"SQLAlchemy + Alembic"| Z3
  CG <--> EXT
  ESP -.->|"Signed Telemetry"| API
```

Full schema, SQL lock flow, SSE contract, and edge telemetry spec live in [`docs/architecture.md`](docs/architecture.md).

## Tech Stack and Caching

| Layer | Choice |
| --- | --- |
| Frontend PWA | React, TypeScript (`strict: true`), Vite, Cloudflare Pages |
| Backend API | Python, FastAPI, Uvicorn, SQLAlchemy, Alembic, Render |
| Database | Neon PostgreSQL with PostGIS (branch per environment) |
| Tooling | Bun workspace runner, `uv` for Python, Oxlint, Ruff, Mypy |
| External Providers | TomTom Traffic, OpenRouteService, Valhalla, Open-Meteo, Gemini |
| Caching & Guards | Centralized TTL cache, singleflight coalescing, and per-provider quota guard (`apps/api/app/core/cache.py`, `apps/api/app/core/quota.py`) |

Nearby corridor lookups share quantized geospatial cache keys and collapse concurrent in-flight calls into a single upstream request. When TomTom or OpenRouteService rate-limits or times out, routing drops down deterministically to Valhalla or cached corridor estimates and widens the reported uncertainty buffer.

## Quick Start

CorridorZero uses Bun, `uv`, and a Neon PostgreSQL + PostGIS branch. No local Docker daemon is required.

1. Clone the repository and enter the folder:
   ```sh
   git clone https://github.com/DevInfinix/CorridorZero.git
   cd CorridorZero
   ```
2. Copy environment defaults and point `DATABASE_URL` at your Neon PostGIS branch (once Issue `#2` adds `.env.example` and workspace manifests):
   ```sh
   cp .env.example .env
   ```
3. Install dependencies:
   ```sh
   bun install
   uv sync --project apps/api
   ```
4. Apply Alembic migrations and seed verified City Pack records:
   ```sh
   bun run db:migrate
   bun run db:seed
   ```
5. Start the web and API dev servers together:
   ```sh
   bun run dev
   ```
6. Run the full verification suite before opening a PR:
   ```sh
   bun run check
   ```

## Data Provenance

We label where every record comes from:

- **Static City Pack metadata (`VERIFIED_PUBLIC`):** Hospital identities, coordinates, and base capabilities checked against public sources during Milestone M0 (Issue `#4`).
- **Live operations (`PARTNER_LIVE`):** Real-time bed availability, active transfers, and bay readiness managed inside authenticated ER and dispatch accounts.
- **Interactive Sandbox (`SIMULATION`):** Synthetic ambulance tracks, simulated bed flips, and sample monsoon scenarios isolated behind the sandbox mode banner. Simulated numbers are never presented as live hospital telemetry.

## Roadmap

| Milestone | Status | Focus |
| --- | --- | --- |
| **M0: Production Foundation** | In progress | Living docs, monorepo tooling, CI, verified Mumbai City Pack and schemas |
| **M1: UI-First Portals & Interactive Sandbox** | Planned | Split-screen landing, Live Route, Hospitals, ER Portal on Cloudflare Pages |
| **M2: Clinical Routing Core & Neon PostGIS API** | Planned | FastAPI, PostGIS schema, ACID bed locks, RBAC auth, SSE, Render deploy |
| **M3: Real-Time Ops, Telemetry & Field Readiness** | Planned | Live traffic/flood adapters, offline queue FSM, voice triage, ESP32-S3 contract, DPDPA audit logs |
| **M4: Multi-City Packs, Hardening & Production Launch** | Planned | Additional City Packs, concurrency stress testing, observability, ESP32-S3 rollout |

Details live in [`docs/ops-and-roadmap.md`](docs/ops-and-roadmap.md). Design tokens and UI rules live in [`docs/design.md`](docs/design.md). Agent rules and skill gates live in [`AGENTS.md`](AGENTS.md).

## Contributing

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a branch or PR. Keep Conventional Commits clean, update `docs/` and `.env.example` alongside behavior changes, and run `bun run check`.

## Security

Do not file public issues for vulnerabilities. Follow the private reporting process and DPDPA 2023 Sec 7(f) details in [`SECURITY.md`](SECURITY.md).

## License

Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE) (Copyright 2026 Samarjeet Singh). Noncommercial research, study, and personal use are permitted under those terms. Commercial licensing is available separately; please contact the copyright holder. The CorridorZero brand name and logo are reserved.
