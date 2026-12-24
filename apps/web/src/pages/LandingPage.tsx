import {
  Activity,
  ArrowRight,
  LockKeyhole,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { BrandMark } from "../components/BrandMark";
import { SignInDialog } from "../components/SignInDialog";
import { StatusBadge } from "../components/StatusBadge";
import { useOperationalStore } from "../lib/operational-store";
import type { SessionRole } from "../lib/operational-types";

function destinationForRole(role: SessionRole): string {
  if (role === "ER_COORDINATOR") {
    return "/er";
  }
  if (role === "DISPATCH_OPERATOR") {
    return "/hospitals";
  }
  return "/route";
}

export function LandingPage() {
  const navigate = useNavigate();
  const cityMeta = useOperationalStore((s) => s.cityMeta);
  const hospitalCount = useOperationalStore((s) => s.hospitals.length);
  const setMode = useOperationalStore((s) => s.setMode);
  const [signInOpen, setSignInOpen] = useState(false);

  const handleExploreSimulation = () => {
    setMode("simulation");
    void navigate("/route");
  };

  return (
    <div className="min-h-screen bg-[var(--surface)] text-[var(--on-surface)]">
      <a href="#entry-main" className="cz-skip-link">
        Skip to entry options
      </a>

      <main
        id="entry-main"
        className="mx-auto flex min-h-screen w-full max-w-[var(--max-shell-width)] flex-col"
      >
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--outline)] px-5 sm:px-8">
          <div className="flex items-center gap-2.5">
            <BrandMark className="h-7 w-7 shrink-0" />
            <span className="text-base font-semibold tracking-tight text-[var(--on-surface)]">
              CorridorZero
            </span>
          </div>
          <StatusBadge tone="neutral" icon={<MapPin className="h-3.5 w-3.5" />}>
            Mumbai City Pack
          </StatusBadge>
        </header>

        <div className="grid flex-1 grid-cols-1 lg:grid-cols-2">
          {/* Left Panel: Live Sandbox */}
          <section
            aria-labelledby="sandbox-heading"
            className="cz-panel-grid relative flex flex-col justify-between gap-8 border-b border-[var(--outline)] bg-[var(--surface)] p-6 sm:p-10 lg:border-r lg:border-b-0 lg:p-14"
          >
            <div className="max-w-lg space-y-5">
              <StatusBadge
                tone="ochre"
                icon={<Activity className="h-3.5 w-3.5" />}
              >
                Simulated capacity and tracks
              </StatusBadge>

              <h1
                id="sandbox-heading"
                className="text-3xl leading-[1.12] font-semibold tracking-tight text-[var(--on-surface)] [overflow-wrap:break-word] sm:text-4xl lg:text-[2.75rem]"
              >
                Emergency transfers routed past floods and full ICUs.
              </h1>

              <p className="text-base leading-relaxed text-[var(--muted-mineral)]">
                Test ambulance routing, 15-minute ICU bed soft-locks, and ER
                pre-alerts inside an isolated Mumbai sandbox.
              </p>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleExploreSimulation}
                  className="cz-press inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-6 text-sm font-semibold text-[var(--surface)] hover:opacity-92"
                >
                  <span>Explore Live Simulation</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>

            <dl className="grid max-w-lg grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface-container)] p-3.5">
                <dt className="text-xs text-[var(--muted-mineral)]">
                  Verified hospitals
                </dt>
                <dd className="mt-1 font-mono text-2xl font-semibold text-[var(--on-surface)] tabular-nums">
                  {hospitalCount}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface-container)] p-3.5">
                <dt className="text-xs text-[var(--muted-mineral)]">
                  Flood zones
                </dt>
                <dd className="mt-1 font-mono text-2xl font-semibold text-[var(--on-surface)] tabular-nums">
                  {cityMeta.floodZones.length}
                </dd>
              </div>
              <div className="col-span-2 rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface-container)] p-3.5 sm:col-span-1">
                <dt className="text-xs text-[var(--muted-mineral)]">
                  EMS corridors
                </dt>
                <dd className="mt-1 font-mono text-2xl font-semibold text-[var(--on-surface)] tabular-nums">
                  {cityMeta.corridors.length}
                </dd>
              </div>
            </dl>
          </section>

          {/* Right Panel: Operational Platform */}
          <section
            aria-labelledby="operations-heading"
            className="flex flex-col justify-between gap-8 bg-[var(--surface-container)] p-6 sm:p-10 lg:p-14"
          >
            <div className="max-w-lg space-y-5">
              <StatusBadge
                tone="emerald"
                icon={<LockKeyhole className="h-3.5 w-3.5" />}
              >
                Role-scoped preview access
              </StatusBadge>

              <h2
                id="operations-heading"
                className="text-3xl leading-[1.12] font-semibold tracking-tight text-[var(--on-surface)] [overflow-wrap:break-word] sm:text-4xl lg:text-[2.75rem]"
              >
                Operational platform for crews and ER bays.
              </h2>

              <p className="text-base leading-relaxed text-[var(--muted-mineral)]">
                Enter as Paramedic, ER Coordinator, or Dispatch Operator to
                coordinate handoffs across the shared portal state.
              </p>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setSignInOpen(true)}
                  className="cz-press inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-[var(--radius-sm)] bg-[var(--signal-vermilion)] px-6 text-sm font-semibold text-[var(--surface)] hover:opacity-92"
                >
                  <span>Sign In to Operations</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="max-w-lg space-y-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface-elevated)] p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--on-surface)]">
                  <ShieldAlert
                    className="h-4 w-4 shrink-0 text-[var(--tactical-ochre)]"
                    aria-hidden="true"
                  />
                  <span>Data provenance</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-mineral)]">
                  Static facility records verified{" "}
                  <span className="font-mono tabular-nums text-[var(--on-surface)]">
                    {cityMeta.verifiedAt}
                  </span>{" "}
                  from public sources. Live ICU beds, traffic, and auth connect
                  in Milestone M2.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--muted-mineral)]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0 text-[var(--surgical-emerald)]"
                    aria-hidden="true"
                  />
                  <span>DPDPA 2023 Sec 7(f)</span>
                </span>
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span>Helplines</span>
                  {cityMeta.emergencyNumbers.map((item) => (
                    <span
                      key={item.number}
                      className="rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[var(--on-surface)] tabular-nums"
                    >
                      {item.number}
                    </span>
                  ))}
                </span>
              </div>
            </div>
          </section>
        </div>
      </main>

      <SignInDialog
        open={signInOpen}
        onClose={() => setSignInOpen(false)}
        onSuccess={(role) => {
          void navigate(destinationForRole(role));
        }}
      />
    </div>
  );
}
