> **Related docs:** [AGENTS.md](../AGENTS.md) (rules, skills, and gates) | [Architecture](architecture.md) (system design and routing) | [Ops & Roadmap](ops-and-roadmap.md) (milestones, worktrees, and models)

# CorridorZero Design System

CorridorZero interfaces run inside moving ambulances and bright or dimmed emergency department bays. High-contrast dark surfaces, calm typography, and unambiguous status cues beat decorative chrome every time.

## 1. Color Tokens (`:root`)

Define these tokens once at `:root`. Never scatter one-off hex colors across components.

```css
:root {
  /* Surfaces */
  --obsidian: #060908;
  --surface: #090C0B;
  --surface-container: #121816;
  --surface-elevated: #18201D;

  /* Foreground & Structure */
  --on-surface: #F5F7F7;
  --muted-mineral: #B2BEBA;
  --recessed-slate: #57635F;
  --outline: #252E2B;

  /* Semantic Accents */
  --surgical-emerald: #30D590; /* Confirmed, clear corridor, ready bay */
  --signal-vermilion: #EC723B; /* Active alert, primary urgent action */
  --tactical-ochre: #E0A84B;   /* Degraded signal, soft-lock expiring, flood caution */
  --arterial-crimson: #E54D4D; /* Critical acuity, blocked road, lock conflict */
}
```

Usage constraints:

- Pair every semantic color with visible text or an icon. Never rely on color alone for clinical or connectivity status.
- Reserve `--signal-vermilion` and `--arterial-crimson` for genuine urgency, alerts, and destructive or override actions. Do not tint static chrome with warning hues.
- Keep backgrounds flat across the three neutral surface tiers (`--surface` -> `--surface-container` -> `--surface-elevated`) separated by `1px solid var(--outline)` hairlines rather than heavy shadows or stacked glass blur.

## 2. Typography

- **Display:** `Barlow Condensed` (weights 700, 800) for large architectural headers in hospital and ER views.
- **UI and Body:** `Manrope` (weights 300, 400, 500, 600) for labels, headings, hospital names, and clinical instructions.
- **Numeric and Telemetry:** `JetBrains Mono` (weights 400, 500) with `font-variant-numeric: tabular-nums` for ETA countdowns, bed counts, coordinates, soft-lock TTL timers, and vitals bands.

Tabular numerals prevent horizontal jitter while countdowns tick inside moving vehicles.

Optical glass panels and pills use the shared SVG `#liquid-refraction` filter mounted in `apps/web/index.html` with `.liquid-glass`, `.liquid-pill`, and `.edge-blur-*` utilities in `apps/web/src/index.css`.

## 3. Direct Entry Route (`/`)

The entry route (`/`) renders `LiveRoutePage` directly full-bleed, while keeping `/route`, `/hospitals`, `/er`, and `/track/:token` active. Modal dialogs are split into `apps/web/src/components/route/LiveRouteModals.tsx` and `apps/web/src/components/er/ErPortalModals.tsx`. An optional onboarding/welcome entry route remains a deferred backlog option tracked in [`docs/ops-and-roadmap.md`](ops-and-roadmap.md).

Static Stitch hospital and ER bay imagery lives under `apps/web/public/stitch/` with `manifest.json` as the single mapping table. Newly added hospitals fall back through `apps/web/src/lib/hospital-images.ts` (local manifest -> cached Wikipedia `pageimages` API -> fallback image) and can be prefetched with `scripts/fetch-hospital-images.mjs`.

MapLibre imagery defaults to keyless ArcGIS `World_Imagery` + `Reference/World_Transportation`. Setting the optional `VITE_ARCGIS_API_KEY` environment variable switches `World_Imagery` to `ibasemaps-api.arcgis.com`.

## 4. Milestone M1 Stitch Reference Pointer

Visual layout and hierarchy for the three core portal screens follow the reference designs in Google Stitch:

- **Stitch project:** `https://stitch.google.com/projects/12682688452510701458`
- **Reference screens:**
  1. `CorridorZero - Live Route` (active ambulance navigation, ETA countdown, flood detour alerts, connectivity FSM banner, 1-tap `Choose another hospital` override)
  2. `CorridorZero - Hospitals` (TTDC-ranked shortlist, specialty match chips, bed state counts, penalty breakdown, soft-lock trigger)
  3. `CorridorZero - ER Portal` (inbound pre-alert feed, live ETA updates, bay readiness controls, 15-minute soft-lock countdown, confirm/release actions)

