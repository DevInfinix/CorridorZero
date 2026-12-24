import { Outlet } from "react-router";
import { useShellSummary } from "../lib/operational-store";
import { StitchTopBar } from "./StitchTopBar";

export function AppShell() {
  const { offlineQueued, queuedActionCount } = useShellSummary();

  return (
    <div className="spatial-grid-stage relative flex min-h-dvh w-full flex-col overflow-x-clip text-on-surface">
      <a href="#main-content" className="cz-skip-link">
        Skip to main content
      </a>

      {/* Subtle ambient basalt grid backdrop */}
      <div
        className="spatial-grid-lines pointer-events-none fixed inset-0 opacity-45"
        aria-hidden="true"
      />
      <div
        className="cinema-vignette pointer-events-none fixed inset-0"
        aria-hidden="true"
      />

      {/* Responsive floating HUD wrapper */}
      <div className="relative z-10 flex min-h-dvh w-full flex-col gap-3 p-3 sm:p-4 lg:p-5">
        <StitchTopBar />

        {offlineQueued ? (
          <div
            role="status"
            aria-live="polite"
            className="smoked-pill flex flex-wrap items-center justify-between gap-2 self-start rounded-full border-tactical-ochre/35 px-3.5 py-2 text-[11px] font-mono uppercase tracking-[0.06em] text-tactical-ochre"
          >
            <span className="inline-flex items-center gap-2">
              <span
                className="h-1.5 w-1.5 rounded-full bg-tactical-ochre"
                aria-hidden="true"
              />
              <span>Offline tunnel queue active</span>
            </span>
            <span className="text-on-surface tabular-nums">
              {queuedActionCount} queued
            </span>
          </div>
        ) : null}

        <main
          id="main-content"
          className="flex min-h-0 flex-1 flex-col outline-none"
          tabIndex={-1}
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
