import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { formatMinutes, formatSpecialtyLabel } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function HospitalsPage() {
  const navigate = useNavigate();
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const holdBed = useOperationalStore((s) => s.holdBed);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentIndex = Math.max(
    0,
    hospitals.findIndex((h) => h.staticData.id === selectedHospitalId),
  );
  const current = hospitals[currentIndex] ?? hospitals[0];

  if (!current) {
    return (
      <div className="liquid-glass my-auto self-center rounded-3xl p-6 text-center text-[13px] text-muted-mineral">
        No hospitals available in the active City Pack.
      </div>
    );
  }

  function stepHospital(delta: number) {
    const nextIdx =
      (currentIndex + delta + hospitals.length) % hospitals.length;
    const next = hospitals[nextIdx];
    if (next) {
      selectHospital(next.staticData.id);
      setFeedback(null);
    }
  }

  function handleHold() {
    const res = holdBed(current.staticData.id);
    setFeedback(
      res.ok
        ? `Held simulated ICU soft-lock at ${current.staticData.short_name}.`
        : (res.error ?? "No beds available."),
    );
  }

  const freeIcu = current.readiness.available_icu_beds ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4 pt-2 sm:pt-4">
      {/* Monumental Hero (clean-hospitals.html geometry) */}
      <section className="flex flex-col gap-2 px-1 sm:px-3">
        <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
          Mumbai City Pack · Hospital Readiness Catalog (#14 slot)
        </p>
        <h1 className="font-display text-[clamp(3rem,8vw,6.25rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-on-surface">
          {current.staticData.short_name}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-mineral">
          <span className="inline-flex items-center gap-2 text-on-surface">
            <span
              className={`h-2 w-2 rounded-full ${
                freeIcu > 0 ? "bg-surgical-emerald" : "bg-arterial-crimson"
              }`}
              aria-hidden="true"
            />
            <span>
              {formatMinutes(current.readiness.ttdc.t_travel_seconds)} away
            </span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{current.staticData.ownership}</span>
          <span className="smoked-pill rounded-full px-3 py-1 font-mono text-[10px] uppercase text-tactical-ochre">
            Simulated Capacity · {freeIcu} ICU Free
          </span>
        </div>
      </section>

      {/* Lower-Third Floating Liquid Glass Trio */}
      <section
        aria-label="Hospital readiness details"
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
      >
        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-medium text-on-surface">
              Live Readiness
            </h2>
            <span className="font-mono text-[10px] uppercase text-muted-mineral">
              Simulation
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[28px] font-light leading-none text-on-surface tabular-nums">
                {freeIcu} / {current.simulatedBedCapacity}
              </div>
              <div className="mt-1 text-[11px] text-muted-mineral">
                Simulated ICU
              </div>
            </div>
            <div>
              <div className="text-[28px] font-light leading-none text-on-surface tabular-nums">
                {current.staticData.specialties.length}
              </div>
              <div className="mt-1 text-[11px] text-muted-mineral">
                Specialties
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {current.staticData.specialties.slice(0, 4).map((spec) => (
              <span
                key={spec}
                className="matte-card rounded-full px-2.5 py-1 text-[11px] text-on-surface"
              >
                {formatSpecialtyLabel(spec)}
              </span>
            ))}
          </div>
        </article>

        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-medium text-on-surface">
              Fastest Safe Arrival
            </h2>
            <span className="rounded-full border border-signal-vermilion/35 bg-signal-vermilion/15 px-2.5 py-0.5 font-mono text-[10px] uppercase text-on-surface">
              TTDC Ranked
            </span>
          </div>
          <div>
            <div className="text-[32px] font-light leading-none text-on-surface tabular-nums">
              {formatMinutes(current.readiness.ttdc.t_travel_seconds)}
            </div>
            <p className="mt-1.5 text-[12px] text-muted-mineral">
              Total TTDC:{" "}
              {formatMinutes(current.readiness.ttdc.ttdc_total_seconds)}{" "}
              including queue &amp; risk adjustments.
            </p>
          </div>
          {feedback ? (
            <p
              role="status"
              className="matte-card rounded-[10px] px-3 py-1.5 text-[11px] text-on-surface"
            >
              {feedback}
            </p>
          ) : null}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                void navigate("/route");
              }}
              className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold"
            >
              Route Ambulance
            </button>
            <button
              type="button"
              onClick={handleHold}
              className="flex min-h-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12]"
            >
              Hold ICU Bed
            </button>
          </div>
        </article>

        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div>
            <h2 className="text-[14px] font-medium text-on-surface">
              Emergency Desk &amp; Location
            </h2>
            <p className="mt-1 text-[12px] text-muted-mineral">
              {current.staticData.address}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="matte-card flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3 text-[12px]">
              <span className="text-muted-mineral">ER Line</span>
              <span className="font-mono text-on-surface tabular-nums">
                {current.staticData.phone_emergency ??
                  current.staticData.phone_boardline ??
                  "Not listed"}
              </span>
            </div>
            <Link
              to="/er"
              className="matte-card flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3 text-[12px] text-on-surface transition-colors hover:bg-surface-elevated"
            >
              <span>Open ER Portal Desk</span>
              <span className="text-muted-mineral">↗</span>
            </Link>
          </div>
        </article>
      </section>

      {/* Bottom Floating Hospital Switcher Dock */}
      <footer className="flex items-center justify-center">
        <div className="liquid-pill flex max-w-full items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={() => stepHospital(-1)}
            aria-label="Previous hospital"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-mineral transition-colors hover:bg-white/[0.1] hover:text-on-surface"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-0.5 overflow-x-auto">
            {hospitals.slice(0, 6).map((h) => {
              const active = h.staticData.id === current.staticData.id;
              return (
                <button
                  key={h.staticData.id}
                  type="button"
                  onClick={() => {
                    selectHospital(h.staticData.id);
                    setFeedback(null);
                  }}
                  aria-pressed={active}
                  className={`flex min-h-9 shrink-0 items-center rounded-full px-3 text-[12px] whitespace-nowrap transition-colors ${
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
          <button
            type="button"
            onClick={() => stepHospital(1)}
            aria-label="Next hospital"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-mineral transition-colors hover:bg-white/[0.1] hover:text-on-surface"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
}
