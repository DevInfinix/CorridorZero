import {
  Activity,
  BellRing,
  Building2,
  CloudRain,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useOperationalStore, useShellSummary } from "../lib/operational-store";
import type { SessionRole, TrafficLevel } from "../lib/operational-types";
import { cn } from "../lib/utils";
import { BrandMark } from "./BrandMark";
import { SignInDialog } from "./SignInDialog";
import { StatusBadge } from "./StatusBadge";

const ROLE_LABELS: Record<SessionRole, string> = {
  PARAMEDIC: "Paramedic",
  ER_COORDINATOR: "ER Coordinator",
  DISPATCH_OPERATOR: "Dispatch Operator",
};

const NAV_ITEMS = [
  {
    to: "/route",
    label: "Live Route",
    icon: Navigation,
    badgeKey: "locks" as const,
  },
  {
    to: "/hospitals",
    label: "Hospitals",
    icon: Building2,
    badgeKey: "hospitals" as const,
  },
  {
    to: "/er",
    label: "ER Portal",
    icon: BellRing,
    badgeKey: "alerts" as const,
  },
] as const;

const TRAFFIC_OPTIONS: ReadonlyArray<{ value: TrafficLevel; label: string }> = [
  { value: "normal", label: "Normal" },
  { value: "congested", label: "Congested" },
  { value: "severe", label: "Severe" },
];

