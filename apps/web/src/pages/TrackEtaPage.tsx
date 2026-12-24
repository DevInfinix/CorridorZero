import {
  Clock,
  CloudRain,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Link, useParams } from "react-router";
import { BrandMark } from "../components/BrandMark";
import { StatusBadge } from "../components/StatusBadge";
import { formatIsoTime, formatMinutes } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function TrackEtaPage() {
  const { token = "" } = useParams();
  const resolveTrackToken = useOperationalStore((s) => s.resolveTrackToken);
  const record = resolveTrackToken(token);

  return (
    <div className="min-h-screen bg-[var(--surface)] px-4 py-8 text-[var(--on-surface)] sm:px-6">
      <div className="mx-auto max-w-xl space-y-6">
        <header className="flex items-center justify-between border-b border-[var(--outline)] pb-4">
          <Link
            to="/"
            className="flex min-h-[44px] items-center gap-2.5 text-[var(--on-surface)]"
          >
            <BrandMark className="h-7 w-7 shrink-0" />
            <span className="text-base font-semibold tracking-tight">
              CorridorZero
            </span>
          </Link>
          <StatusBadge
            tone="emerald"
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
          >
            Privacy-safe link
          </StatusBadge>
        </header>

        {!record ? (
          <main className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-6">
            <StatusBadge
              tone="ochre"
              icon={<ShieldAlert className="h-3.5 w-3.5" />}
            >
              Link expired or not found
            </StatusBadge>
            <h1 className="mt-3 text-xl font-semibold text-[var(--on-surface)]">
              Transfer ETA token unavailable
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted-mineral)]">
              Tracking tokens expire automatically and never contain patient
              names, phone numbers, or clinical notes. Ask the ER coordinator
              for a fresh link if this transfer is still active.
            </p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link
                to="/"
                className="cz-press inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-4 text-sm font-semibold text-[var(--surface)]"
              >
                Return home
              </Link>
              <Link
                to="/er"
                className="cz-press inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--on-surface)]"
              >
                Open ER Portal
              </Link>
            </div>
          </main>
        ) : (
          <main className="space-y-4">
            <section className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  tone={
                    record.dataProvenance === "SIMULATION" ? "ochre" : "emerald"
                  }
                >
                  {record.dataProvenance === "SIMULATION"
                    ? "Simulated transfer"
                    : "Live transfer"}
                </StatusBadge>
                <span className="font-mono text-xs text-[var(--muted-mineral)]">
                  Token {record.token}
                </span>
              </div>

              <h1 className="mt-4 text-2xl font-semibold tracking-tight text-[var(--on-surface)]">
                {record.destinationName}
              </h1>
              <p className="mt-1.5 flex items-start gap-2 text-sm text-[var(--muted-mineral)]">
                <MapPin
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{record.destinationAddress}</span>
              </p>

              <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3.5">
                  <dt className="text-xs text-[var(--muted-mineral)]">
                    Estimated arrival
                  </dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-mono text-2xl font-semibold text-[var(--on-surface)] tabular-nums">
                    <Clock
                      className="h-4 w-4 shrink-0 text-[var(--surgical-emerald)]"
                      aria-hidden="true"
                    />
                    <span>{formatMinutes(record.etaSeconds)}</span>
                  </dd>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3.5">
                  <dt className="text-xs text-[var(--muted-mineral)]">
                    Bay status
                  </dt>
                  <dd className="mt-1 font-mono text-base font-semibold text-[var(--on-surface)]">
                    {record.bayStatus}
                  </dd>
                </div>
                <div className="col-span-2 rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3.5 sm:col-span-1">
                  <dt className="text-xs text-[var(--muted-mineral)]">
                    Bed status
                  </dt>
                  <dd className="mt-1 font-mono text-base font-semibold text-[var(--on-surface)]">
                    {record.lockState}
                  </dd>
                </div>
              </dl>

              {record.floodsActive && (
                <div className="cz-surface-tint-ochre mt-4 flex items-center gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-xs text-[var(--on-surface)]">
                  <CloudRain
                    className="h-4 w-4 shrink-0 text-[var(--tactical-ochre)]"
                    aria-hidden="true"
                  />
                  <span>
                    Monsoon flood detour penalties are factored into this ETA.
                  </span>
                </div>
              )}
            </section>

            <p className="text-xs leading-relaxed text-[var(--muted-mineral)]">
              DPDPA 2023 Sec 7(f) privacy notice: this page displays only
              destination facility, ETA, and bay status. No patient names,
              contact numbers, or clinical notes are exposed. Link expires{" "}
              <span className="font-mono text-[var(--on-surface)] tabular-nums">
                {formatIsoTime(record.expiresAt)}
              </span>
              .
            </p>
          </main>
        )}
      </div>
    </div>
  );
}
