import { ChevronLeft, ChevronRight, Phone, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/react/shallow";
import { HospitalHeroBackdrop } from "../components/hospitals/HospitalHeroBackdrop";
import { HospitalLowerCards } from "../components/hospitals/HospitalLowerCards";
import { HospitalSwitcherDock } from "../components/hospitals/HospitalSwitcherDock";
import {
  HOSPITAL_FILTERS,
  filterHospitals,
  findActiveLockForHospital,
  formatOwnershipLabel,
  getDialablePhone,
} from "../components/hospitals/hospital-utils";
import type { HospitalFilterId } from "../components/hospitals/hospital-utils";
import { formatCountdownMs, formatMinutes } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function HospitalsPage() {
  const navigate = useNavigate();
  const {
    hospitals,
    selectedHospitalId,
    bedLocks,
    preAlerts,
    environment,
    verifiedAt,
  } = useOperationalStore(
    useShallow((s) => ({
      hospitals: s.hospitals,
      selectedHospitalId: s.selectedHospitalId,
      bedLocks: s.bedLocks,
      preAlerts: s.preAlerts,
      environment: s.environment,
      verifiedAt: s.cityMeta.verifiedAt,
    })),
  );
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const holdBed = useOperationalStore((s) => s.holdBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const sendPreAlert = useOperationalStore((s) => s.sendPreAlert);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);
  const tickLocks = useOperationalStore((s) => s.tickLocks);

  const [filterId, setFilterId] = useState<HospitalFilterId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [trackUrl, setTrackUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const filteredHospitals = useMemo(
    () => filterHospitals(hospitals, filterId, searchQuery),
    [hospitals, filterId, searchQuery],
  );

  const rankOneHospital = useMemo(
    () => hospitals.find((h) => h.readiness.rank === 1) ?? hospitals[0] ?? null,
    [hospitals],
  );

  const currentIndex = useMemo(() => {
    if (filteredHospitals.length === 0) {
      return -1;
    }
    const idx = filteredHospitals.findIndex(
      (h) => h.staticData.id === selectedHospitalId,
    );
    return idx >= 0 ? idx : 0;
  }, [filteredHospitals, selectedHospitalId]);

  const current = currentIndex >= 0 ? filteredHospitals[currentIndex] : null;
  const activeLock = current
    ? findActiveLockForHospital(bedLocks, current.staticData.id)
    : null;
  const hasTimedLock = bedLocks.some(
    (lock) => lock.state === "SOFT_LOCKED" && lock.lock_expires_at !== null,
  );

  useEffect(() => {
    if (!hasTimedLock) {
      return;
    }
    const id = window.setInterval(() => {
      const next = Date.now();
      setNowMs(next);
      tickLocks(next);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasTimedLock, tickLocks]);

  function clearFeedback() {
    setFeedback(null);
    setTrackUrl(null);
  }

  function handleSelectHospital(hospitalId: string) {
    selectHospital(hospitalId);
    clearFeedback();
  }

  function stepHospital(delta: number) {
    if (filteredHospitals.length <= 1 || currentIndex < 0) {
      return;
    }
    const nextIdx =
      (currentIndex + delta + filteredHospitals.length) %
      filteredHospitals.length;
    const next = filteredHospitals[nextIdx];
    if (next) {
      handleSelectHospital(next.staticData.id);
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target !== null &&
        "tagName" in target &&
        typeof target.tagName === "string" &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (filteredHospitals.length > 1 && currentIndex >= 0) {
          const prevIdx =
            (currentIndex - 1 + filteredHospitals.length) %
            filteredHospitals.length;
          const prev = filteredHospitals[prevIdx];
          if (prev) {
            selectHospital(prev.staticData.id);
            setFeedback(null);
            setTrackUrl(null);
          }
        }
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        if (filteredHospitals.length > 1 && currentIndex >= 0) {
          const nextIdx = (currentIndex + 1) % filteredHospitals.length;
          const next = filteredHospitals[nextIdx];
          if (next) {
            selectHospital(next.staticData.id);
            setFeedback(null);
            setTrackUrl(null);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredHospitals, currentIndex, selectHospital]);

  function resetFilters() {
    setFilterId("all");
    setSearchQuery("");
    clearFeedback();
  }

  function handleHoldBed() {
    if (!current) {
      return;
    }
    const res = holdBed(
      current.staticData.id,
      "ICU_GENERAL",
      "Soft-lock requested from Hospitals Readiness portal",
    );
    setTrackUrl(null);
    setFeedback(
      res.ok
        ? `Held 15-min simulated ICU lock at ${current.staticData.short_name}.`
        : (res.error ?? "No simulated ICU beds available."),
    );
  }

  function handleReleaseBed() {
    if (!activeLock || !current) {
      return;
    }
    const res = releaseBed(
      activeLock.bed_id,
      "Released from Hospitals Readiness portal",
    );
    setTrackUrl(null);
    setFeedback(
      res.ok
        ? `Released ICU lock at ${current.staticData.short_name}.`
        : (res.error ?? "Unable to release bed lock."),
    );
  }

  function handleRouteAmbulance() {
    if (!current) {
      return;
    }
    selectHospital(current.staticData.id);
    void navigate("/route");
  }

  function handleRefreshSimulation() {
    const now = Date.now();
    setNowMs(now);
    const expired = tickLocks(now);
    setTrackUrl(null);
    setFeedback(
      expired > 0
        ? `Simulation refreshed · ${expired} expired lock${expired === 1 ? "" : "s"} cleared.`
        : "Simulation timers refreshed (capacity remains simulated).",
    );
  }

  async function handleCopyFamilyLink() {
    if (!current) {
      return;
    }
    selectHospital(current.staticData.id);
    let alert = preAlerts.find((a) => a.hospitalId === current.staticData.id);
    if (!alert) {
      const created = sendPreAlert({
        hospitalId: current.staticData.id,
        lockId: activeLock?.bed_id ?? null,
      });
      if (!created.ok || !created.data) {
        setFeedback(created.error ?? "Could not prepare ETA tracker token.");
        return;
      }
      alert = created.data;
    }

    const tokenRes = createTrackToken(alert.alertId);
    if (!tokenRes.ok || !tokenRes.data) {
      setFeedback(tokenRes.error ?? "Could not generate family ETA link.");
      return;
    }

    const relativeUrl = `/track/${tokenRes.data.token}`;
    const absoluteUrl = `${window.location.origin}${relativeUrl}`;
    setTrackUrl(relativeUrl);

    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setFeedback(
        `Family ETA link copied for ${current.staticData.short_name}.`,
      );
    } catch {
      setFeedback(`Family ETA link ready: ${relativeUrl}`);
    }
  }

  const freeIcu = current?.readiness.available_icu_beds ?? 0;
  const heroPhone = current ? getDialablePhone(current.staticData) : null;
  const lockRemainingMs =
    activeLock?.lock_expires_at !== null &&
    activeLock?.lock_expires_at !== undefined
      ? Math.max(0, Date.parse(activeLock.lock_expires_at) - nowMs)
      : null;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col justify-between gap-3">
      {current ? (
        <HospitalHeroBackdrop
          hospital={current}
          floodsActive={environment.floodsActive}
        />
      ) : null}

      {/* Desktop Edge Step Arrows (clear of lower cards) */}
      {filteredHospitals.length > 1 ? (
        <>
          <button
            type="button"
            onClick={() => stepHospital(-1)}
            aria-label="Previous hospital"
            className="liquid-pill fixed left-4 top-[36%] z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-mineral transition-colors hover:text-on-surface 2xl:flex"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => stepHospital(1)}
            aria-label="Next hospital"
            className="liquid-pill fixed right-4 top-[36%] z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted-mineral transition-colors hover:text-on-surface 2xl:flex"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      ) : null}

      {/* 1. Filter Pill Bar + Search */}
      <section
        aria-label="Filter hospitals"
        className="relative z-10 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between"
      >
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Capability and ownership filters"
        >
          {HOSPITAL_FILTERS.map((opt) => {
            const active = filterId === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFilterId(opt.id);
                  clearFeedback();
                }}
                aria-pressed={active}
                title={opt.description}
                className={`min-h-11 rounded-full px-3.5 text-[12px] whitespace-nowrap transition-colors ${
                  active
                    ? "liquid-tab-active border border-white/25 font-medium text-on-surface"
                    : "liquid-pill font-normal text-muted-mineral hover:text-on-surface"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <label className="liquid-pill flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full px-3.5 lg:w-72 lg:flex-initial">
            <Search
              className="h-3.5 w-3.5 shrink-0 text-muted-mineral"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                clearFeedback();
              }}
              placeholder="Search hospital, ward, specialty..."
              aria-label="Search Mumbai hospitals"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-on-surface placeholder:text-muted-mineral focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  clearFeedback();
                }}
                aria-label="Clear search"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-mineral hover:bg-white/10 hover:text-on-surface"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral tabular-nums">
            {filteredHospitals.length}/{hospitals.length}
          </span>
        </div>
      </section>

      {current ? (
        <>
          {/* 2. Monumental Barlow Condensed Hero */}
          <section
            aria-label="Focused hospital overview"
            className="relative z-10 flex flex-col gap-2 px-1 py-2 sm:px-2 lg:py-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <h1 className="font-display text-[clamp(2.6rem,7.2vw,6.2rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-on-surface drop-shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
                  {current.staticData.short_name}
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-muted-mineral">
                  <span className="inline-flex items-center gap-2 font-medium text-on-surface">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        freeIcu > 0
                          ? "bg-surgical-emerald shadow-[0_0_10px_#2fd18c]"
                          : "bg-arterial-crimson"
                      }`}
                      aria-hidden="true"
                    />
                    Rank #{current.readiness.rank} ·{" "}
                    {formatMinutes(current.readiness.ttdc.t_travel_seconds)}{" "}
                    away
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{current.staticData.ward_or_zone}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-on-surface">
                    {formatOwnershipLabel(current.staticData.ownership)}
                  </span>
                </div>
              </div>

              {heroPhone ? (
                <a
                  href={heroPhone.href}
                  className="liquid-pill inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.1]"
                >
                  <Phone
                    className="h-3.5 w-3.5 text-surgical-emerald"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[11px] tabular-nums">
                    Call ER · {heroPhone.display}
                  </span>
                </a>
              ) : (
                <a
                  href="tel:108"
                  className="liquid-pill inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-[12px] font-medium text-tactical-ochre transition-colors hover:bg-white/[0.1]"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="font-mono text-[11px]">
                    No direct line · 108 EMS
                  </span>
                </a>
              )}
            </div>

            {/* Transparent Provenance Status Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span
                className={`smoked-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.06em] tabular-nums ${
                  activeLock
                    ? "border-surgical-emerald/40 text-surgical-emerald"
                    : "border-tactical-ochre/35 text-tactical-ochre"
                }`}
              >
                {activeLock
                  ? `ICU Bed Held · ${lockRemainingMs !== null ? formatCountdownMs(lockRemainingMs) : "Confirmed"}`
                  : `Simulated Capacity · ${freeIcu} ICU Free`}
              </span>
              <span className="smoked-pill rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral">
                Verified public metadata · {verifiedAt}
              </span>
            </div>
          </section>

          {/* 3. Three Smoked-Glass Lower Panels */}
          <div className="relative z-10">
            <HospitalLowerCards
              hospital={current}
              rankOneHospital={rankOneHospital}
              activeLock={activeLock}
              environment={environment}
              verifiedAt={verifiedAt}
              nowMs={nowMs}
              feedback={feedback}
              trackUrl={trackUrl}
              onRefreshSimulation={handleRefreshSimulation}
              onRouteAmbulance={handleRouteAmbulance}
              onHoldBed={handleHoldBed}
              onReleaseBed={handleReleaseBed}
              onOpenErPortal={() => selectHospital(current.staticData.id)}
              onCopyFamilyLink={() => {
                void handleCopyFamilyLink();
              }}
            />
          </div>

          {/* 4. Bottom Hospital Switcher Dock */}
          <HospitalSwitcherDock
            hospitals={filteredHospitals}
            totalHospitalCount={hospitals.length}
            currentId={current.staticData.id}
            currentIndex={currentIndex}
            bedLocks={bedLocks}
            directoryOpen={directoryOpen}
            onToggleDirectory={() => setDirectoryOpen((prev) => !prev)}
            onCloseDirectory={() => setDirectoryOpen(false)}
            onStep={stepHospital}
            onSelect={handleSelectHospital}
          />
        </>
      ) : (
        <section className="liquid-glass relative z-10 my-auto flex flex-col items-center gap-3 self-center rounded-3xl p-6 text-center">
          <h1 className="text-[18px] font-medium text-on-surface">
            No hospitals match your filter
          </h1>
          <p className="max-w-sm text-[13px] text-muted-mineral">
            Try clearing your search query or switching to All Hospitals to view
            all {hospitals.length} verified Mumbai City Pack facilities.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="liquid-cta min-h-11 rounded-full px-5 text-[13px] font-semibold"
          >
            Reset Filters
          </button>
        </section>
      )}
    </div>
  );
}
