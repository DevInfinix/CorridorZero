> **Related docs:** [AGENTS.md](../AGENTS.md) (rules, skills, and gates) | [Design](design.md) (tokens, layout, and UI) | [Ops & Roadmap](ops-and-roadmap.md) (milestones, worktrees, and models)

# CorridorZero Architecture

CorridorZero coordinates emergency inter-hospital transfers across four isolated zones so routing, bed reservations, and pre-alerts keep working even when upstream traffic APIs degrade or mobile signal drops inside tunnels.

## 1. Four-Zone System Design

```mermaid
flowchart LR
  subgraph Z1["Zone 1: Client PWA (Cloudflare Pages)"]
    LP["Split-Screen Landing (/)"]
    AMB["Live Route Portal (Ambulance)"]
    HOSP["Hospitals Ranking View"]
    ER["ER Portal (Receiving Bay)"]
    OQ["Offline Queue FSM (IndexedDB)"]
    LP --> AMB
    LP --> HOSP
    LP --> ER
    AMB <--> OQ
  end

  subgraph Z2["Zone 2: API & Routing Engine (Render / FastAPI)"]
    API["REST + Auth (RBAC)"]
    TTDC["TTDC Matcher & Flood Penalty"]
    LOCK["ACID Bed Soft-Lock Service"]
    SSE["SSE Event Hub (Pre-Alerts)"]
    PII["DPDPA Regex PII Scrubber"]
    CG["Cache / Singleflight / Quota Guard"]
    API --> PII
    API --> TTDC
    API --> LOCK
    LOCK --> SSE
    TTDC --> CG
  end

  subgraph Z3["Zone 3: Data Plane (Neon PostgreSQL + PostGIS)"]
    PG["Hospitals, ICU Beds & Capabilities"]
    GEO["PostGIS Roads & Flood Polygons"]
    TX["Transfers, Locks & Audit Logs"]
  end

  subgraph Z4["Zone 4: External Providers & Edge Telemetry"]
    TOM["TomTom Traffic"]
    ORS["OpenRouteService"]
    VAL["Valhalla"]
    MET["Open-Meteo Weather"]
    GEM["Gemini (Triage Assist)"]
    ESP["ESP32-S3 Edge Node (M3 Contract / M4 Rollout)"]
  end

  Z1 <-->|"HTTPS JSON + SSE"| Z2
  Z2 <-->|"SQLAlchemy + Alembic"| Z3
  CG <-->|"Cached / Coalesced"| TOM
  CG <-->|"Cached / Coalesced"| ORS
  CG <-->|"Cached / Coalesced"| VAL
  CG <-->|"Cached / Coalesced"| MET
  CG <-->|"Scrubbed Prompt"| GEM
  ESP -.->|"Signed Telemetry (M3/M4)"| API
```

- **Zone 1 (Client PWA):** React/TypeScript frontend deployed on Cloudflare Pages (`corridorzero.thesamstudios.in`). Serves the split-screen landing page, Ambulance Live Route portal, Hospitals view, and Receiving ER Portal. Persists unsent telemetry and lock retries in IndexedDB through a 4-state offline queue FSM.

The M1 web build uses Stitch `Basalt & Signal` styling and MapLibre GL v6 native GeoJSON layers, without deck.gl. `skills/verify-corridorzero/SKILL.md` records the frontend verification flow; Pages serves `apps/web/dist` with SPA fallback and basic response headers from `apps/web/public/`.
- **Zone 2 (API & Routing Engine):** Python FastAPI service deployed on Render (`api.corridorzero.thesamstudios.in`). Handles role-based access, PII scrubbing, TTDC ranking, transactional ICU bed locks, Server-Sent Events (SSE) fan-out, and quota-guarded external calls.
- **Zone 3 (Neon PostgreSQL + PostGIS):** Single authoritative store for hospital locations, specialty capabilities, ICU bed state, monsoon flood hazard polygons, active transfers, soft-lock leases, and append-only audit logs. No Docker container is required locally; developers use isolated Neon database branches.
- **Zone 4 (External Providers & Edge Telemetry):** TomTom, OpenRouteService, Valhalla, Open-Meteo, and Gemini sit strictly behind Zone 2's cache and quota guard. Future ambulance ESP32-S3 telemetry units send signed GPS and siren-status packets over HTTPS.

## 2. Neon PostGIS Schema Outline and Migration Discipline

All schema definitions live under `apps/api/` and evolve exclusively through versioned Alembic migrations (`bun run db:migrate`). Direct DDL edits against staging or production branches are prohibited.

