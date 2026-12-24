> **Related docs:** [AGENTS.md](../AGENTS.md) (rules, skills, and gates) | [Architecture](architecture.md) (system design and routing) | [Design](design.md) (tokens, layout, and UI)

# CorridorZero Operations and Roadmap

This document tracks milestone scope, worktree topology, GitHub workflow, MCP conventions, and approved model assignments for CorridorZero.

## 1. Milestones (M0 through M4)

Milestone names mirror the repository's GitHub milestones exactly.

| Milestone | Scope | Primary Deliverables |
| --- | --- | --- |
| **M0: Production Foundation** | Repository bootstrap, living documentation, monorepo tooling, CI checks, and Mumbai City Pack contracts. | Issues `#1` (docs and agent specs), `#2` (Bun monorepo, hooks, workspace skeletons), `#3` (GitHub Actions CI, Dependabot, templates), `#4` (verified Mumbai City Pack and shared Zod/Pydantic schemas). |
| **M1: UI-First Portals & Interactive Sandbox** | Minimal entry, Live Route, Hospitals, and ER Portal deployed to Cloudflare Pages with interactive simulation mode. | Strict Stitch `Basalt & Signal` (`12682688452510701458`) portals, MapLibre GL v6 native GeoJSON layers (no deck.gl), offline simulation state, 1-tap `Choose another hospital` override, honest simulation badges, `verify-corridorzero`, and Cloudflare Pages target `corridorzero.thesamstudios.in`. M1 frontend is complete; M2 remains gated on owner approval. |
| **M2: Clinical Routing Core & Neon PostGIS API** | FastAPI service, Neon PostgreSQL/PostGIS schema, ACID ICU bed soft-locks, role-based auth, SSE events, and cached routing APIs deployed to Render. | Alembic migrations, PostGIS flood polygon filtering, TTDC scorer, `SELECT ... FOR UPDATE` 15-min lock transactions with Rank #2 fallback, `cache.py` / `quota.py` guard, and SSE stream endpoint. |
| **M3: Real-Time Ops, Telemetry & Field Readiness** | Live traffic/flood ingestion, offline queue FSM, voice triage, ESP32 corridor telemetry contract, and DPDPA audit logging. | TomTom/ORS/Valhalla/Open-Meteo adapters, IndexedDB 4-state offline tunnel FSM, scrubbed triage notes, HMAC-signed ESP32-S3 telemetry contract, and 15-minute post-handover purge job. |
| **M4: Multi-City Packs, Hardening & Production Launch** | Additional City Packs, load and concurrency verification, security review, observability, and production launch. | Verified additional metros, concurrent bed-claim stress tests, ESP32-S3 vehicle rollout readiness, alerting dashboards, and production launch checks. |

## 2. Orca Worktree and Branch Topology

Every issue runs in an isolated Orca worktree branched off `main`. Branch prefixes reflect ownership area:

| Prefix | Scope | Example |
| --- | --- | --- |
| `docs/<n>-slug` | Living docs, `AGENTS.md`, `README.md`, governance files | `docs/1-architecture-and-agent-specs` |
| `infra/<n>-slug` | Monorepo tooling, Bun/uv scripts, hooks, CI workflows | `infra/2-monorepo-tooling-and-hooks` |
| `contracts/<n>-slug` | Shared Zod/Pydantic schemas and verified City Packs | `contracts/4-mumbai-city-pack-schemas` |
| `web/<n>-slug` | Client PWA portals, tokens, offline FSM, simulation mode | `web/12-live-route-portal` |
| `api/<n>-slug` | FastAPI endpoints, PostGIS queries, migrations, SSE, caching | `api/18-acid-bed-soft-lock` |

Worktree hygiene rules:

- One active issue per worktree and branch.
- Open PRs against `main` with `Closes #<n>` in the body and zero AI trailers.
- Never push directly to `main` and never merge your own PR.
- Keep `/assets/` untracked and untouched in every worktree.

## 3. GitHub Workflow and Projects v2 Board

- **Repository:** `https://github.com/DevInfinix/CorridorZero`
- **Projects v2 board:** `CorridorZero Engineering` (tracks Backlog, Ready, In Progress, In Review, and Done across M0 through M4).
- **CLI prerequisite:** Managing the Projects v2 board via GitHub CLI requires the `project` scope. Run `gh auth refresh -s project` before attempting board queries or updates if `gh project` returns a scope error.
- **Labels:** Combine area (`area:docs`, `area:infra`, `area:contracts`, `area:web`, `area:api`), type (`type:feature`, `type:fix`, `type:chore`), and priority (`priority:p0`, `priority:p1`, `priority:p2`).
- **PR checks:** Every PR must pass `bun run check` (or equivalent GitHub Actions jobs once Issue `#3` lands) and include the 8-phase gate summary from `AGENTS.md`.

## 4. MCP Protocol

