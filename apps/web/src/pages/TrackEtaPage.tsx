import { Droplets, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { StitchBrandMark } from "../components/StitchBrandMark";
import {
  CORRIDOR_STEPS,
  projectFamilyEtaView,
} from "../components/er/er-helpers";
import { useOperationalStore } from "../lib/operational-store";

export function TrackEtaPage() {
  const { token = "" } = useParams();
  const hospitals = useOperationalStore((s) => s.hospitals);
  const ambulanceUnitId = useOperationalStore(
    (s) => s.activeIncident.ambulanceUnitId,
  );
  const resolveTrackToken = useOperationalStore((s) => s.resolveTrackToken);
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const record = resolveTrackToken(token);
  const destinationHospital = record
    ? hospitals.find((h) => h.staticData.id === record.destinationHospitalId)
    : undefined;
  const view = record
    ? projectFamilyEtaView(record, destinationHospital, ambulanceUnitId)
    : null;

  return (
    <div className="spatial-grid-stage relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-clip p-4 text-on-surface">
      <div
        className="spatial-grid-lines pointer-events-none fixed inset-0 opacity-40"
        aria-hidden="true"
      />

      <main className="liquid-glass relative z-10 flex w-full max-w-md flex-col gap-4 rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/"
            className="flex min-h-11 items-center gap-2 text-on-surface"
          >
            <StitchBrandMark className="h-4 w-6" />
            <span className="text-[14px] tracking-tight">
              <span className="font-normal">Corridor</span>
              <span className="font-light text-muted-mineral">Zero</span>
            </span>
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
            Family ETA Tracker
          </span>
        </div>

        {view ? (
          <div className="matte-card flex flex-col gap-4 rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[12px] font-medium text-surgical-emerald">
                <span
                  className="h-2 w-2 rounded-full bg-surgical-emerald"
                  aria-hidden="true"
                />
                <span>{view.corridorStepLabel}</span>
              </span>
              <span className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] uppercase text-on-surface">
                {view.transferAlias}
              </span>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                Destination Hospital
              </p>
              <h1 className="mt-1 text-[18px] font-medium leading-snug text-on-surface">
                {view.destinationName}
              </h1>
              <p className="mt-0.5 text-[12px] text-muted-mineral">
                {view.destinationWard}
              </p>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                  Estimated Arrival
                </p>
                <div className="text-[32px] font-light leading-tight text-on-surface tabular-nums">
                  {view.etaLabel}
                </div>
              </div>
              <span className="rounded-full border border-surgical-emerald/35 bg-surgical-emerald/12 px-2.5 py-1 font-mono text-[10px] uppercase text-surgical-emerald">
                Bay {view.bayStatus}
              </span>
            </div>

            {/* 4-Step Corridor Status Indicator */}
            <ol
              aria-label="Transfer progress steps"
              className="grid grid-cols-4 gap-1.5"
            >
              {CORRIDOR_STEPS.map((step, index) => {
                const reached = index <= view.corridorStepIndex;
                return (
                  <li key={step} className="flex flex-col gap-1.5">
                    <div
                      className={`h-1.5 w-full rounded-full ${
                        reached ? "bg-surgical-emerald" : "bg-white/10"
                      }`}
                    />
                    <span
                      className={`truncate font-mono text-[10px] uppercase ${
                        reached ? "text-on-surface" : "text-recessed-slate"
                      }`}
                    >
                      {step}
                    </span>
                  </li>
                );
              })}
            </ol>

            {view.floodsActive ? (
              <div className="flex items-center gap-2 rounded-[12px] border border-arterial-crimson/35 bg-arterial-crimson/12 px-3 py-2 text-[11px] text-on-surface">
                <Droplets
                  className="h-4 w-4 shrink-0 text-arterial-crimson"
                  aria-hidden="true"
                />
                <span>
                  Flood-safe detour active along the Mumbai emergency corridor.
                </span>
              </div>
            ) : null}

            <div className="flex items-start gap-2 border-t border-white/[0.08] pt-3 text-[11px] leading-relaxed text-muted-mineral">
              <ShieldCheck
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surgical-emerald"
                aria-hidden="true"
              />
              <span>
                <strong className="font-medium text-tactical-ochre">
                  Simulation
                </strong>{" "}
                · Coarse corridor status only. No patient name, phone number,
                address, or clinical notes are exposed on this link.
              </span>
            </div>
          </div>
        ) : (
          <div className="matte-card flex flex-col gap-2 rounded-2xl p-5">
            <h1 className="text-[16px] font-medium text-on-surface">
              Tracking link expired or invalid
            </h1>
            <p className="text-[12px] leading-relaxed text-muted-mineral">
              Family ETA tokens are temporary, contain no personal identifiers,
              and only resolve inside an active session.
            </p>
          </div>
        )}

        <Link
          to="/"
          className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-4 text-[13px] font-semibold"
        >
          Return to CorridorZero
        </Link>
      </main>
    </div>
  );
}