| Table | Key Columns | Spatial / Index Strategy |
| --- | --- | --- |
| `city_packs` | `id`, `slug`, `name`, `country`, `timezone`, `bbox`, `bbox_coords`, `data_provenance`, `operational_status`, `verified_at` | Unique `slug`; `GIST(bbox)` (`geometry(Polygon, 4326)`) |
| `hospitals` | `id`, `city_pack_id`, `name`, `short_name`, `ownership`, `tier`, `location`, `specialties` (JSONB), `data_provenance`, `operational_state` | `GIST(location)` (`geometry(Point, 4326)`) |
| `flood_zones` | `id`, `city_pack_id`, `name`, `hazard_type`, `severity_tier`, `default_penalty_seconds`, `centroid`, `geometry`, `elevation_m`, `seasonal_active`, `valid_until` | `GIST(centroid)` (`geometry(Point, 4326)`); `GIST(geometry)` (`geometry(Polygon, 4326)`) |
| `corridors` | `id`, `city_pack_id`, `name`, `road_class`, `connects`, `reference_point`, `geometry`, `base_travel_seconds`, `length_meters` | `GIST(reference_point)` (`geometry(Point, 4326)`); `GIST(geometry)` (`geometry(LineString, 4326)`, nullable) |
| `transfers` | `id`, `city_pack_id`, `acuity`, `age_band`, `required_capability`, `chief_complaint_scrubbed`, `origin`, `selected_hospital_id`, `status`, `ttdc_total_seconds`, `ttdc_breakdown` (JSONB), `handover_at`, `purge_after` | `GIST(origin)`; index on `(status, purge_after)` for scheduled cleanup; unique `idempotency_key` |
| `icu_beds` | `id`, `hospital_id`, `bed_class`, `state`, `locked_by_transfer_id`, `lock_expires_at`, `version`, `data_provenance` | Partial index on `(hospital_id, bed_class) WHERE state = 'AVAILABLE'`; index on `(state, lock_expires_at)` |
| `bed_lock_events` | `id`, `bed_id`, `transfer_id`, `from_state`, `to_state`, `actor_role`, `reason`, `created_at` | Append-only audit table; index on `(transfer_id, created_at)` |
| `pre_alerts` | `id`, `transfer_id`, `hospital_id`, `sse_seq` (identity), `bay_status`, `acuity`, `eta_seconds`, `lock_expires_at`, `scrubbed_summary` | Unique `sse_seq`; index on `(hospital_id, sse_seq)` for SSE `Last-Event-ID` replay |
| `audit_logs` | `id`, `actor_id`, `actor_role`, `action`, `resource_type`, `resource_id`, `meta` (JSONB, PII-scrubbed), `created_at` | Append-only; zero UPDATE/DELETE grants for app role; index on `(resource_type, resource_id, created_at)` |

PostGIS queries operate on EPSG:4326 coordinates. `flood_zones` are filtered with `ST_Intersects(route_geom, geometry)` and `(valid_until IS NULL OR valid_until > now())` when `seasonal_active = true`. SQLAlchemy 2 models live under `apps/api/app/models/`, session helpers under `apps/api/app/db/`, and the initial migration is `apps/api/alembic/versions/20261224_0001_initial_postgis_schema.py`. The idempotent City Pack seeder (`uv run python -m app.seed --city-pack data/city-packs/mumbai.json`, supporting `--dry-run`) upserts static City Pack records via `ON CONFLICT (id) DO UPDATE` and inserts baseline `icu_beds` tagged `SIMULATION` via `ON CONFLICT (id) DO NOTHING` so live lock state is never overwritten.

## 3. TTDC Matching Math and Monsoon Flood-Routing Penalties

Ranking hospitals by straight-line distance sends critical patients to closer facilities with congested roads, flooded underpasses, or no open ICU bed. CorridorZero ranks eligible hospitals by **Total Time to Definitive Care (TTDC)**:

```text
TTDC(h) = T_travel(origin, h)
        + T_flood_penalty(route(origin, h))
        + T_bay_prep(h, required_capability)
        + T_uncertainty_buffer(provider_tier, road_severity)
```

- **`T_travel`:** Estimated drive time in seconds from the ambulance origin (or referring facility) to hospital `h` using the highest healthy routing tier.
- **`T_flood_penalty`:** Sum of severity-weighted delays for each active `flood_zones` intersection along the route geometry. Standing water, blocked subways, and monsoon waterlogging zones add explicit seconds or trigger detour re-routing. Impassable (`severity_tier = 'closed'`) polygons force a route exclusion penalty (`+10,000s` or hard filter when an alternate exists).
- **`T_bay_prep`:** Expected door-to-bed handoff time derived from receiving ER status and required specialty team activation (for example, stroke CT readiness or trauma bay prep).
- **`T_uncertainty_buffer`:** Conservative slack added when traffic telemetry falls back to cached or free-flow routing estimates, so clinicians see honest confidence intervals rather than falsely precise ETAs.

