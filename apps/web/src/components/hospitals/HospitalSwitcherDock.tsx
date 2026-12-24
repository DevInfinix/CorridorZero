import { ChevronLeft, ChevronRight, List, X } from "lucide-react";
import { useEffect } from "react";
import type { BedLock } from "../../../../../packages/contracts/src/index";
import { formatMinutes } from "../../lib/format";
import type { HospitalRecord } from "../../lib/operational-types";
import {
  findActiveLockForHospital,
  formatOwnershipLabel,
  getWindowedHospitals,
} from "./hospital-utils";

interface HospitalSwitcherDockProps {
  hospitals: ReadonlyArray<HospitalRecord>;
  totalHospitalCount: number;
  currentId: string;
  currentIndex: number;
  bedLocks: ReadonlyArray<BedLock>;
  directoryOpen: boolean;
  onToggleDirectory: () => void;
  onCloseDirectory: () => void;
  onStep: (delta: number) => void;
  onSelect: (hospitalId: string) => void;
}

export function HospitalSwitcherDock({
  hospitals,
  totalHospitalCount,
  currentId,
  currentIndex,
  bedLocks,
  directoryOpen,
  onToggleDirectory,
  onCloseDirectory,
  onStep,
  onSelect,
}: HospitalSwitcherDockProps) {
  useEffect(() => {
    if (!directoryOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseDirectory();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [directoryOpen, onCloseDirectory]);

  const windowed = getWindowedHospitals(hospitals, currentIndex, 5);

  return (
    <footer className="relative z-20 flex flex-col items-center gap-2">
      {/* Expandable Scrollable Directory covering all 24 filtered hospitals */}
      {directoryOpen ? (
        <div className="z-40 w-full max-w-4xl lg:absolute lg:bottom-[calc(100%+10px)] lg:left-1/2 lg:w-[min(56rem,calc(100vw-3rem))] lg:-translate-x-1/2">
          <div
            role="dialog"
            aria-label="All matching hospitals"
            style={{ backgroundColor: "rgba(9, 12, 11, 0.92)" }}
            className="liquid-glass w-full rounded-3xl p-3 sm:p-4"
          >
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <div>
                <h2 className="text-[13px] font-medium text-on-surface">
                  Hospital Directory
                </h2>
                <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral">
                  {hospitals.length} matching of {totalHospitalCount} verified
                  facilities · Simulated capacity shown
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseDirectory}
                aria-label="Close hospital directory"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-on-surface transition-colors hover:bg-white/[0.14]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="thin-scroll grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {hospitals.map((h) => {
                const active = h.staticData.id === currentId;
                const freeIcu = h.readiness.available_icu_beds ?? 0;
                const lock = findActiveLockForHospital(
                  bedLocks,
                  h.staticData.id,
                );
                return (
                  <button
                    key={h.staticData.id}
                    type="button"
                    onClick={() => {
                      onSelect(h.staticData.id);
                      onCloseDirectory();
                    }}
                    aria-pressed={active}
                    className={`flex min-h-14 flex-col justify-between gap-1 rounded-[12px] px-3 py-2 text-left transition-colors ${
                      active
                        ? "emerald-lock-card text-on-surface"
                        : "matte-card text-on-surface hover:bg-surface-elevated"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-[12px] font-medium">
                        {h.staticData.short_name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-mineral">
                        #{h.readiness.rank}
                      </span>
                    </div>
                    <div className="flex w-full flex-wrap items-center justify-between gap-1 text-[10px] text-muted-mineral">
                      <span className="truncate">
                        {formatOwnershipLabel(h.staticData.ownership)} ·{" "}
                        {h.staticData.ward_or_zone}
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          lock
                            ? "text-surgical-emerald"
                            : freeIcu > 0
                              ? "text-on-surface"
                              : "text-arterial-crimson"
                        }`}
                      >
                        {lock ? "LOCKED" : `${freeIcu} ICU`} ·{" "}
                        {formatMinutes(h.readiness.ttdc.ttdc_total_seconds)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Floating Bottom Switcher Rail */}
      <div className="flex w-full flex-wrap items-center justify-center gap-2">
        <div className="liquid-pill flex max-w-full items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={hospitals.length <= 1}
            aria-label="Previous hospital"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-mineral transition-colors hover:bg-white/[0.1] hover:text-on-surface disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            className="hidden items-center gap-0.5 md:flex"
            role="group"
            aria-label="Quick hospital switcher"
          >
            {windowed.map((h) => {
              const active = h.staticData.id === currentId;
              return (
                <button
                  key={h.staticData.id}
                  type="button"
                  onClick={() => onSelect(h.staticData.id)}
                  aria-pressed={active}
                  className={`flex min-h-11 shrink-0 items-center rounded-full px-3 text-[12px] whitespace-nowrap transition-colors ${
                    active
                      ? "liquid-tab-active font-medium text-on-surface"
                      : "text-muted-mineral hover:text-on-surface"
                  }`}
                >
                  {h.staticData.short_name}
                </button>
              );
            })}
          </div>

          <span className="px-2 font-mono text-[11px] tabular-nums text-muted-mineral md:hidden">
            {currentIndex + 1} / {hospitals.length}
          </span>

          <button
            type="button"
            onClick={() => onStep(1)}
            disabled={hospitals.length <= 1}
            aria-label="Next hospital"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-mineral transition-colors hover:bg-white/[0.1] hover:text-on-surface disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleDirectory}
          aria-expanded={directoryOpen}
          className="liquid-pill inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.08]"
        >
          <List className="h-3.5 w-3.5 text-muted-mineral" aria-hidden="true" />
          <span className="tabular-nums">
            {directoryOpen ? "Hide list" : `All ${hospitals.length}`}
          </span>
        </button>

        <span className="hidden font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral xl:inline">
          Use ← → keys to step
        </span>
      </div>
    </footer>
  );
}
