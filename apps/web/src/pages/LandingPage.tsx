import { ArrowRight, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { AuthModal } from "../components/AuthModal";
import { CorridorMark } from "../components/StitchTopBar";
import { useOperationalStore, useShellSummary } from "../lib/operational-store";

export function LandingPage() {
  const navigate = useNavigate();
  const setMode = useOperationalStore((s) => s.setMode);
  const { cityName, hospitalCount, floodsActive, session } = useShellSummary();
  const [authOpen, setAuthOpen] = useState(false);

  function handleExploreSimulation() {
    setMode("simulation");
    void navigate("/route");
  }

  return (
    <div className="spatial-grid-stage relative flex min-h-dvh w-full flex-col overflow-x-clip text-on-surface">
      <div
        className="spatial-grid-lines pointer-events-none fixed inset-0 opacity-45"
        aria-hidden="true"
      />
      <div
        className="cinema-vignette pointer-events-none fixed inset-0"
        aria-hidden="true"
      />

      <div className="relative z-10 flex min-h-dvh w-full flex-col justify-between p-4 sm:p-6">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="liquid-pill flex min-h-11 items-center gap-2 rounded-full px-3.5">
            <CorridorMark />
            <span className="text-[15px] tracking-tight">
              <span className="font-normal">Corridor</span>
              <span className="font-light text-muted-mineral">Zero</span>
            </span>
          </div>

          <div className="smoked-pill flex min-h-11 items-center gap-2 rounded-full px-3.5 font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                floodsActive ? "bg-signal-vermilion" : "bg-surgical-emerald"
              }`}
              aria-hidden="true"
            />
            <span>{cityName.split(" ")[0] ?? cityName} · Simulation</span>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center py-8">
          <section
            aria-label="CorridorZero entry"
            className="liquid-glass flex w-full max-w-xl flex-col gap-5 rounded-3xl p-6 sm:p-8"
          >
            <div className="flex flex-col gap-2">
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.09em] text-muted-mineral">
                Basalt &amp; Signal · Inter-Hospital Transfer Command
              </p>
              <h1 className="font-display text-[clamp(2.5rem,7vw,4.5rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-on-surface">
                CorridorZero
              </h1>
              <p className="max-w-md text-[14px] font-light leading-relaxed text-muted-mineral">
                Flood-aware emergency routing, atomic ICU bed soft-locks, and
                real-time ER pre-alerts across verified hospital corridors.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleExploreSimulation}
                className="liquid-cta flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[13px] font-semibold"
              >
                <span>Explore Live Simulation</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="liquid-pill flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[13px] font-medium text-on-surface transition-colors hover:bg-white/[0.08]"
              >
                <ShieldCheck
                  className="h-4 w-4 text-surgical-emerald"
                  aria-hidden="true"
                />
                <span>
                  {session
                    ? "Manage Operations Session"
                    : "Sign In to Operations"}
                </span>
              </button>
            </div>

            <div className="matte-card flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-[0.07em] text-muted-mineral">
              <span>{hospitalCount} Verified Hospitals · City Pack</span>
              <span className="text-tactical-ochre">
                Beds &amp; Tracks Simulated
              </span>
            </div>
          </section>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-recessed-slate">
          <span>DPDPA 2023 Sec 7(f) · Clinical Fields Only</span>
          <span>Live API &amp; Role Auth in Milestone M2</span>
        </footer>
      </div>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={() => {
          void navigate("/route");
        }}
      />
    </div>
  );
}
