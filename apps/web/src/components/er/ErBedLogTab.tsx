import { ArrowUpRight, Clock, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import type { BedLock } from "../../../../../packages/contracts/src/index";
import type { HospitalRecord } from "../../lib/operational-types";
import type { SessionLogEntry } from "./er-helpers";
import { formatIstTime, formatPhoneTelHref } from "./er-helpers";

interface ErBedLogTabProps {
  hospital: HospitalRecord;
  lock: BedLock | undefined;
  entries: ReadonlyArray<SessionLogEntry>;
  lockBadgeLabel: string;
  onOpenFamilyPreview: () => void;
}

const TONE_CLASSES: Record<SessionLogEntry["tone"], string> = {
  emerald:
    "border-surgical-emerald/35 bg-surgical-emerald/12 text-surgical-emerald",
  vermilion:
    "border-signal-vermilion/35 bg-signal-vermilion/12 text-signal-vermilion",
  ochre: "border-tactical-ochre/35 bg-tactical-ochre/12 text-tactical-ochre",
  crimson:
    "border-arterial-crimson/35 bg-arterial-crimson/12 text-arterial-crimson",
  neutral: "border-white/12 bg-white/[0.06] text-muted-mineral",
};

export function ErBedLogTab({
  hospital,
  lock,
  entries,
  lockBadgeLabel,
  onOpenFamilyPreview,
}: ErBedLogTabProps) {
  const erPhone =
    hospital.staticData.phone_emergency ?? hospital.staticData.phone_boardline;

  return (
    <section
      aria-label="Session bed lock and handover activity log"
      className="grid grid-cols-1 gap-3 md:grid-cols-3"
    >
      {/* Chronological Activity Log */}
      <article className="liquid-glass flex min-h-0 flex-col gap-3 rounded-3xl p-4 sm:p-5 md:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock
              className="h-4 w-4 text-surgical-emerald"
              aria-hidden="true"
            />
            <h2 className="text-[14px] font-medium text-on-surface">
              Handover &amp; Bed Lock Log
            </h2>
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral tabular-nums">
            {entries.length} session events
          </span>
        </div>

        <ol
          tabIndex={0}
          aria-label="Chronological handover activity entries"
          className="thin-scroll flex max-h-72 flex-col gap-2 overflow-y-auto pr-1 focus-visible:rounded-xl"
        >
          {entries.length === 0 ? (
            <li className="matte-card rounded-[12px] p-4 text-[12px] text-muted-mineral">
              No handover events recorded in this session yet.
            </li>
          ) : (
            entries.map((entry) => (
              <li
                key={entry.id}
                className="matte-card flex flex-wrap items-start justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-[12px]"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase ${TONE_CLASSES[entry.tone]}`}
                    >
                      {entry.badge}
                    </span>
                    <span className="font-mono text-[10px] uppercase text-recessed-slate">
                      {entry.actor}
                    </span>
                  </div>
                  <p className="text-on-surface leading-snug">
                    {entry.message}
                  </p>
                </div>
                <time
                  dateTime={entry.timestampIso}
                  className="shrink-0 font-mono text-[10px] text-muted-mineral tabular-nums"
                >
                  {formatIstTime(entry.timestampIso)}
                </time>
              </li>
            ))
          )}
        </ol>
      </article>

      {/* Active Desk & Privacy Summary */}
      <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[14px] font-medium text-on-surface">
            Active Desk Metadata
          </h2>
          <div className="matte-card flex flex-col gap-1.5 rounded-[12px] p-3 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-mineral">Facility</span>
              <span className="font-medium text-on-surface text-right">
                {hospital.staticData.short_name}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-mineral">Ward</span>
              <span className="text-on-surface text-right">
                {hospital.staticData.ward_or_zone}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-mineral">Active Lock</span>
              <span className="font-mono text-[10px] uppercase text-surgical-emerald tabular-nums">
                {lockBadgeLabel}
              </span>
            </div>
            {lock ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-mineral">Bed ID</span>
                <span className="font-mono text-[10px] text-on-surface">
                  {lock.bed_id}
                </span>
              </div>
            ) : null}
            {erPhone ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-mineral">ER Desk</span>
                <a
                  href={formatPhoneTelHref(erPhone)}
                  className="font-mono text-[10px] text-surgical-emerald hover:underline"
                >
                  {erPhone}
                </a>
              </div>
            ) : null}
          </div>

          <div className="matte-card flex items-start gap-2 rounded-[12px] p-3 text-[11px] leading-relaxed text-muted-mineral">
            <ShieldCheck
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-surgical-emerald"
              aria-hidden="true"
            />
            <span>
              DPDPA 2023 Sec 7(f): clinical handover payloads clear
              automatically 15 minutes after arrival completion. Static hospital
              metadata comes from the verified Mumbai City Pack.
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onOpenFamilyPreview}
            className="liquid-cta flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
          >
            <span>Family Live Tracker Preview</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <Link
            to="/hospitals"
            className="flex min-h-11 w-full items-center justify-center rounded-full border border-white/12 bg-white/[0.06] px-4 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12]"
          >
            Open Hospitals Directory
          </Link>
        </div>
      </article>
    </section>
  );
}
