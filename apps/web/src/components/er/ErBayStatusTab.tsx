import { Minus, Plus, RefreshCw } from "lucide-react";
import type { CapacityAdjusterItem, ErBaySlot } from "./er-helpers";

interface ErBayStatusTabProps {
  hospitalName: string;
  bays: ReadonlyArray<ErBaySlot>;
  capacity: ReadonlyArray<CapacityAdjusterItem>;
  onCycleBayStatus: (bayId: string) => void;
  onAssignUnit: (bayId: string) => void;
  onAdjustCapacity: (key: CapacityAdjusterItem["key"], delta: number) => void;
  onPublishCapacity: () => void;
}

export function ErBayStatusTab({
  hospitalName,
  bays,
  capacity,
  onCycleBayStatus,
  onAssignUnit,
  onAdjustCapacity,
  onPublishCapacity,
}: ErBayStatusTabProps) {
  return (
    <section
      aria-label="Emergency bay status and capacity adjusters"
      className="flex flex-col gap-3"
    >
      {/* Live Capacity & Stock Adjusters (Simulated) */}
      <article className="liquid-glass flex flex-col gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-medium text-on-surface">
                Capacity &amp; Stock Adjusters · {hospitalName}
              </h2>
              <span className="rounded-full border border-tactical-ochre/35 bg-tactical-ochre/12 px-2.5 py-0.5 font-mono text-[10px] uppercase text-tactical-ochre">
                Simulation
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-muted-mineral">
              Adjustments update session readiness telemetry and log to the Bed
              Log.
            </p>
          </div>
          <button
            type="button"
            onClick={onPublishCapacity}
            className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-4 text-[12px] font-semibold whitespace-nowrap"
          >
            Publish Update
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {capacity.map((item) => (
            <div
              key={item.key}
              className="matte-card flex flex-col justify-between gap-3 rounded-[14px] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted-mineral">
                  {item.label}
                </span>
                <span className="font-mono text-[10px] uppercase text-recessed-slate">
                  {item.unit}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onAdjustCapacity(item.key, -1)}
                  aria-label={`Decrease ${item.label}`}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-on-surface transition-colors hover:bg-white/[0.14]"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="font-mono text-[24px] font-light text-on-surface tabular-nums">
                  {item.count}
                </span>
                <button
                  type="button"
                  onClick={() => onAdjustCapacity(item.key, 1)}
                  aria-label={`Increase ${item.label}`}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-on-surface transition-colors hover:bg-white/[0.14]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </article>

      {/* 3 Interactive Bay Status Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {bays.map((bay) => {
          const badgeTone =
            bay.status === "Ready"
              ? "border-surgical-emerald/35 bg-surgical-emerald/15 text-surgical-emerald"
              : bay.status === "Preparing"
                ? "border-signal-vermilion/35 bg-signal-vermilion/15 text-signal-vermilion"
                : "border-arterial-crimson/35 bg-arterial-crimson/15 text-arterial-crimson";
          return (
            <article
              key={bay.id}
              className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-medium text-on-surface">
                  {bay.name}
                </h3>
                <button
                  type="button"
                  onClick={() => onCycleBayStatus(bay.id)}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-[11px] font-mono uppercase transition-colors ${badgeTone}`}
                >
                  <span>{bay.status}</span>
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
              <div>
                <div className="text-[13px] font-medium text-on-surface">
                  {bay.unitLabel}
                </div>
                <div className="mt-0.5 text-[12px] text-muted-mineral">
                  {bay.teamLabel}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onCycleBayStatus(bay.id)}
                  className="flex min-h-11 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12]"
                >
                  Cycle Status
                </button>
                <button
                  type="button"
                  onClick={() => onAssignUnit(bay.id)}
                  className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold"
                >
                  Assign Unit
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
