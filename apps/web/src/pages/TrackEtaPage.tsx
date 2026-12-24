import { Link, useParams } from "react-router";
import { CorridorMark } from "../components/StitchTopBar";
import { formatMinutes } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function TrackEtaPage() {
  const { token = "" } = useParams();
  const resolveTrackToken = useOperationalStore((s) => s.resolveTrackToken);
  const record = resolveTrackToken(token);

  return (
    <div className="spatial-grid-stage relative flex min-h-dvh w-full flex-col items-center justify-center overflow-x-clip p-4 text-on-surface">
      <div
        className="spatial-grid-lines pointer-events-none fixed inset-0 opacity-40"
        aria-hidden="true"
      />

      <main className="liquid-glass relative z-10 flex w-full max-w-md flex-col gap-4 rounded-3xl p-6">
        <div className="flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2 text-on-surface">
            <CorridorMark />
            <span className="text-[14px] tracking-tight">
              <span className="font-normal">Corridor</span>
              <span className="font-light text-muted-mineral">Zero</span>
            </span>
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
            Family ETA Tracker
          </span>
        </div>

        {record ? (
          <div className="matte-card flex flex-col gap-3 rounded-2xl p-4">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 rounded-full bg-surgical-emerald"
                aria-hidden="true"
              />
              <span className="text-[12px] font-medium text-surgical-emerald">
                ER Team {record.bayStatus}
              </span>
            </div>
            <div>
              <h1 className="text-[18px] font-medium leading-snug text-on-surface">
                En route to {record.destinationName}
              </h1>
              <p className="mt-1 text-[12px] text-muted-mineral">
                {record.destinationAddress}
              </p>
            </div>
            <div className="text-[28px] font-light text-on-surface tabular-nums">
              {formatMinutes(record.etaSeconds)}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-[70%] rounded-full bg-surgical-emerald" />
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.07em] text-tactical-ochre">
              Simulated transfer · No personal patient identifiers exposed
            </p>
          </div>
        ) : (
          <div className="matte-card flex flex-col gap-2 rounded-2xl p-4">
            <h1 className="text-[16px] font-medium text-on-surface">
              Tracking link expired or invalid
            </h1>
            <p className="text-[12px] leading-relaxed text-muted-mineral">
              Family ETA tokens are temporary and only valid inside the active
              simulation session.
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
