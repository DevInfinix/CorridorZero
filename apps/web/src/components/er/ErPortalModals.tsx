import { formatMmSs } from "../../lib/stitch-data";
import type { StitchErCase } from "../../lib/stitch-data";

interface ErPortalModalsProps {
  activeCase: Pick<StitchErCase, "unitId" | "redirectTarget">;
  activeHospitalName: string;
  activeSeconds: number;
  familyOpen: boolean;
  setFamilyOpen: (open: boolean) => void;
  callOpen: boolean;
  setCallOpen: (open: boolean) => void;
  redirectOpen: boolean;
  setRedirectOpen: (open: boolean) => void;
  appendLog: (text: string) => void;
  showToast: (text: string, tone?: "emerald" | "amber" | "crimson") => void;
}

export function ErPortalModals({
  activeCase,
  activeHospitalName,
  activeSeconds,
  familyOpen,
  setFamilyOpen,
  callOpen,
  setCallOpen,
  redirectOpen,
  setRedirectOpen,
  appendLog,
  showToast,
}: ErPortalModalsProps) {
  return (
    <>
      {/* Family Live Tracker Preview Modal */}
      {familyOpen ? (
        <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="liquid-glass rounded-[2.25rem] w-[min(21rem,90vw)] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="text-[0.75rem] font-medium text-silver">
                Family Live Tracker · Preview
              </span>
              <button
                type="button"
                onClick={() => setFamilyOpen(false)}
                className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster text-[0.875rem]"
              >
                ✕
              </button>
            </div>
            <div className="rounded-[1.25rem] bg-[#0B100F] border border-white/[0.08] p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald shadow-[0_0_8px_#30D590]" />
                <span className="text-[0.8125rem] font-medium text-alabaster">
                  {`${activeCase.unitId} · Arriving`}
                </span>
              </div>
              <div className="text-[2.2rem] font-light text-alabaster tabular-nums leading-none">
                {formatMmSs(activeSeconds)}
              </div>
              <p className="text-[0.72rem] text-silver leading-relaxed">
                {activeHospitalName} emergency bay is preparing for arrival.
                Zero clinical jargon shared.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFamilyOpen(false);
                showToast("Family tracking link copied", "emerald");
              }}
              className="liquid-cta h-10 rounded-pill text-[0.8125rem] font-semibold"
            >
              Copy Tracking Link
            </button>
          </div>
        </div>
      ) : null}

      {/* Call Crew Modal */}
      {callOpen ? (
        <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="liquid-glass rounded-card w-[min(22rem,92vw)] p-5 flex flex-col items-center gap-3 text-center">
            <div className="w-full flex items-center justify-between">
              <span className="text-[0.72rem] font-medium uppercase tracking-wider text-silver">
                Ambulance Radio Patch
              </span>
              <button
                type="button"
                onClick={() => setCallOpen(false)}
                className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
              >
                ✕
              </button>
            </div>
            <div className="text-[1.15rem] font-medium text-alabaster">
              {`${activeCase.unitId} Crew Channel`}
            </div>
            <p className="text-[0.8rem] text-emerald font-mono">
              Patch Ready · Low-Latency Simulation
            </p>
            <button
              type="button"
              onClick={() => setCallOpen(false)}
              className="w-full h-9 rounded-pill bg-crimson/25 hover:bg-crimson/40 border border-crimson/45 text-[0.78rem] font-medium text-alabaster transition-colors mt-1"
            >
              Close Patch
            </button>
          </div>
        </div>
      ) : null}

      {/* Redirect Confirmation Modal */}
      {redirectOpen ? (
        <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="liquid-glass rounded-card w-[min(24rem,92vw)] p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[0.95rem] font-medium text-alabaster">
                Confirm Ambulance Redirect
              </h2>
              <button
                type="button"
                onClick={() => setRedirectOpen(false)}
                className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
              >
                ✕
              </button>
            </div>
            <p className="text-[0.8rem] text-silver leading-relaxed">
              {`Redirect ${activeCase.unitId} to ${activeCase.redirectTarget} and notify the crew immediately on Live Route.`}
            </p>
            <button
              type="button"
              onClick={() => {
                setRedirectOpen(false);
                appendLog(
                  `${activeCase.unitId} redirected to ${activeCase.redirectTarget}`,
                );
                showToast(
                  `Redirect sent: ${activeCase.unitId} → ${activeCase.redirectTarget}`,
                  "crimson",
                );
              }}
              className="h-10 rounded-pill bg-crimson hover:bg-crimson/90 text-alabaster text-[0.85rem] font-semibold transition-colors"
            >
              Confirm Redirect &amp; Reroute Live Route
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
