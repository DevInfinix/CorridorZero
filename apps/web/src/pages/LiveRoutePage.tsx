import {
  ArrowLeftRight,
  Clock,
  CloudRain,
  LockKeyhole,
  Send,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { ShellHeader } from "../components/PlaceholderNotice";
import { StatusBadge } from "../components/StatusBadge";
import {
  formatCoordinates,
  formatCountdownMs,
  formatMinutes,
} from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function LiveRoutePage() {
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const activeIncident = useOperationalStore((s) => s.activeIncident);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const environment = useOperationalStore((s) => s.environment);
  const voiceTriage = useOperationalStore((s) => s.voiceTriage);
  const redirectBed = useOperationalStore((s) => s.redirectBed);
  const holdBed = useOperationalStore((s) => s.holdBed);
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const submitVoiceTriage = useOperationalStore((s) => s.submitVoiceTriage);
  const setFloodsActive = useOperationalStore((s) => s.setFloodsActive);
  const sendPreAlert = useOperationalStore((s) => s.sendPreAlert);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [commandInput, setCommandInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const selectedHospital =
    hospitals.find((h) => h.staticData.id === selectedHospitalId) ??
    hospitals[0];
  const alternateHospital =
    hospitals.find(
      (h) => h.staticData.id !== selectedHospitalId && h.readiness.eligible,
    ) ?? hospitals.find((h) => h.staticData.id !== selectedHospitalId);

  const activeLock = bedLocks.find(
    (l) =>
      l.hospital_id === selectedHospitalId &&
      (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
  );

  const remainingMs =
    activeLock?.lock_expires_at !== null &&
    activeLock?.lock_expires_at !== undefined
      ? Math.max(0, Date.parse(activeLock.lock_expires_at) - nowMs)
      : 0;

  const handleOverride = () => {
    if (!alternateHospital) {
      return;
    }
    if (activeLock) {
      const result = redirectBed(
        activeLock.bed_id,
        alternateHospital.staticData.id,
        "1-tap override from Live Route shell",
      );
      setFeedback(
        result.ok
          ? `Redirected soft-lock to ${alternateHospital.staticData.short_name}.`
          : (result.error ?? "Override failed."),
      );
      return;
    }
    const result = selectHospital(alternateHospital.staticData.id);
    setFeedback(
      result.ok
        ? `Switched destination to ${alternateHospital.staticData.short_name}.`
        : (result.error ?? "Switch failed."),
    );
  };

  const handleHoldCurrent = () => {
    if (!selectedHospital) {
      return;
    }
    const result = holdBed(selectedHospital.staticData.id);
    setFeedback(
      result.ok
        ? `15-minute soft-lock placed at ${selectedHospital.staticData.short_name}.`
        : (result.error ?? "Could not lock bed."),
    );
  };

  const handleCommandSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = submitVoiceTriage(commandInput, "text");
    if (!result.ok || !result.data) {
      setFeedback(result.error ?? "Command could not be parsed.");
      return;
    }
    if (result.data.intent === "ACTIVATE_FLOODS") {
      setFloodsActive(true);
    } else if (result.data.intent === "CLEAR_FLOODS") {
      setFloodsActive(false);
    } else if (
      result.data.intent === "OVERRIDE_HOSPITAL" &&
      result.data.targetHospitalId
    ) {
      selectHospital(result.data.targetHospitalId);
    } else if (
      result.data.intent === "HOLD_BED" &&
      result.data.targetHospitalId
    ) {
      holdBed(result.data.targetHospitalId);
    } else if (result.data.intent === "SEND_PRE_ALERT") {
      sendPreAlert({
        hospitalId: result.data.targetHospitalId ?? selectedHospitalId,
      });
    }
    setFeedback(result.data.summary);
    setCommandInput("");
  };

  return (
    <div className="space-y-6">
      <ShellHeader
        milestoneLabel="Shell ready for Issue #13"
        title="Live Route"
        description="Full map routing, flood-polygon detours, and corridor breadcrumbs ship in Issue #13. This shell binds directly to the shared operational store so route, bed lock, and ER state stay synchronized."
        actions={
          <button
            type="button"
            onClick={handleOverride}
            disabled={!alternateHospital}
            className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--on-surface)] hover:border-[var(--signal-vermilion)] disabled:opacity-50"
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Choose another hospital</span>
          </button>
        }
      />

      {environment.offlineQueued && (
        <div
          role="status"
          className="cz-surface-tint-ochre flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm text-[var(--on-surface)]"
        >
          <WifiOff
            className="h-4 w-4 shrink-0 text-[var(--tactical-ochre)]"
            aria-hidden="true"
          />
          <span>
            Offline tunnel queue active. State transitions remain queued locally
            until connectivity resumes.
          </span>
        </div>
      )}

      {selectedHospital && (
        <section className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--muted-mineral)]">
                  Assigned receiving facility (Rank #
                  {selectedHospital.readiness.rank})
                </p>
                <h2 className="mt-1 text-xl font-semibold text-[var(--on-surface)]">
                  {selectedHospital.staticData.short_name}
                </h2>
                <p className="mt-1 text-sm text-[var(--muted-mineral)]">
                  {selectedHospital.staticData.address}
                </p>
              </div>
              <StatusBadge
                tone={
                  selectedHospital.readiness.ttdc.t_flood_penalty_seconds > 0
                    ? "ochre"
                    : selectedHospital.readiness.data_provenance ===
                        "SIMULATION"
                      ? "ochre"
                      : "emerald"
                }
                icon={
                  selectedHospital.readiness.ttdc.t_flood_penalty_seconds >
                  0 ? (
                    <CloudRain className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldAlert className="h-3.5 w-3.5" />
                  )
                }
              >
                {selectedHospital.readiness.data_provenance === "SIMULATION"
                  ? `Sim (${selectedHospital.readiness.confidence_tier})`
                  : selectedHospital.readiness.confidence_tier}
              </StatusBadge>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3">
                <dt className="text-xs text-[var(--muted-mineral)]">TTDC</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-[var(--on-surface)] tabular-nums">
                  {formatMinutes(
                    selectedHospital.readiness.ttdc.ttdc_total_seconds,
                  )}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3">
                <dt className="text-xs text-[var(--muted-mineral)]">Travel</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-[var(--on-surface)] tabular-nums">
                  {formatMinutes(
                    selectedHospital.readiness.ttdc.t_travel_seconds,
                  )}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3">
                <dt className="text-xs text-[var(--muted-mineral)]">
                  Flood delay
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-[var(--on-surface)] tabular-nums">
                  {formatMinutes(
                    selectedHospital.readiness.ttdc.t_flood_penalty_seconds,
                  )}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--outline)] bg-[var(--surface)] p-3">
                <dt className="text-xs text-[var(--muted-mineral)]">
                  Sim beds free
                </dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-[var(--on-surface)] tabular-nums">
                  {selectedHospital.readiness.available_icu_beds ?? 0}
                </dd>
              </div>
            </dl>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[var(--outline)] pt-4">
              <div className="font-mono text-xs text-[var(--muted-mineral)] tabular-nums">
                {formatCoordinates(
                  selectedHospital.staticData.location.coordinates[0],
                  selectedHospital.staticData.location.coordinates[1],
                )}
              </div>
              <span className="text-xs text-[var(--muted-mineral)]">
                Unit{" "}
                <span className="font-mono text-[var(--on-surface)]">
                  {activeIncident.ambulanceUnitId}
                </span>
              </span>
              <span className="text-xs text-[var(--muted-mineral)]">
                Transfer{" "}
                <span className="font-mono text-[var(--on-surface)]">
                  {activeIncident.transferId}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--muted-mineral)]">
                  ICU bed soft-lock
                </span>
                <StatusBadge
                  tone={
                    activeLock?.state === "CONFIRMED"
                      ? "emerald"
                      : activeLock?.state === "SOFT_LOCKED"
                        ? "ochre"
                        : "neutral"
                  }
                  icon={<LockKeyhole className="h-3.5 w-3.5" />}
                >
                  {activeLock ? activeLock.state : "Unlocked"}
                </StatusBadge>
              </div>

              <div className="mt-3 flex items-baseline gap-2">
                <Clock
                  className="h-4 w-4 self-center text-[var(--muted-mineral)]"
                  aria-hidden="true"
                />
                <span className="font-mono text-3xl font-semibold text-[var(--on-surface)] tabular-nums">
                  {activeLock?.state === "CONFIRMED"
                    ? "HELD"
                    : activeLock?.state === "SOFT_LOCKED"
                      ? formatCountdownMs(remainingMs)
                      : "--:--"}
                </span>
              </div>
              <p className="mt-1.5 text-xs text-[var(--muted-mineral)]">
                {activeLock?.state === "CONFIRMED"
                  ? "Confirmed by receiving ER coordinator."
                  : activeLock?.state === "SOFT_LOCKED"
                    ? "15-minute reservation expires automatically if unconfirmed."
                    : "No active reservation on this facility."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {!activeLock && (
                <button
                  type="button"
                  onClick={handleHoldCurrent}
                  className="cz-press inline-flex min-h-[44px] w-full items-center justify-center rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-4 text-sm font-semibold text-[var(--surface)]"
                >
                  Hold ICU bed (15 min)
                </button>
              )}
              <Link
                to="/hospitals"
                className="cz-press inline-flex min-h-[44px] w-full items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
              >
                Compare all {hospitals.length} hospitals
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-5">
        <h2 className="text-sm font-semibold text-[var(--on-surface)]">
          Quick triage command (text fallback)
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted-mineral)]">
          Try{" "}
          <code className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[var(--on-surface)]">
            activate floods
          </code>
          ,{" "}
          <code className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[var(--on-surface)]">
            clear floods
          </code>
          ,{" "}
          <code className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[var(--on-surface)]">
            switch to KEM Hospital
          </code>
          , or{" "}
          <code className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[var(--on-surface)]">
            send pre-alert
          </code>
          . Raw phone numbers and 12-digit IDs are rejected automatically.
        </p>
        <form
          onSubmit={handleCommandSubmit}
          className="mt-3 flex flex-col gap-2.5 sm:flex-row"
        >
          <label htmlFor="triage-command-input" className="sr-only">
            Triage command
          </label>
          <input
            id="triage-command-input"
            type="text"
            value={commandInput}
            onChange={(event) => setCommandInput(event.target.value)}
            placeholder="Enter a triage command"
            className="min-h-[44px] flex-1 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-sm text-[var(--on-surface)] placeholder:text-[var(--muted-mineral)]"
          />
          <button
            type="submit"
            className="cz-press inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--signal-vermilion)] px-4 text-sm font-semibold text-[var(--surface)]"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Run command</span>
          </button>
        </form>
        {(feedback || voiceTriage.parsedCommand) && (
          <p
            role="status"
            className="mt-3 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted-mineral)]"
          >
            {feedback ?? voiceTriage.parsedCommand?.summary}
          </p>
        )}
      </section>
    </div>
  );
}