Hard eligibility filters run before scoring: the hospital must carry the `required_capability`, operate in the active `city_pack_id`, and have at least one `AVAILABLE` matching ICU bed. The API always returns the ranked list (Rank #1 through Rank #N) so crews can trigger a 1-tap `Choose another hospital` override at any time.

## 4. ACID ICU Bed Soft-Lock FSM

To stop two inbound ambulances from claiming the last ICU bed at the same facility, soft-locks run inside a single PostgreSQL transaction using row-level locking (`SELECT ... FOR UPDATE`).

```text
AVAILABLE ──[claim tx: FOR UPDATE]──> SOFT_LOCKED (15-min TTL)
SOFT_LOCKED ──[ER confirm]──────────> CONFIRMED
SOFT_LOCKED ──[crew override / cancel]──> RELEASED ──> AVAILABLE
SOFT_LOCKED ──[TTL elapsed]─────────> EXPIRED ──> AVAILABLE
```

Transaction sequence for `POST /v1/transfers/{id}/lock`:

1. Begin transaction (`READ COMMITTED`).
2. Lock one matching row in `icu_beds` for the target hospital:
   ```sql
   SELECT id, state, lock_expires_at, version
   FROM icu_beds
   WHERE hospital_id = :hospital_id
     AND bed_class = :bed_class
     AND (
       state = 'AVAILABLE'
       OR (state = 'SOFT_LOCKED' AND lock_expires_at <= NOW())
     )
   ORDER BY id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
   ```
3. If a row is locked, transition it to `SOFT_LOCKED`, set `locked_by_transfer_id = :transfer_id`, set `lock_expires_at = NOW() + INTERVAL '15 minutes'`, increment `version`, insert a `bed_lock_events` row, and commit.
4. If no row is returned (concurrent claim won the last bed), roll back cleanly, re-evaluate Rank #2 from the TTDC shortlist, and return HTTP `409 Conflict` with the atomic fallback suggestion (`fallback_hospital_id`, recalculated `TTDC`, and `reason: 'CAPACITY_CLAIMED_CONCURRENTLY'`) or auto-lock Rank #2 only when the caller explicitly passes `allow_fallback=true`.
5. Expired locks are reclaimable immediately by the `lock_expires_at <= NOW()` predicate even before the periodic cleanup job flips their stored state to `EXPIRED`.

## 5. SSE Live Pre-Alert and Bay Prep Streaming Contract

Receiving ER Portals subscribe to real-time updates over Server-Sent Events at `GET /v1/streams/hospitals/{hospital_id}` (authenticated, role-scoped). Clients send `Last-Event-ID` on reconnect so the API replays missed events from the bounded event log.

Event types:

| Event | Trigger | Payload Highlights |
| --- | --- | --- |
| `pre_alert.created` | Bed soft-locked for inbound transfer | `transfer_id`, `acuity`, `required_capability`, `eta_seconds`, `lock_expires_at`, `scrubbed_summary` |
| `route.eta_updated` | Ambulance progresses or hits flood detour | `transfer_id`, `eta_seconds`, `flood_delay_seconds`, `confidence_tier` |
| `bay.prep_changed` | ER marks team/bay preparing or ready | `transfer_id`, `bay_status` (`PENDING`, `PREPARING`, `READY`), `updated_at` |
| `lock.state_changed` | Lock confirmed, released, or expired | `transfer_id`, `bed_id`, `state`, `reason` |
| `heartbeat` | Every 15 seconds while idle | `server_time` |

Stream responses disable proxy buffering (`Cache-Control: no-cache`, `X-Accel-Buffering: no`). Clients fall back to exponential-backoff polling if SSE fails twice in a row.

## 6. External API Caching, Singleflight, and Quota Guard

All upstream provider calls go through two shared backend modules:

- `apps/api/app/core/cache.py`: TTL cache with quantized geospatial keys (rounded lat/lon cells so nearby ambulances share route and weather fetches) plus in-flight request coalescing (singleflight) so concurrent requests for the same corridor fire only one upstream HTTP call.
- `apps/api/app/core/quota.py`: Per-provider daily and per-minute token buckets, circuit breaker cooldowns after repeated `429`/`5xx` responses, and structured quota telemetry.

Deterministic routing tier fallback:

1. **Tier 1:** TomTom Traffic (live incident and congestion flow).
2. **Tier 2:** OpenRouteService (fresh road-network geometry and ETA).
3. **Tier 3:** Valhalla (self-hosted or backup routing engine with custom costing).
4. **Tier 4:** Cached corridor matrix or distance-speed baseline with an explicit `confidence_tier: 'DEGRADED'` flag and expanded `T_uncertainty_buffer`.

Weather and flood cues follow the same guard via Open-Meteo. Gemini calls run only for optional scrubbed clinical note structuring and never sit on the critical path for bed locking or hospital ranking. If Gemini hits quota or times out, transfers proceed deterministically with structured fields.

## 7. Four-State Offline Tunnel FSM (Ambulance Crews)

Mobile connectivity drops inside flyovers, basements, and tunnels. The Ambulance Live Route portal manages connectivity explicitly with four states stored in memory and mirrored to IndexedDB:

| State | Meaning | UI & Sync Behavior |
| --- | --- | --- |
| `ONLINE` | API healthy and reachable | Normal live ETA, lock actions, and immediate telemetry sends |
| `DEGRADED` | Slow responses or partial errors | Increase retry backoff, display stale-data timestamp, keep cached route visible |
| `OFFLINE_QUEUED` | Network unreachable | Queue state updates, GPS breadcrumbs, and override requests in IndexedDB with idempotency keys |
| `RECOVERING` | Connectivity restored | Drain queued mutations in FIFO order with conflict check against server `version` before returning to `ONLINE` |

Every state transition surfaces a clear text + icon status indicator (never color alone).

## 8. ESP32-S3 Ambulance Edge Telemetry Contract (M3 Contract, M4 Rollout)

CorridorZero defines the edge telemetry contract during Milestone M3 and targets production vehicle hardware rollout in Milestone M4. Onboard ESP32-S3 units stay decoupled from core routing through a narrow JSON payload:

```json
{
  "device_id": "cz-esp32-mh01-014",
  "transfer_id": "tr_01J...",
  "seq": 418,
  "ts_utc": "2026-12-24T06:30:00Z",
  "lat": 19.0760,
  "lon": 72.8777,
  "speed_kmh": 42.5,
  "heading_deg": 184,
  "siren_active": true,
  "battery_pct": 88,
  "gps_fix_quality": "3D_GNSS"
}
```

Security and reliability requirements:

- Per-device HMAC-SHA256 signature header (`X-CZ-Signature`) plus monotonic `seq` counter to reject replayed frames.
- Payload carries zero patient identifiers.
- Device buffers up to 5 minutes of frames in ring memory during cellular dropouts and flushes in sequence upon reconnect.

## 9. DPDPA 2023 Section 7(f) Privacy and Data Provenance

CorridorZero processes emergency transfer metadata under India's Digital Personal Data Protection Act, 2023, Section 7(f) (medical emergencies involving a threat to life or immediate threat to health).

- **Data minimization:** Collect only clinical routing fields (acuity tier, required specialty, age band if needed, ambulance unit, origin coordinates, and receiving bay readiness). Never store raw patient names, phone numbers, home addresses, or Aadhaar numbers.
- **Regex PII scrubber:** Free-text pre-alert notes pass through a deterministic server-side regex scrubber that strips phone numbers, emails, Aadhaar-like 12-digit sequences, and honorific name patterns before writing to PostgreSQL, emitting SSE events, or calling Gemini.
- **15-minute post-handover expiry:** Once an ER marks a transfer complete (`handover_at`), `purge_after` is set to `handover_at + 15 minutes`. Scheduled cleanup removes transient clinical payloads while keeping anonymized operational metrics and immutable lock audit codes.
- **Transparent data provenance:** Every hospital and hazard record carries a `data_provenance` tag (`VERIFIED_PUBLIC`, `PARTNER_LIVE`, or `SIMULATION`). Simulated entries never masquerade as live production telemetry.

## 10. Verified City Packs and Shared Contract Modules

Declarative static city packs live under `data/city-packs/` (starting with `data/city-packs/mumbai.json` covering 24 Mumbai & Thane hospitals, 8 chronic monsoon waterlogging polygons, 6 EMS corridors, and 4 verified emergency numbers). Dynamic operational capacity (live ICU beds, ventilators, diversion status) is never fabricated in static packs and stays marked `unknown_requires_live_feed`.

Strict, mirrored contract schemas enforce RFC 7946 GeoJSON right-hand rings, WGS84 bounding boxes, unique entity IDs, DPDPA 2023 Sec 7(f) PII rejection, TTDC sum invariants, bed lock FSM transitions, SSE event envelopes, and ESP32-S3 telemetry packets:

- TypeScript (Zod v4 + JSON Schema draft-2020-12 exporter): `packages/contracts/src/`
- Python (Pydantic v2): `apps/api/app/schemas/`
