import {
  Activity,
  ArrowUpRight,
  Check,
  Phone,
  Repeat2,
  ShieldCheck,
} from "lucide-react";
import type { BedLock } from "../../../../../packages/contracts/src/index";
import type {
  BayChecklistKey,
  HospitalRecord,
  PreAlertRecord,
} from "../../lib/operational-types";
import { deriveVitalsForAlert, formatPhoneTelHref } from "./er-helpers";

interface ErIncomingPanelsProps {
  alert: PreAlertRecord;
  hospital: HospitalRecord;
  lock: BedLock | undefined;
  backupHospital: HospitalRecord | undefined;
  originLabel: string;
  pulseOffset: number;
  onAcknowledge: () => void;
  onToggleChecklist: (itemKey: BayChecklistKey) => void;
  onConfirmBed: () => void;
  onHoldBed: () => void;
  onReleaseBed: () => void;
  onOpenRedirect: () => void;
  onSimulateContention: () => void;
  onOpenFamilyPreview: () => void;
}

const ECG_WAVE_PATH =
  "M0 34 H32 L38 28 L44 34 H56 L62 42 L68 10 L74 48 L80 32 L92 34 H132 L138 28 L144 34 H156 L162 42 L168 10 L174 48 L180 32 L192 34 H232 L238 28 L244 34 H256 L262 42 L268 10 L274 48 L280 32 L292 34 H332 L338 28 L344 34 H356 L362 42 L368 10 L374 48 L380 32 L392 34 H432 L438 28 L444 34 H456 L462 42 L468 10 L474 48 L480 32 L492 34 H532 L538 28 L544 34 H556 L562 42 L568 10 L574 48 L580 32 L592 34 H600";

