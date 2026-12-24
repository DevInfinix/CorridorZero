import {
  ArrowUpRight,
  Bell,
  Copy,
  ExternalLink,
  Link2,
  Phone,
  RefreshCw,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { BedLock } from "../../../../../packages/contracts/src/index";
import {
  formatCoordinates,
  formatCountdownMs,
  formatMinutes,
  formatMinutesSeconds,
  formatSpecialtyLabel,
} from "../../lib/format";
import type {
  EnvironmentState,
  HospitalRecord,
} from "../../lib/operational-types";
import {
  computeTtdcBreakdown,
  formatEstimatedDistanceKm,
  getDialablePhone,
} from "./hospital-utils";

interface HospitalLowerCardsProps {
  hospital: HospitalRecord;
  rankOneHospital: HospitalRecord | null;
  activeLock: BedLock | null;
  environment: EnvironmentState;
  verifiedAt: string;
  nowMs: number;
  feedback: string | null;
  trackUrl: string | null;
  onRefreshSimulation: () => void;
  onRouteAmbulance: () => void;
  onHoldBed: () => void;
  onReleaseBed: () => void;
  onOpenErPortal: () => void;
  onCopyFamilyLink: () => void;
}

export function HospitalLowerCards({
  hospital,
  rankOneHospital,
  activeLock,
  environment,
  verifiedAt,
  nowMs,
  feedback,
  trackUrl,
  onRefreshSimulation,
  onRouteAmbulance,
  onHoldBed,
  onReleaseBed,
  onOpenErPortal,
  onCopyFamilyLink,
}: HospitalLowerCardsProps) {
  const [selectedSegmentKey, setSelectedSegmentKey] = useState<string | null>(
    null,
  );
  const [showAllSpecialties, setShowAllSpecialties] = useState(false);

  const staticData = hospital.staticData;
  const freeIcu = hospital.readiness.available_icu_beds ?? 0;
  const breakdown = computeTtdcBreakdown(hospital);
  const phone = getDialablePhone(staticData);
  const [lng, lat] = staticData.location.coordinates;
  const lockRemainingMs =
    activeLock?.lock_expires_at !== null &&
    activeLock?.lock_expires_at !== undefined
      ? Math.max(0, Date.parse(activeLock.lock_expires_at) - nowMs)
      : null;

  const isTopRanked =
    rankOneHospital !== null && rankOneHospital.staticData.id === staticData.id;
  const deltaVsRankOneSeconds =
    rankOneHospital !== null
      ? breakdown.totalSeconds -
        rankOneHospital.readiness.ttdc.ttdc_total_seconds
      : 0;

  const visibleSpecialties = showAllSpecialties
    ? staticData.specialties
    : staticData.specialties.slice(0, 6);
  const hiddenSpecialtyCount = Math.max(0, staticData.specialties.length - 6);

  const activeSegment =
    breakdown.segments.find((s) => s.key === selectedSegmentKey) ?? null;
  const primarySource = staticData.sources[0];

  const hasFloodDetour = breakdown.floodPenaltySeconds > 0;
  const routeBadgeText = hasFloodDetour
    ? `Avoiding ${hospital.readiness.intersecting_flood_zone_ids.length} Flood Zone${hospital.readiness.intersecting_flood_zone_ids.length === 1 ? "" : "s"}`
    : environment.trafficLevel === "normal"
      ? "Clear Corridor"
      : `${environment.trafficLevel} Traffic`;

  return (
    <section
      aria-label="Hospital readiness details"
      className="grid grid-cols-1 gap-3 lg:grid-cols-3"
    >
      {/* CARD 1: Live Readiness (Transparently badged SIMULATION) */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-medium text-on-surface">
              Live Readiness
            </h2>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral">
              Static verified {verifiedAt}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-tactical-ochre/40 bg-tactical-ochre/12 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-tactical-ochre">
            <span
              className="h-1.5 w-1.5 rounded-full bg-tactical-ochre"
              aria-hidden="true"
            />
            Simulation
          </span>
        </div>

        {/* Hero Metrics */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <div className="text-[clamp(1.3rem,1.9vw,1.7rem)] font-light leading-none text-on-surface tabular-nums">
              {freeIcu} / {hospital.simulatedBedCapacity}
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">
              Sim. ICU Free
            </div>
          </div>
          <div>
            <div className="text-[clamp(1.3rem,1.9vw,1.7rem)] font-light leading-none text-on-surface tabular-nums">
              {staticData.specialties.length}
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">
              Specialties
            </div>
          </div>
          <div>
            <div className="text-[clamp(1.3rem,1.9vw,1.7rem)] font-light leading-none text-on-surface tabular-nums">
              {staticData.published_bed_capacity !== null
                ? staticData.published_bed_capacity.toLocaleString("en-IN")
                : "N/A"}
            </div>
            <div className="mt-1 text-[11px] text-muted-mineral">Pub. Beds</div>
          </div>
        </div>

        {/* Lock Status Strip */}
        <div
          className={`flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[11px] ${
            activeLock
              ? "emerald-lock-card text-on-surface"
              : "matte-card text-muted-mineral"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeLock ? "bg-surgical-emerald" : "bg-recessed-slate"
              }`}
              aria-hidden="true"
            />
            {activeLock
              ? activeLock.state === "CONFIRMED"
                ? "ICU Bed Confirmed"
                : "ICU Soft-Lock Active"
              : "No Active Bed Hold"}
          </span>
          <span className="font-mono text-[10px] uppercase tabular-nums text-on-surface">
            {activeLock
              ? lockRemainingMs !== null
                ? formatCountdownMs(lockRemainingMs)
                : activeLock.bed_id
              : "15m TTL"}
          </span>
        </div>

        {/* Verified Static Specialty Pills */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap gap-1.5">
            {visibleSpecialties.length > 0 ? (
              visibleSpecialties.map((spec) => (
                <span
                  key={spec}
                  className="matte-card inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] text-on-surface"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-surgical-emerald"
                    aria-hidden="true"
                  />
                  {formatSpecialtyLabel(spec)}
                </span>
              ))
            ) : (
              <span className="matte-card rounded-full px-2.5 py-1 text-[11px] text-muted-mineral">
                No specialty tags published in City Pack
              </span>
            )}
            {hiddenSpecialtyCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowAllSpecialties((prev) => !prev)}
                className="min-h-7 rounded-full border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-medium text-muted-mineral transition-colors hover:text-on-surface"
              >
                {showAllSpecialties
                  ? "Show less"
                  : `+${hiddenSpecialtyCount} more`}
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2">
          <button
            type="button"
            onClick={onRefreshSimulation}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[12px] font-medium text-muted-mineral transition-colors hover:text-on-surface"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh State
          </button>
          {primarySource ? (
            <a
              href={primarySource.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 font-mono text-[10px] uppercase tracking-[0.05em] text-muted-mineral transition-colors hover:text-on-surface"
            >
              Source
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </article>

      {/* CARD 2: Fastest Safe Arrival + Interactive TTDC Breakdown */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-medium text-on-surface">
              Fastest Safe Arrival
            </h2>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral">
              Rank #{hospital.readiness.rank} ·{" "}
              {hospital.readiness.confidence_tier}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.05em] ${
              hasFloodDetour
                ? "border-signal-vermilion/40 bg-signal-vermilion/15 text-on-surface"
                : "border-surgical-emerald/35 bg-surgical-emerald/10 text-surgical-emerald"
            }`}
          >
            {routeBadgeText}
          </span>
        </div>

        {/* Balanced 2-Column Hero ETA + Minimal Vector Preview */}
        <div className="grid grid-cols-[1.25fr_1fr] items-center gap-2.5">
          <div className="flex flex-col gap-1">
            <div className="text-[clamp(1.7rem,2.4vw,2.2rem)] font-light leading-none text-on-surface tabular-nums">
              {formatMinutes(hospital.readiness.ttdc.t_travel_seconds)}
            </div>
            <span className="text-[12px] text-muted-mineral tabular-nums">
              ~{formatEstimatedDistanceKm(hospital.baseTravelSeconds)} est. ·{" "}
              {hasFloodDetour ? "Detour active" : "Direct"}
            </span>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-mineral">
              {isTopRanked
                ? "Current Rank #1 simulated TTDC match."
                : deltaVsRankOneSeconds > 0
                  ? `+${formatMinutesSeconds(deltaVsRankOneSeconds)} TTDC vs Rank #1 (${rankOneHospital?.staticData.short_name}).`
                  : `Selected alternate vs ${rankOneHospital?.staticData.short_name ?? "Rank #1"}.`}
            </p>
          </div>

          <button
            type="button"
            onClick={onRouteAmbulance}
            title="Open corridor on Live Route"
            aria-label={`Open corridor to ${staticData.short_name} on Live Route`}
            className="matte-card relative h-[5.25rem] overflow-hidden rounded-[14px] transition-colors hover:border-signal-vermilion/45 hover:bg-surface-elevated"
          >
            <svg
              className="h-full w-full"
              viewBox="0 0 180 110"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M0 28H180M0 56H180M0 84H180M45 0V110M90 0V110M135 0V110"
                stroke="#252e2b"
                strokeWidth="0.8"
              />
              {hasFloodDetour ? (
                <polygon
                  points="56,42 84,36 90,56 66,66 50,56"
                  fill="#dc4c4c"
                  fillOpacity="0.28"
                  stroke="#dc4c4c"
                  strokeWidth="1"
                />
              ) : null}
              <path
                d={
                  hasFloodDetour
                    ? "M138 18C152 40 144 68 92 88"
                    : "M138 18C122 44 108 66 92 88"
                }
                stroke={hasFloodDetour ? "#e86f3a" : "#2fd18c"}
                strokeWidth="6"
                strokeOpacity="0.16"
                strokeLinecap="round"
              />
              <path
                d={
                  hasFloodDetour
                    ? "M138 18C152 40 144 68 92 88"
                    : "M138 18C122 44 108 66 92 88"
                }
                stroke={hasFloodDetour ? "#e86f3a" : "#2fd18c"}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle
                cx="138"
                cy="18"
                r="3.5"
                fill="#e86f3a"
                stroke="#f1f3f2"
                strokeWidth="1"
              />
              <circle cx="92" cy="88" r="4" fill="#2fd18c" />
            </svg>
          </button>
        </div>

        {/* Interactive TTDC Breakdown */}
        <div className="matte-card flex flex-col gap-2 rounded-[12px] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
              TTDC Breakdown (Simulated)
            </span>
            <span className="font-mono text-[11px] font-medium text-on-surface tabular-nums">
              {formatMinutesSeconds(breakdown.totalSeconds)} total
            </span>
          </div>

          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.06]"
            role="group"
            aria-label="TTDC time proportions"
          >
            {breakdown.segments.map((seg) => {
              if (seg.seconds <= 0 || breakdown.totalSeconds <= 0) {
                return null;
              }
              const pct = (seg.seconds / breakdown.totalSeconds) * 100;
              const isSelected = selectedSegmentKey === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() =>
                    setSelectedSegmentKey(isSelected ? null : seg.key)
                  }
                  style={{ width: `${pct}%` }}
                  aria-label={`${seg.label}: ${formatMinutesSeconds(seg.seconds)}`}
                  className={`${seg.toneClass} h-full transition-opacity ${
                    selectedSegmentKey && !isSelected
                      ? "opacity-35"
                      : "opacity-100"
                  }`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {breakdown.segments.map((seg) => {
              const isSelected = selectedSegmentKey === seg.key;
              return (
                <button
                  key={seg.key}
                  type="button"
                  onClick={() =>
                    setSelectedSegmentKey(isSelected ? null : seg.key)
                  }
                  aria-pressed={isSelected}
                  className={`flex min-h-8 items-center justify-between gap-1 rounded-[8px] px-2 py-1 text-left transition-colors ${
                    isSelected
                      ? "bg-white/[0.12] text-on-surface"
                      : "bg-white/[0.03] text-muted-mineral hover:bg-white/[0.07] hover:text-on-surface"
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${seg.toneClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{seg.label}</span>
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-on-surface">
                    {formatMinutesSeconds(seg.seconds)}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="text-[10px] leading-snug text-muted-mineral">
            {activeSegment
              ? `${activeSegment.label}: ${activeSegment.detail}`
              : environment.floodsActive
                ? "Flood penalties active — tap any segment to inspect contribution."
                : "Tap any segment above to inspect its simulated time contribution."}
          </p>
        </div>
      </article>

      {/* CARD 3: Emergency Desk, Actions & Location */}
      <article className="liquid-glass flex min-h-0 flex-col justify-between gap-2.5 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-[14px] font-medium text-on-surface">
            Emergency Desk &amp; Location
          </h2>
          <p className="text-[12px] leading-snug text-muted-mineral">
            {staticData.address}
            {staticData.postal_code ? ` ${staticData.postal_code}` : ""}
          </p>
          <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral tabular-nums">
            {formatCoordinates(lng, lat)} · {staticData.ward_or_zone}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          {phone ? (
            <a
              href={phone.href}
              className="matte-card flex min-h-11 items-center justify-between gap-2 rounded-[12px] px-3 text-[12px] transition-colors hover:bg-surface-elevated"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-on-surface">
                <Phone
                  className="h-3.5 w-3.5 shrink-0 text-surgical-emerald"
                  aria-hidden="true"
                />
                <span className="truncate font-medium">
                  Call {phone.kind} Desk
                </span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-muted-mineral">
                {phone.display}
              </span>
            </a>
          ) : (
            <a
              href="tel:108"
              className="matte-card flex min-h-11 items-center justify-between gap-2 rounded-[12px] px-3 text-[12px] transition-colors hover:bg-surface-elevated"
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-on-surface">
                <Phone
                  className="h-3.5 w-3.5 shrink-0 text-tactical-ochre"
                  aria-hidden="true"
                />
                <span className="truncate font-medium">
                  No direct line · Call 108 EMS
                </span>
              </span>
              <span className="font-mono text-[11px] text-tactical-ochre">
                108
              </span>
            </a>
          )}

          <Link
            to="/er"
            onClick={onOpenErPortal}
            className="matte-card flex min-h-11 items-center justify-between gap-2 rounded-[12px] px-3 text-[12px] text-on-surface transition-colors hover:bg-surface-elevated"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Bell
                className="h-3.5 w-3.5 shrink-0 text-signal-vermilion"
                aria-hidden="true"
              />
              <span className="truncate font-medium">Open ER Portal Desk</span>
            </span>
            <ArrowUpRight
              className="h-3.5 w-3.5 shrink-0 text-muted-mineral"
              aria-hidden="true"
            />
          </Link>

          <button
            type="button"
            onClick={onCopyFamilyLink}
            className="matte-card flex min-h-11 w-full items-center justify-between gap-2 rounded-[12px] px-3 text-left text-[12px] text-on-surface transition-colors hover:bg-surface-elevated"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Link2
                className="h-3.5 w-3.5 shrink-0 text-on-surface"
                aria-hidden="true"
              />
              <span className="truncate font-medium">Copy Family ETA Link</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase text-muted-mineral">
              <Copy className="h-3 w-3" aria-hidden="true" />
              Safe
            </span>
          </button>
        </div>

        {/* Primary Routing & Lock Controls */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.2fr_1fr]">
          <button
            type="button"
            onClick={onRouteAmbulance}
            className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold"
          >
            Route Ambulance
          </button>
          {activeLock ? (
            <button
              type="button"
              onClick={onReleaseBed}
              className="crimson-wash flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-arterial-crimson/20"
            >
              Release Lock
            </button>
          ) : (
            <button
              type="button"
              onClick={onHoldBed}
              disabled={freeIcu <= 0}
              className={`flex min-h-11 items-center justify-center rounded-full border px-3 text-[12px] font-medium transition-colors ${
                freeIcu > 0
                  ? "border-white/15 bg-white/[0.08] text-on-surface hover:bg-white/[0.15]"
                  : "cursor-not-allowed border-white/[0.06] bg-white/[0.03] text-muted-mineral"
              }`}
            >
              {freeIcu > 0 ? "Hold ICU Bed" : "0 Sim. ICU Free"}
            </button>
          )}
        </div>

        {feedback ? (
          <div
            role="status"
            aria-live="polite"
            className="matte-card flex flex-wrap items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[11px] text-on-surface"
          >
            <span>{feedback}</span>
            {trackUrl ? (
              <Link
                to={trackUrl}
                className="font-mono text-[10px] uppercase text-surgical-emerald underline underline-offset-2"
              >
                Open tracker
              </Link>
            ) : null}
          </div>
        ) : null}
      </article>
    </section>
  );
}
