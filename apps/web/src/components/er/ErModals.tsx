import { ArrowUpRight, Copy, ShieldCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { formatMinutes } from "../../lib/format";
import type { HospitalRecord } from "../../lib/operational-types";
import type { FamilyEtaView } from "./er-helpers";
import { CORRIDOR_STEPS } from "./er-helpers";

const REDIRECT_REASONS = [
  "ICU Occupied",
  "Equipment Busy",
  "Flood Access Risk",
  "Diversion Active",
] as const;

interface RedirectModalProps {
  open: boolean;
  unitId: string;
  currentHospitalName: string;
  candidates: ReadonlyArray<HospitalRecord>;
  onClose: () => void;
  onConfirm: (targetHospitalId: string, reason: string) => void;
}

export function ErRedirectModal({
  open,
  unitId,
  currentHospitalName,
  candidates,
  onClose,
  onConfirm,
}: RedirectModalProps) {
  const [selectedId, setSelectedId] = useState<string>("");
  const [reason, setReason] = useState<string>(REDIRECT_REASONS[0]);
  const effectiveSelectedId = candidates.some(
    (candidate) => candidate.staticData.id === selectedId,
  )
    ? selectedId
    : (candidates[0]?.staticData.id ?? "");

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="er-redirect-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="liquid-glass flex w-full max-w-md flex-col gap-4 rounded-3xl p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-arterial-crimson">
              Zero-Delay Redirect
            </p>
            <h2
              id="er-redirect-title"
              className="mt-0.5 text-[18px] font-medium text-on-surface"
            >
              Transfer {unitId} from {currentHospitalName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close redirect modal"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/[0.08] text-on-surface transition-colors hover:bg-white/[0.15]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted-mineral">
            Select receiving backup hospital (verified City Pack)
          </span>
          {candidates.map((candidate) => {
            const active = candidate.staticData.id === effectiveSelectedId;
            return (
              <button
                key={candidate.staticData.id}
                type="button"
                onClick={() => setSelectedId(candidate.staticData.id)}
                className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-[14px] border px-3.5 py-2.5 text-left transition-colors ${
                  active
                    ? "border-surgical-emerald/45 bg-surgical-emerald/14 text-on-surface"
                    : "border-white/[0.08] bg-white/[0.04] text-on-surface hover:bg-white/[0.08]"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">
                    #{candidate.readiness.rank}{" "}
                    {candidate.staticData.short_name}
                  </div>
                  <div className="truncate text-[11px] text-muted-mineral">
                    {candidate.readiness.available_icu_beds ?? 0} ICU free (sim)
                    · {candidate.staticData.ward_or_zone}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[12px] text-surgical-emerald tabular-nums">
                  {formatMinutes(candidate.readiness.ttdc.t_travel_seconds)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-muted-mineral">
            Reason for redirect
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {REDIRECT_REASONS.map((option) => {
              const active = option === reason;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setReason(option)}
                  className={`flex min-h-11 items-center justify-center rounded-[10px] border px-3 text-[12px] transition-colors ${
                    active
                      ? "border-white/30 bg-white/[0.15] font-medium text-on-surface"
                      : "border-white/[0.08] bg-white/[0.04] text-muted-mineral hover:text-on-surface"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={!effectiveSelectedId}
          onClick={() => onConfirm(effectiveSelectedId, reason)}
          className="flex min-h-11 w-full items-center justify-center rounded-full bg-arterial-crimson px-4 text-[13px] font-semibold text-on-surface transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Confirm Redirect &amp; Transfer Bed Lock
        </button>
      </div>
    </div>
  );
}

interface FamilyPreviewModalProps {
  open: boolean;
  token: string;
  view: FamilyEtaView | null;
  onClose: () => void;
  onCopyLink: () => void;
}

export function ErFamilyPreviewModal({
  open,
  token,
  view,
  onClose,
  onCopyLink,
}: FamilyPreviewModalProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !view) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="er-family-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/80 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="liquid-glass flex w-full max-w-[23rem] flex-col gap-4 rounded-[2rem] p-5">
        <div className="flex items-center justify-between gap-2">
          <span
            id="er-family-preview-title"
            className="text-[12px] font-medium text-muted-mineral"
          >
            Family Live Tracker · Preview
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close family preview"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-white/[0.08] text-on-surface transition-colors hover:bg-white/[0.15]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="matte-card flex flex-col gap-3 rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-surgical-emerald">
              <span
                className="h-2 w-2 rounded-full bg-surgical-emerald"
                aria-hidden="true"
              />
              <span>{view.corridorStepLabel}</span>
            </span>
            <span className="font-mono text-[10px] uppercase text-muted-mineral">
              {view.transferAlias}
            </span>
          </div>

          <div>
            <h3 className="text-[16px] font-medium leading-snug text-on-surface">
              {view.destinationName}
            </h3>
            <p className="mt-0.5 text-[12px] text-muted-mineral">
              {view.destinationWard}
            </p>
          </div>

          <div className="text-[28px] font-light text-on-surface tabular-nums">
            {view.etaLabel}
          </div>

          <div className="grid grid-cols-4 gap-1 text-[10px] font-mono uppercase">
            {CORRIDOR_STEPS.map((step, idx) => (
              <div key={step} className="flex flex-col gap-1">
                <div
                  className={`h-1.5 rounded-full ${
                    idx <= view.corridorStepIndex
                      ? "bg-surgical-emerald"
                      : "bg-white/10"
                  }`}
                />
                <span
                  className={
                    idx <= view.corridorStepIndex
                      ? "truncate text-on-surface"
                      : "truncate text-recessed-slate"
                  }
                >
                  {step}
                </span>
              </div>
            ))}
          </div>

          {view.floodsActive ? (
            <div className="rounded-full border border-arterial-crimson/35 bg-arterial-crimson/12 px-2.5 py-1 text-center font-mono text-[10px] uppercase text-arterial-crimson">
              Flood-safe detour active
            </div>
          ) : null}

          <div className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-mineral">
            <ShieldCheck
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surgical-emerald"
              aria-hidden="true"
            />
            <span>
              Zero personal identifiers shown. Simulation mode preview token.
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onCopyLink}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy Link</span>
          </button>
          <Link
            to={`/track/${token}`}
            className="liquid-cta flex min-h-11 items-center justify-center gap-1 rounded-full px-3 text-[12px] font-semibold"
          >
            <span>Open Tracker</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