export function ErIncomingPanels({
  alert,
  hospital,
  lock,
  backupHospital,
  originLabel,
  pulseOffset,
  onAcknowledge,
  onToggleChecklist,
  onConfirmBed,
  onHoldBed,
  onReleaseBed,
  onOpenRedirect,
  onSimulateContention,
  onOpenFamilyPreview,
}: ErIncomingPanelsProps) {
  const vitals = deriveVitalsForAlert(alert, pulseOffset);
  const completedCount = alert.checklist.filter(
    (item) => item.completed,
  ).length;
  const erPhone =
    hospital.staticData.phone_emergency ?? hospital.staticData.phone_boardline;
  const canConfirm = lock?.state === "SOFT_LOCKED";
  const isConfirmed = lock?.state === "CONFIRMED";
  const canRelease =
    lock?.state === "SOFT_LOCKED" || lock?.state === "CONFIRMED";
  const canHold =
    !lock || lock.state === "RELEASED" || lock.state === "EXPIRED";

  return (
    <section
      aria-label="Incoming transfer preparation console"
      className="grid grid-cols-1 gap-3 md:grid-cols-3"
    >
      {/* CARD 1: PATIENT BRIEF (Clinical-Only, PII Scrubbed) */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-medium text-on-surface">
            Patient Brief
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/[0.09] bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] uppercase text-muted-mineral whitespace-nowrap">
            <ShieldCheck
              className="h-3 w-3 text-surgical-emerald"
              aria-hidden="true"
            />
            <span>Clinical Only</span>
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="text-[18px] font-light leading-snug text-on-surface">
            {alert.acuity.replaceAll("_", "-")} ·{" "}
            {alert.requiredCapability.toUpperCase()}
          </div>
          <p className="text-[13px] leading-relaxed text-muted-mineral">
            {alert.scrubbedSummary}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[12px] text-on-surface">
          {vitals.preHospitalTags.map((tag) => (
            <div
              key={tag}
              className="matte-card flex items-center gap-1.5 rounded-[10px] px-2.5 py-2"
            >
              <Check
                className="h-3.5 w-3.5 shrink-0 text-surgical-emerald"
                aria-hidden="true"
              />
              <span className="truncate">{tag}</span>
            </div>
          ))}
        </div>

        <div className="matte-card flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[11px] text-muted-mineral">
          <span className="truncate">{originLabel}</span>
          {erPhone ? (
            <a
              href={formatPhoneTelHref(erPhone)}
              className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-surgical-emerald hover:underline"
            >
              <Phone className="h-3 w-3" aria-hidden="true" />
              <span>{erPhone}</span>
            </a>
          ) : (
            <span className="font-mono text-[10px] uppercase text-recessed-slate">
              No public ER line
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onAcknowledge}
          disabled={alert.acknowledged}
          className="flex min-h-11 w-full items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-4 text-[13px] font-medium text-on-surface transition-colors hover:bg-white/[0.12] disabled:cursor-default disabled:border-surgical-emerald/35 disabled:bg-surgical-emerald/12 disabled:text-surgical-emerald"
        >
          {alert.acknowledged
            ? "Pre-Alert Acknowledged ✓"
            : "Acknowledge Alert"}
        </button>
      </article>

      {/* CARD 2: SIMULATED LIVE PATIENT VITALS & TELEMETRY */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-medium text-on-surface">
            Live Patient Vitals
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-tactical-ochre/35 bg-tactical-ochre/12 px-2.5 py-0.5 font-mono text-[10px] uppercase text-tactical-ochre whitespace-nowrap">
            <Activity className="h-3 w-3" aria-hidden="true" />
            <span>Simulated</span>
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <div className="text-[clamp(1.5rem,2.1vw,1.95rem)] font-light leading-none text-on-surface tabular-nums">
              {vitals.hr}
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">
              bpm · Heart
            </div>
          </div>
          <div>
            <div
              className={`text-[clamp(1.5rem,2.1vw,1.95rem)] font-light leading-none tabular-nums ${
                vitals.spo2Warn ? "text-tactical-ochre" : "text-on-surface"
              }`}
            >
              {vitals.spo2}%
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">SpO₂</div>
          </div>
          <div>
            <div className="text-[clamp(1.5rem,2.1vw,1.95rem)] font-light leading-none text-on-surface tabular-nums">
              {vitals.bp}
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">mmHg · BP</div>
          </div>
        </div>

        <div className="dot-grid-well relative flex h-18 items-center overflow-hidden rounded-[12px] border border-white/[0.08]">
          <svg
            className="cz-ecg-trace h-full w-[200%] shrink-0"
            viewBox="0 0 600 60"
            preserveAspectRatio="none"
            fill="none"
            role="img"
            aria-label="Simulated cardiac rhythm waveform"
          >
            <path
              d={ECG_WAVE_PATH}
              stroke="#2FD18C"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* 4-step Pre-Alert Update Cadence */}
        <div className="flex items-center justify-between gap-1 text-[11px] text-muted-mineral whitespace-nowrap">
          <span
            className={alert.acknowledged ? "font-medium text-on-surface" : ""}
          >
            15m Alert{" "}
            <span
              className={
                alert.acknowledged
                  ? "text-surgical-emerald"
                  : "text-recessed-slate"
              }
            >
              {alert.acknowledged ? "✓" : "•"}
            </span>
          </span>
          <span aria-hidden="true" className="text-recessed-slate">
            —
          </span>
          <span className="font-medium text-on-surface">
            5m Vitals <span className="text-signal-vermilion">•</span>
          </span>
          <span aria-hidden="true" className="text-recessed-slate">
            —
          </span>
          <span
            className={
              alert.bayStatus === "READY"
                ? "font-medium text-surgical-emerald"
                : ""
            }
          >
            2m Bay
          </span>
          <span aria-hidden="true" className="text-recessed-slate">
            —
          </span>
          <span>Arrival</span>
        </div>

        <button
          type="button"
          onClick={onOpenFamilyPreview}
          className="matte-card flex min-h-11 w-full items-center justify-between rounded-[10px] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-surface-elevated"
        >
          <span>Family Live Tracker Preview</span>
          <ArrowUpRight
            className="h-4 w-4 text-muted-mineral"
            aria-hidden="true"
          />
        </button>
      </article>

      {/* CARD 3: BAY PREP CHECKLIST & LOCK ACTIONS */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-medium text-on-surface">
            {vitals.bayName} · Team Prep
          </h2>
          <span className="rounded-full border border-surgical-emerald/35 bg-surgical-emerald/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-surgical-emerald tabular-nums whitespace-nowrap">
            {completedCount} / {alert.checklist.length} Ready
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {alert.checklist.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onToggleChecklist(item.key)}
              aria-pressed={item.completed}
              className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] border px-3 text-left text-[12px] transition-colors ${
                item.completed
                  ? "border-surgical-emerald/40 bg-surgical-emerald/12 text-on-surface"
                  : "border-white/[0.07] bg-surface-container text-muted-mineral hover:text-on-surface"
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span
                className={`shrink-0 ${
                  item.completed
                    ? "text-surgical-emerald"
                    : "text-recessed-slate"
                }`}
                aria-hidden="true"
              >
                {item.completed ? "✓" : "○"}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onSimulateContention}
            className="flex min-h-11 items-center justify-center rounded-full border border-signal-vermilion/35 bg-signal-vermilion/10 px-3 text-[12px] font-medium text-on-surface hover:bg-signal-vermilion/20"
          >
            Simulation · Simulate ICU Full
          </button>
          <div className="grid grid-cols-2 gap-2">
            {canHold ? (
              <button
                type="button"
                onClick={onHoldBed}
                className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold"
              >
                Hold Bed (15m)
              </button>
            ) : (
              <button
                type="button"
                disabled={!canConfirm}
                onClick={onConfirmBed}
                className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold disabled:opacity-55"
              >
                {isConfirmed ? "Bed Confirmed ✓" : "Confirm Bed"}
              </button>
            )}
            <button
              type="button"
              disabled={!canRelease}
              onClick={onReleaseBed}
              className="flex min-h-11 items-center justify-center rounded-full border border-arterial-crimson/40 bg-arterial-crimson/12 px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-arterial-crimson/22 disabled:opacity-40"
            >
              Release
            </button>
          </div>

          <button
            type="button"
            disabled={!backupHospital}
            onClick={onOpenRedirect}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3 text-[12px] font-medium text-on-surface transition-colors hover:border-signal-vermilion/45 hover:bg-signal-vermilion/12 disabled:opacity-40"
          >
            <Repeat2
              className="h-3.5 w-3.5 text-signal-vermilion"
              aria-hidden="true"
            />
            <span className="truncate">
              {backupHospital
                ? `Redirect to ${backupHospital.staticData.short_name}`
                : "No backup hospital available"}
            </span>
          </button>
        </div>
      </article>
    </section>
  );
}