Adapt spacing, labels, and contrast to match the `:root` tokens above and live data states (loading, empty, degraded, offline, error).

## 5. UI/UX Skill Pipeline

Run UI changes through this exact order (Phase 7 of `AGENTS.md`):

1. `better-interface` (ranked audit of layout, hierarchy, accessibility, writing, typography, color, and motion)
2. `impeccable` (interaction polish and visual defect pass; run `npx impeccable install` once locally if not installed)
3. `design-system` (confirm token usage, spacing scale, and reusable primitives)
4. `hallmark` (craft review for new pages and views)
5. `humanizer` (remove robotic phrasing and bloated copy from labels, empty states, and alerts)

Reach for `brand`, `modern-web-design`, `landing-page-design`, `ui-styling`, `ui-ux-pro-max`, `emil-design-eng`, `motion-framer`, `gsap-scrolltrigger`, `react-spring-physics`, `animated-component-libraries`, or `scroll-reveal-libraries` when the specific screen warrants them.

## 6. Hard Floor Rules

Every shipped screen must pass these checks before PR approval:

- **Tokens only:** Colors, borders, and surface steps come from `:root` variables.
- **Compositor-safe motion:** Never write `transition: all`. Never animate `width`, `height`, `top`, or `left`. Animate `transform` and `opacity` only.
- **Reduced motion:** Honor `@media (prefers-reduced-motion: reduce)` by disabling non-essential motion and keeping state updates immediate.
- **Focus visibility:** Every interactive element displays a clear `:focus-visible` ring. Never apply `outline: none` without an explicit replacement.
- **Keyboard reachability:** Support `Tab`, `Enter`/`Space`, and `Escape` (closing dialogs and drawers).
- **Contrast:** Meet WCAG AA across every surface (`4.5:1` minimum for normal text, `3:1` for large text and UI boundaries).
- **Touch targets:** Keep buttons, override controls, and bay status toggles at `44x44px` minimum.
- **Data states:** Ship explicit empty, loading, error, degraded, and offline states for every data view.
- **Mobile reflow:** Zero horizontal overflow at 320px width and 200% zoom.
- **Honest metrics:** Never display invented response times, hospital counts, uptime claims, or testimonials. Label simulation numbers clearly.

## 7. Removed & Deferred Pre-Stitch Controls (Backlog Suggestions)

To achieve 1:1 visual fidelity with the three exported Stitch screens (`node_2602167719618004936`, `node_881967842526167193`, `node_599301344448250759`), the following pre-Stitch controls were removed from active routes and are preserved here as backlog options:

- **Shared `AppShell` padded frame & `StitchTopBar`:** Removed outer `p-3 sm:p-4 lg:p-5` wrapper so each screen owns the full `100vw x 100dvh` canvas with its own Stitch header bar and floating dock.
- **Top-bar `Sign In` button & `AuthModal` role switcher:** Not present in Stitch reference headers; reintroduce behind a dedicated ops auth flow when backend RBAC routes ship.
- **Top-bar traffic level cycler (`normal` / `congested` / `severe`):** Replaced by Stitch's `Mumbai · Heavy Rain · Avoiding Floods` conditions popover (`Flood Detour Polygons` and `Simulate Tunnel Signal Loss` toggles).
- **Persistent `Offline tunnel queue active` banner chip:** Scoped inside the Live Route Card A banner when tunnel simulation is toggled on instead of permanently occupying top chrome.
- **Separate `Reset bearing` map button:** Stitch Live Route uses the compact `2D/3D` top-right toggle plus `Layers`, `Zoom in`, `Zoom out`, and `Recenter` pills.
- **Verbose multi-row hospital filter bar & comparison table on `/hospitals`:** Replaced by Stitch's sleek top-center search + specialty dropdown capsule, monumental hero, 3-card lower glass trio, and bottom numbered hospital switcher dock.
- **Old `LiveRoutePage` / `HospitalsPage` / `ErPortalPage` legacy sub-components:** Pruned after PR #29 merged along with unused pre-Stitch shell (`AppShell`, `StitchTopBar`, `AuthModal`, `LandingPage`), unused `lib/format.ts` / `lib/utils.ts`, dead CSS rules, and unused UI dependencies. Shared live modules (`operational-store.ts`, `simulation-adapter.ts`, `er-helpers.ts`, `hospital-images.ts`, `stitch-data.ts`, `LiveRouteMap.tsx`, `StitchBrandMark.tsx`) remain intact.
