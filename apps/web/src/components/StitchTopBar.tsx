import { ChevronDown, Droplets, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router";
import { useOperationalStore, useShellSummary } from "../lib/operational-store";
import type { SessionRole, TrafficLevel } from "../lib/operational-types";
import { AuthModal } from "./AuthModal";

const NAV_ITEMS = [
  { to: "/route", label: "Live Route" },
  { to: "/hospitals", label: "Hospitals" },
  { to: "/er", label: "ER Portal" },
] as const;

const NEXT_TRAFFIC: Record<TrafficLevel, TrafficLevel> = {
  normal: "congested",
  congested: "severe",
  severe: "normal",
};

const ROLE_LABELS: Record<SessionRole, string> = {
  PARAMEDIC: "Paramedic",
  ER_COORDINATOR: "ER Coord",
  DISPATCH_OPERATOR: "Dispatch",
};

export function CorridorMark() {
  return (
    <svg
      className="h-4 w-6 shrink-0 text-on-surface"
      viewBox="0 0 32 22"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 19L11 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M11 19L17 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M24 4.5C27.5 4.5 29.5 7.2 29.5 11C29.5 14.8 27.5 17.5 24 17.5C20.5 17.5 18.5 14.8 18.5 11C18.5 8.8 19.3 6.9 20.6 5.7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StitchTopBar() {
  const summary = useShellSummary();
  const toggleFloods = useOperationalStore((s) => s.toggleFloods);
  const setTrafficLevel = useOperationalStore((s) => s.setTrafficLevel);
  const toggleOfflineQueued = useOperationalStore((s) => s.toggleOfflineQueued);
  const floodZoneCount = useOperationalStore(
    (s) => s.cityMeta.floodZones.length,
  );

  const [conditionsOpen, setConditionsOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!conditionsOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !event.composedPath().includes(popoverRef.current)
      ) {
        setConditionsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConditionsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [conditionsOpen]);

  const cityLabel = summary.cityName.split(" ")[0] ?? summary.cityName;
  const modeLabel = summary.session ? "Preview Ops" : "Simulation";
  const conditionText = summary.floodsActive
    ? `${cityLabel} · ${modeLabel} · Flood Detours`
    : `${cityLabel} · ${modeLabel}`;

  return (
    <>
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left Island: Brand + Horizontal Glass Pill Tabs */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 pointer-events-auto">
          <Link
            to="/"
            className="liquid-pill flex min-h-11 items-center gap-2 rounded-full px-3.5 text-on-surface transition-colors hover:bg-white/[0.06]"
          >
            <CorridorMark />
            <span className="text-[15px] tracking-tight whitespace-nowrap">
              <span className="font-normal">Corridor</span>
              <span className="font-light text-muted-mineral">Zero</span>
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="liquid-pill flex min-h-11 items-center gap-0.5 rounded-full p-1"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex min-h-9 items-center rounded-full px-3 text-[12px] sm:px-3.5 sm:text-[13px] whitespace-nowrap transition-colors ${
                    isActive
                      ? "liquid-tab-active font-medium text-on-surface"
                      : "font-normal text-muted-mineral hover:text-on-surface"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Center Island: Mode & Conditions Capsule + Popover */}
        <div
          ref={popoverRef}
          className="relative hidden lg:block pointer-events-auto"
        >
          <button
            type="button"
            onClick={() => setConditionsOpen((prev) => !prev)}
            aria-expanded={conditionsOpen}
            className="liquid-pill flex min-h-11 items-center gap-2 rounded-full px-4 text-[12px] text-on-surface transition-colors hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Droplets
              className={`h-3.5 w-3.5 shrink-0 ${
                summary.floodsActive
                  ? "text-signal-vermilion"
                  : "text-surgical-emerald"
              }`}
              aria-hidden="true"
            />
            <span>{conditionText}</span>
            <ChevronDown
              className="h-3.5 w-3.5 text-muted-mineral"
              aria-hidden="true"
            />
          </button>

          {conditionsOpen ? (
            <div className="liquid-glass absolute left-1/2 top-[calc(100%+8px)] z-40 w-72 -translate-x-1/2 rounded-[20px] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
                  Environment &amp; Provenance
                </span>
                <span className="rounded-full bg-tactical-ochre/15 px-2 py-0.5 font-mono text-[10px] uppercase text-tactical-ochre">
                  Simulated
                </span>
              </div>
              <p className="matte-card rounded-[10px] px-3 py-2 text-[11px] leading-relaxed text-muted-mineral">
                Verified Mumbai City Pack geography ({summary.hospitalCount}{" "}
                hospitals, {floodZoneCount} flood zones). Bed availability and
                ambulance telemetry are simulated.
              </p>
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] uppercase">
                <button
                  type="button"
                  onClick={toggleFloods}
                  className="matte-card min-h-11 rounded-[10px] px-2 text-center text-on-surface transition-colors hover:bg-surface-elevated"
                >
                  Floods
                  <span
                    className={`block ${
                      summary.floodsActive
                        ? "text-arterial-crimson"
                        : "text-muted-mineral"
                    }`}
                  >
                    {summary.floodsActive ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTrafficLevel(NEXT_TRAFFIC[summary.trafficLevel])
                  }
                  className="matte-card min-h-11 rounded-[10px] px-2 text-center text-on-surface transition-colors hover:bg-surface-elevated"
                >
                  Traffic
                  <span className="block text-tactical-ochre">
                    {summary.trafficLevel}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={toggleOfflineQueued}
                  className="matte-card min-h-11 rounded-[10px] px-2 text-center text-on-surface transition-colors hover:bg-surface-elevated"
                >
                  Offline
                  <span
                    className={`block ${
                      summary.offlineQueued
                        ? "text-tactical-ochre"
                        : "text-surgical-emerald"
                    }`}
                  >
                    {summary.offlineQueued ? "QUEUED" : "LIVE"}
                  </span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right Island: Environment Toggles + Role / Sign-In CTA */}
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <div
            className="liquid-pill flex min-h-11 items-center gap-0.5 rounded-full p-1"
            role="group"
            aria-label="Simulation environment toggles"
          >
            <button
              type="button"
              onClick={toggleFloods}
              aria-pressed={summary.floodsActive}
              className={`flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                summary.floodsActive
                  ? "bg-white/[0.12] text-on-surface"
                  : "text-muted-mineral hover:text-on-surface"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  summary.floodsActive
                    ? "bg-arterial-crimson"
                    : "bg-recessed-slate"
                }`}
                aria-hidden="true"
              />
              <span>Floods</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTrafficLevel(NEXT_TRAFFIC[summary.trafficLevel])
              }
              title={`Cycle traffic (${summary.trafficLevel})`}
              className="flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium text-on-surface transition-colors hover:bg-white/[0.08] whitespace-nowrap"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  summary.trafficLevel === "severe"
                    ? "bg-arterial-crimson"
                    : summary.trafficLevel === "congested"
                      ? "bg-tactical-ochre"
                      : "bg-surgical-emerald"
                }`}
                aria-hidden="true"
              />
              <span className="capitalize">{summary.trafficLevel}</span>
            </button>

            <button
              type="button"
              onClick={toggleOfflineQueued}
              aria-pressed={summary.offlineQueued}
              className={`flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                summary.offlineQueued
                  ? "bg-tactical-ochre/20 text-tactical-ochre"
                  : "text-muted-mineral hover:text-on-surface"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  summary.offlineQueued
                    ? "bg-tactical-ochre"
                    : "bg-recessed-slate"
                }`}
                aria-hidden="true"
              />
              <span>Offline</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAuthOpen(true)}
            className={
              summary.session
                ? "liquid-pill flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.08] whitespace-nowrap"
                : "liquid-cta flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold whitespace-nowrap"
            }
          >
            {summary.session ? (
              <>
                <ShieldCheck
                  className="h-3.5 w-3.5 text-surgical-emerald"
                  aria-hidden="true"
                />
                <span>{ROLE_LABELS[summary.session.role]}</span>
              </>
            ) : (
              <>
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </div>
      </header>

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </>
  );
}
