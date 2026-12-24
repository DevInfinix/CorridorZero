> **Related docs:** [AGENTS.md](../AGENTS.md) (rules, skills, and gates) | [Architecture](architecture.md) (system design and routing) | [Ops & Roadmap](ops-and-roadmap.md) (milestones, worktrees, and models)

# CorridorZero Design System

CorridorZero interfaces run inside moving ambulances and bright or dimmed emergency department bays. High-contrast dark surfaces, calm typography, and unambiguous status cues beat decorative chrome every time.

## 1. Color Tokens (`:root`)

Define these tokens once at `:root`. Never scatter one-off hex colors across components.

```css
:root {
  /* Surfaces */
  --surface: #090C0B;
  --surface-container: #121816;
  --surface-elevated: #18201D;

  /* Foreground & Structure */
  --on-surface: #F1F3F2;
  --muted-mineral: #8E9B97;
  --recessed-slate: #57635F;
  --outline: #252E2B;

  /* Semantic Accents */
  --surgical-emerald: #2FD18C; /* Confirmed, clear corridor, ready bay */
  --signal-vermilion: #E86F3A; /* Active alert, primary urgent action */
  --tactical-ochre: #D9A13B;   /* Degraded signal, soft-lock expiring, flood caution */
  --arterial-crimson: #DC4C4C; /* Critical acuity, blocked road, lock conflict */
}
```

Usage constraints:

- Pair every semantic color with visible text or an icon. Never rely on color alone for clinical or connectivity status.
- Reserve `--signal-vermilion` and `--arterial-crimson` for genuine urgency, alerts, and destructive or override actions. Do not tint static chrome with warning hues.
- Keep backgrounds flat across the three neutral surface tiers (`--surface` -> `--surface-container` -> `--surface-elevated`) separated by `1px solid var(--outline)` hairlines rather than heavy shadows or stacked glass blur.

## 2. Typography

- **UI and Display:** `Manrope` (weights 400, 500, 600, 700) for labels, headings, hospital names, and clinical instructions.
- **Numeric and Telemetry:** `JetBrains Mono` (weights 400, 500, 600) with `font-variant-numeric: tabular-nums` for ETA countdowns, bed counts, coordinates, soft-lock TTL timers, and vitals bands.

Tabular numerals prevent horizontal jitter while countdowns tick inside moving vehicles.

## 3. Minimal Split-Screen Landing (`/`)

The entry route (`/`) avoids marketing clutter and splits cleanly into two honest entry paths:

- **Left panel (Live Sandbox):** Launches an isolated interactive simulation preloaded with verified Mumbai City Pack geography and synthetic incident scenarios. Primary action label: **`Explore Live Simulation`**. A persistent badge notes that live bed availability and ambulance tracks are simulated.
- **Right panel (Operational Platform):** Routes authenticated hospital, dispatch, and ambulance personnel into live operations. Primary action label: **`Sign In to Operations`**.

Keep the landing page single-viewport on desktop without stacked feature mosaics, fake metrics, or fabricated testimonials. On narrow viewports, stack the two panels vertically with generous padding and 44x44px minimum button heights.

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