export function PortalShell() {
  const navigate = useNavigate();
  const summary = useShellSummary();
  const toggleFloods = useOperationalStore((s) => s.toggleFloods);
  const setTrafficLevel = useOperationalStore((s) => s.setTrafficLevel);
  const toggleOfflineQueued = useOperationalStore((s) => s.toggleOfflineQueued);
  const resetSimulation = useOperationalStore((s) => s.resetSimulation);
  const signOut = useOperationalStore((s) => s.signOut);
  const tickLocks = useOperationalStore((s) => s.tickLocks);
  const preAlerts = useOperationalStore((s) => s.preAlerts);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      tickLocks();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [tickLocks]);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [drawerOpen]);

  const badgeCount = (key: "locks" | "hospitals" | "alerts"): number => {
    if (key === "locks") {
      return summary.activeBedLocks;
    }
    if (key === "hospitals") {
      return summary.hospitalCount;
    }
    return summary.pendingPreAlerts;
  };

  const handleOpenSampleTracker = () => {
    const firstAlert = preAlerts[0];
    if (!firstAlert) {
      void navigate("/track/invalid-token");
      return;
    }
    const result = createTrackToken(firstAlert.alertId);
    setDrawerOpen(false);
    if (result.ok && result.data) {
      void navigate(`/track/${result.data.token}`);
    }
  };

  const renderControls = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--muted-mineral)]">
          Simulation environment
        </p>
        <button
          type="button"
          onClick={toggleFloods}
          aria-pressed={summary.floodsActive}
          className={cn(
            "cz-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 text-sm font-medium",
            summary.floodsActive
              ? "cz-surface-tint-ochre text-[var(--tactical-ochre)]"
              : "border-[var(--outline)] bg-[var(--surface)] text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]",
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-2 text-left">
            <CloudRain className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Flood overlay</span>
          </span>
          <span className="font-mono text-xs tabular-nums">
            {summary.floodsActive ? "ON" : "OFF"}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleOfflineQueued}
          aria-pressed={summary.offlineQueued}
          className={cn(
            "cz-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 text-sm font-medium",
            summary.offlineQueued
              ? "cz-surface-tint-ochre text-[var(--tactical-ochre)]"
              : "border-[var(--outline)] bg-[var(--surface)] text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]",
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-2 text-left">
            {summary.offlineQueued ? (
              <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Wifi className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">Offline queue</span>
          </span>
          <span className="font-mono text-xs tabular-nums">
            {summary.offlineQueued ? `${summary.queuedActionCount} Q` : "LIVE"}
          </span>
        </button>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-[var(--muted-mineral)]">
          Traffic load
        </legend>
        <div className="grid grid-cols-3 gap-1.5">
          {TRAFFIC_OPTIONS.map((option) => {
            const active = summary.trafficLevel === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setTrafficLevel(option.value)}
                aria-pressed={active}
                className={cn(
                  "cz-press inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] border px-2 text-xs font-medium",
                  active
                    ? "border-[var(--surgical-emerald)] bg-[var(--surface-elevated)] text-[var(--on-surface)]"
                    : "border-[var(--outline)] bg-[var(--surface)] text-[var(--muted-mineral)] hover:text-[var(--on-surface)]",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-2 border-t border-[var(--outline)] pt-4">
        <button
          type="button"
          onClick={handleOpenSampleTracker}
          className="cz-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
        >
          <span className="inline-flex items-center gap-2">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-[var(--surgical-emerald)]"
              aria-hidden="true"
            />
            <span>Open family ETA link</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            resetSimulation();
            setDrawerOpen(false);
          }}
          className="cz-press flex min-h-[44px] w-full items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--muted-mineral)] hover:bg-[var(--surface-elevated)] hover:text-[var(--on-surface)]"
        >
          <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Reset simulation</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--surface)] text-[var(--on-surface)]">
      <a href="#portal-main" className="cz-skip-link">
        Skip to portal content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Portal navigation"
        className="hidden w-64 shrink-0 flex-col border-r border-[var(--outline)] bg-[var(--surface-container)] lg:flex"
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-[var(--outline)] px-5">
          <Link
            to="/"
            className="flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-sm)] text-[var(--on-surface)]"
          >
            <BrandMark className="h-7 w-7 shrink-0" />
            <span className="text-base font-semibold tracking-tight">
              CorridorZero
            </span>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 p-3" aria-label="Primary portals">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count = badgeCount(item.badgeKey);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    "cz-press flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 text-sm font-medium",
                    isActive
                      ? "border-[var(--outline)] bg-[var(--surface-elevated)] text-[var(--on-surface)]"
                      : "border-transparent text-[var(--muted-mineral)] hover:bg-[var(--surface-elevated)] hover:text-[var(--on-surface)]",
                  )
                }
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                <span
                  className={cn(
                    "rounded-[var(--radius-sm)] border px-1.5 py-0.5 font-mono text-xs tabular-nums",
                    item.badgeKey === "alerts" && count > 0
                      ? "cz-surface-tint-vermilion text-[var(--signal-vermilion)]"
                      : "border-[var(--outline)] bg-[var(--surface)] text-[var(--muted-mineral)]",
                  )}
                >
                  {count}
                </span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[var(--outline)] p-4">
          {renderControls()}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-[var(--outline)] bg-[var(--surface-container)] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to="/"
              className="flex min-h-[44px] shrink-0 items-center gap-2 lg:hidden"
              aria-label="CorridorZero home"
            >
              <BrandMark className="h-7 w-7 shrink-0" />
            </Link>

            <StatusBadge
              tone="neutral"
              icon={<MapPin className="h-3.5 w-3.5" />}
              className="hidden sm:inline-flex"
            >
              Mumbai
            </StatusBadge>

            {summary.mode === "operations" && summary.session ? (
              <StatusBadge
                tone="emerald"
                icon={<ShieldCheck className="h-3.5 w-3.5" />}
              >
                <span className="sm:hidden">Preview</span>
                <span className="hidden sm:inline">Preview session</span>
              </StatusBadge>
            ) : (
              <StatusBadge
                tone="ochre"
                icon={<Activity className="h-3.5 w-3.5" />}
              >
                <span className="sm:hidden">Simulation</span>
                <span className="hidden sm:inline">Live simulation</span>
              </StatusBadge>
            )}

            {summary.offlineQueued && (
              <StatusBadge
                tone="ochre"
                icon={<WifiOff className="h-3.5 w-3.5" />}
                className="hidden md:inline-flex"
              >
                Offline queued ({summary.queuedActionCount})
              </StatusBadge>
            )}

            {summary.floodsActive && (
              <StatusBadge
                tone="vermilion"
                icon={<CloudRain className="h-3.5 w-3.5" />}
                className="hidden md:inline-flex"
              >
                Flood overlay active
              </StatusBadge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {summary.session ? (
              <div className="flex items-center gap-2">
                <span className="hidden text-right sm:block">
                  <span className="block text-xs font-semibold text-[var(--on-surface)]">
                    {summary.session.displayName}
                  </span>
                  <span className="block text-xs text-[var(--muted-mineral)]">
                    {ROLE_LABELS[summary.session.role]}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={signOut}
                  className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--signal-vermilion)] px-3.5 text-xs font-semibold text-[var(--surface)] hover:opacity-92"
              >
                <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open simulation controls menu"
              className="cz-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] text-[var(--on-surface)] hover:bg-[var(--surface-elevated)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main
          id="portal-main"
          className="mx-auto w-full max-w-[var(--max-shell-width)] flex-1 px-4 pt-5 pb-24 sm:px-6 lg:pb-8"
        >
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile portal navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-[var(--outline)] bg-[var(--surface-container)] lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const count = badgeCount(item.badgeKey);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  "flex min-h-[56px] flex-col items-center justify-center gap-1 px-2 text-xs font-medium",
                  isActive
                    ? "bg-[var(--surface-elevated)] text-[var(--surgical-emerald)]"
                    : "text-[var(--muted-mineral)]",
                )
              }
            >
              <span className="inline-flex items-center gap-1">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] tabular-nums">
                  {count}
                </span>
              </span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Mobile Controls Drawer */}
      {drawerOpen && (
        <div
          className="cz-dialog-backdrop fixed inset-0 z-50 flex justify-end lg:hidden"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDrawerOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Portal simulation controls"
            className="flex h-full w-full max-w-xs flex-col border-l border-[var(--outline)] bg-[var(--surface-container)] p-5"
          >
            <div className="mb-5 flex items-center justify-between border-b border-[var(--outline)] pb-3">
              <span className="text-sm font-semibold text-[var(--on-surface)]">
                Workspace controls
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close workspace controls"
                className="cz-press inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] text-[var(--on-surface)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto">{renderControls()}</div>
          </div>
        </div>
      )}

      <SignInDialog open={signInOpen} onClose={() => setSignInOpen(false)} />
    </div>
  );
}
