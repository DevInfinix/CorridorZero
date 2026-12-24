import { ArrowUpRight, Navigation } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatMinutes, formatMinutesSeconds } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function LiveRoutePage() {
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const activeIncident = useOperationalStore((s) => s.activeIncident);
  const environment = useOperationalStore((s) => s.environment);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const holdBed = useOperationalStore((s) => s.holdBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const [feedback, setFeedback] = useState<string | null>(null);

  const selected =
    hospitals.find((h) => h.staticData.id === selectedHospitalId) ??
    hospitals[0];
  const backups = hospitals
    .filter((h) => h.staticData.id !== selected?.staticData.id)
    .slice(0, 2);

  const activeLock = selected
    ? bedLocks.find(
        (l) =>
          l.hospital_id === selected.staticData.id &&
          (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
      )
    : undefined;

  function handleLockToggle() {
    if (!selected) {
      return;
    }
    if (activeLock) {
      const res = releaseBed(activeLock.bed_id, "Released from Live Route");
      setFeedback(
        res.ok
          ? `Released lock on ${selected.staticData.short_name}.`
          : (res.error ?? "Unable to release lock."),
      );
      return;
    }
    const res = holdBed(selected.staticData.id);
    setFeedback(
      res.ok
        ? `Simulated ICU soft-lock held at ${selected.staticData.short_name}.`
        : (res.error ?? "Unable to hold bed."),
    );
  }

  if (!selected) {
    return (
      <div className="liquid-glass my-auto self-center rounded-3xl p-6 text-center text-[13px] text-muted-mineral">
        No City Pack hospitals loaded.
      </div>
    );
  }

  const etaSeconds = selected.readiness.ttdc.t_travel_seconds;
  const ttdcSeconds = selected.readiness.ttdc.ttdc_total_seconds;
  const freeBeds = selected.readiness.available_icu_beds ?? 0;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-between gap-3">
      {/* Main Spatial Row: Left floating glass rail + unobstructed central map slot */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[clamp(19rem,24vw,22.5rem)_minmax(0,1fr)]">
        {/* Left Floating Glass Rail (clean-live-route.html geometry) */}
        <aside
          aria-label="Readiness matching rail"
          className="flex flex-col gap-2.5"
        >
          <section className="liquid-glass flex flex-col gap-3 rounded-3xl p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-signal-vermilion"
                    aria-hidden="true"
                  />
                  <h1 className="truncate text-[14px] font-medium text-on-surface">
                    {activeIncident.chiefComplaint}
                  </h1>
                </div>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
                  {activeIncident.ambulanceUnitId} · {activeIncident.acuity} ·
                  Simulation
                </p>
              </div>
              <span className="rounded-full border border-surgical-emerald/35 bg-surgical-emerald/12 px-2 py-0.5 font-mono text-[10px] uppercase text-surgical-emerald whitespace-nowrap">
                {environment.offlineQueued ? "Cached" : "Ready"}
              </span>
            </div>

            {environment.floodsActive ? (
              <div className="crimson-wash rounded-[10px] px-3 py-2 text-[12px] leading-snug text-on-surface">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-signal-vermilion block">
                  Flood Detour Active
                </span>
                Routing around active monsoon polygons in Mumbai City Pack.
              </div>
            ) : null}

            <div className="emerald-lock-card flex flex-col gap-2 rounded-[10px] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                    Selected Destination
                  </span>
                  <h2 className="truncate text-[16px] font-medium text-on-surface">
                    {selected.staticData.short_name}
                  </h2>
                </div>
                <span className="font-mono text-[10px] uppercase text-surgical-emerald whitespace-nowrap">
                  {activeLock ? activeLock.state : `${freeBeds} ICU`}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-[32px] font-light leading-none tracking-tight text-on-surface tabular-nums">
                  {formatMinutes(etaSeconds)}
                </span>
                <span className="font-mono text-[10px] uppercase text-muted-mineral tabular-nums">
                  TTDC {formatMinutesSeconds(ttdcSeconds)}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 font-mono text-[10px] uppercase text-muted-mineral">
                <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-on-surface">
                  {freeBeds} ICU Sim
                </span>
                <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5">
                  Traffic: {environment.trafficLevel}
                </span>
              </div>
            </div>

            {feedback ? (
              <p
                role="status"
                className="matte-card rounded-[10px] px-3 py-2 text-[11px] text-on-surface"
              >
                {feedback}
              </p>
            ) : null}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleLockToggle}
                className="liquid-cta flex min-h-11 w-full items-center justify-center rounded-full px-4 text-[13px] font-semibold"
              >
                {activeLock ? "Release ICU Lock" : "Hold ICU Bed"}
              </button>

              <div className="flex items-center justify-between gap-2">
                <Link
                  to="/hospitals"
                  className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] px-3 text-[12px] font-medium text-muted-mineral transition-colors hover:bg-white/[0.09] hover:text-on-surface"
                >
                  Choose another hospital
                </Link>
                <Link
                  to="/er"
                  className="flex min-h-11 items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.09] whitespace-nowrap"
                >
                  <span>ER View</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>

          {/* Compact Backup Hospital Pills */}
          <div className="flex flex-col gap-2">
            {backups.map((hospital) => (
              <button
                key={hospital.staticData.id}
                type="button"
                onClick={() => {
                  selectHospital(hospital.staticData.id);
                  setFeedback(
                    `Switched active route to ${hospital.staticData.short_name}.`,
                  );
                }}
                className="liquid-pill flex min-h-11 w-full items-center justify-between gap-2 rounded-full px-3.5 text-left transition-colors hover:bg-white/[0.08]"
              >
                <span className="truncate text-[12px] font-medium text-on-surface">
                  {hospital.staticData.short_name}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted-mineral tabular-nums">
                  {formatMinutes(hospital.readiness.ttdc.t_travel_seconds)} ·{" "}
                  {hospital.readiness.available_icu_beds ?? 0} ICU
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Open Central Map Stage Slot (ready for #13 MapLibre GL 3D map) */}
        <section
          aria-label="Corridor map stage"
          className="flex min-h-[260px] flex-col items-center justify-center rounded-3xl border border-dashed border-outline/80 p-6 text-center"
        >
          <div className="smoked-pill flex flex-col items-center gap-2 rounded-2xl px-5 py-4">
            <Navigation
              className="h-5 w-5 text-signal-vermilion"
              aria-hidden="true"
            />
            <p className="text-[13px] font-medium text-on-surface">
              3D Mumbai Corridor Canvas
            </p>
            <p className="max-w-xs font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
              Shell slot ready for MapLibre GL layer (#13) ·{" "}
              {activeIncident.originLabel} → {selected.staticData.short_name}
            </p>
          </div>
        </section>
      </div>

      {/* Bottom Floating Telemetry Dock Strip */}
      <footer className="smoked-pill flex flex-wrap items-center justify-center gap-x-3 gap-y-1 self-center rounded-full px-4 py-2 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
        <span>Origin: {activeIncident.originLabel}</span>
        <span aria-hidden="true">·</span>
        <span className="text-on-surface">
          ETA {formatMinutes(etaSeconds)} · Sim Mode
        </span>
        <span aria-hidden="true">·</span>
        <span>Floods: {environment.floodsActive ? "ON" : "OFF"}</span>
      </footer>
    </div>
  );
}