| MCP Server | When to Use | Guardrails |
| --- | --- | --- |
| **Context7** | Before writing or reviewing code against fast-moving libraries, frameworks, or SDKs | Prefer Context7 over memory for API signatures and defaults |
| **Exa** | Current web research, external REST API verification, and provider docs outside Context7 | Verify claims against primary source URLs |
| **Playwright** | Browser/UI verification of rendered routes, visual parity, interactions, and responsive layouts | Run against local Vite dev/preview server and capture evidence before closing UI PRs |
| **GitHub** | Issues, milestones, labels, PR creation, review comments, and status checks | Read existing PR templates first; never add AI trailers |
| **Stitch** | Reading reference screens during Milestone M1 UI builds | Cross-check project `12682688452510701458` against `docs/design.md` tokens |
| **Orca CLI** | Worktree management, terminal control, and multi-agent coordination | Ask owner permission before spawning unapproved workers or models |

### Deferred UI / Backlog Suggestions

- **Split-screen `LandingPage` (`apps/web/src/pages/LandingPage.tsx`):** Route `/` now lands directly on `LiveRoutePage` for immediate Stitch parity across `/`, `/route`, `/hospitals`, and `/er`. Reintroducing an optional marketing/onboarding entry route (for example `/welcome` or a role-switcher gate) is deferred to a future backlog item.
- **Remaining Mumbai hospital photography:** Six hospitals and three ER bay slots ship locally under `apps/web/public/stitch/`. Use `bun scripts/fetch-hospital-images.mjs --write` or the client-side `resolveHospitalImage` fallback to populate the remaining 18 Mumbai City Pack facilities in a follow-up pass.
- **ArcGIS token-backed imagery:** Optional `VITE_ARCGIS_API_KEY` support is wired in `apps/web/src/components/route/MumbaiMapCanvas.tsx` (defaulting to keyless tiles); provision a scoped production key only if tile rate limits require it.
- **Full per-page Stitch rebuilds:** Live Route, Hospitals, and ER Portal 1:1 layout rebuilds ship in parallel follow-up PRs after this base PR merges.

## 5. Approved OmniRoute Model Permission Matrix

The table below records owner-approved model assignments across Milestone M0 and Milestone M1. **Any future unapproved wave (including Milestone M2 worktrees), new worker spawn, or model swap requires asking the owner first** using the OmniRoute Model-Selection Permission Gate in [`AGENTS.md`](../AGENTS.md).

### Milestone M0 (Completed Foundation)

| Worktree | Issue | Branch | Approved Model | Notes |
| --- | --- | --- | --- | --- |
| Worktree 1 (`wt1-docs-specs`) | `#1` | `docs/1-architecture-and-agent-specs` | `omniroute/agy/gemini-helium-high` | Docs, agent specs, cross-links, humanized README |
| Worktree 2 | `#2` | `infra/2-monorepo-tooling-and-hooks` | `omniroute/chatgpt/gpt-6-luna-medium` | Owner override from `high` to `medium`; switched from OpenRouter after credit limit |
| Worktree 3 | `#3` | `infra/3-github-actions-and-templates` | `omniroute/agy/gemini-helium-medium` | GitHub Actions CI, Dependabot, issue/PR templates |
| Worktree 4 | `#4` | `contracts/4-mumbai-city-pack-and-schemas` | `omniroute/agy/gemini-helium-high` | Live web verification for accurate Mumbai City Pack data |

### Milestone M1 (UI-First Portals & Interactive Sandbox)

| Worktree | Issue | Branch | Approved Agent / Model | Notes |
| --- | --- | --- | --- | --- |
| `wt12-landing-shell` | `#12` | `web/12-landing-and-shell` | Orca built-in Antigravity | Owner updated from `omniroute/agy/gemini-helium-high` |
| Pending M1 worktree | `#13` | `web/13-live-route-portal` | Orca built-in Antigravity | Owner updated from `omniroute/agy/gemini-helium-high` |
| Pending M1 worktree | `#14` | `web/14-hospitals-portal` | Orca built-in Antigravity | Owner updated from `omniroute/agy/gemini-helium-medium` |
| Pending M1 worktree | `#15` | `web/15-er-portal` | Orca built-in Antigravity | Owner updated from `omniroute/agy/gemini-helium-medium` |
| Pending M1 worktree | `#16` | `web/16-sandbox-and-deploy` | `omniroute/chatgpt/gpt-6-luna-medium` | Interactive sandbox polish and Cloudflare Pages deployment |

Milestone M2 (`#17` through `#21`) worktrees remain gated on explicit owner approval.

## 6. Deployment Topology Summary

| Surface | Host | Domain | Notes |
| --- | --- | --- | --- |
| Client PWA | Cloudflare Pages | `corridorzero.thesamstudios.in` | Static Vite build with SPA fallback and service worker |
| Backend API | Render | `api.corridorzero.thesamstudios.in` | FastAPI + Uvicorn, Alembic migrations run on release |
| Database | Neon PostgreSQL + PostGIS | Private connection string via env | Branch per environment; zero local Docker dependency |

Never commit credentials or live connection strings. Document every new environment variable in `.env.example` within the same PR that reads it.
