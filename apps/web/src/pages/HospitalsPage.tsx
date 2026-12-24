import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { StitchBrandMark } from "../components/StitchBrandMark";
import {
  formatMmSs,
  saveStitchState,
  STITCH_CINEMA_HOSPITALS,
} from "../lib/stitch-data";
import type { HospitalTag, StitchCinemaHospital } from "../lib/stitch-data";

const FILTER_OPTIONS: Array<{ id: HospitalTag; label: string }> = [
  { id: "all", label: "All Hospitals" },
  { id: "icu", label: "ICU Open" },
  { id: "heart", label: "Heart Lab" },
  { id: "trauma", label: "Trauma" },
  { id: "stroke", label: "Stroke" },
  { id: "public", label: "Public" },
  { id: "private", label: "Private" },
];

function dotColorClass(color: StitchCinemaHospital["statusColor"]): string {
  if (color === "emerald") {
    return "bg-emerald shadow-[0_0_8px_#30D590]";
  }
  if (color === "amber") {
    return "bg-amber-soft shadow-[0_0_8px_#D9A13B]";
  }
  return "bg-crimson shadow-[0_0_8px_#E54D4D]";
}

export function HospitalsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<HospitalTag>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>("kem");
  const [transitioning, setTransitioning] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(14 * 60 + 38);
  const [heldHospitalId, setHeldHospitalId] = useState<string>("kem");

  const [callOpen, setCallOpen] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [callMuted, setCallMuted] = useState(false);
  const [callSpeaker, setCallSpeaker] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [toast, setToast] = useState<{
    text: string;
    tone: "emerald" | "amber" | "crimson";
    withErLink: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const visibleHospitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return STITCH_CINEMA_HOSPITALS.filter((h) => {
      if (filter !== "all" && !h.tags.includes(filter)) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        h.title.toLowerCase().includes(q) ||
        h.shortName.toLowerCase().includes(q) ||
        h.areaText.toLowerCase().includes(q)
      );
    });
  }, [filter, searchQuery]);

  const activeIndex = Math.max(
    0,
    visibleHospitals.findIndex((h) => h.id === activeId),
  );
  const hospital = visibleHospitals[activeIndex] ?? STITCH_CINEMA_HOSPITALS[0];

  const showToast = useCallback(
    (
      text: string,
      tone: "emerald" | "amber" | "crimson" = "emerald",
      withErLink = false,
    ) => {
      setToast({ text, tone, withErLink });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    [],
  );

  const selectHospital = useCallback((id: string) => {
    setTransitioning(true);
    window.setTimeout(() => {
      setActiveId(id);
      setTransitioning(false);
    }, 110);
  }, []);

  const stepHospital = useCallback(
    (delta: number) => {
      if (visibleHospitals.length === 0) {
        return;
      }
      const nextIdx =
        (activeIndex + delta + visibleHospitals.length) %
        visibleHospitals.length;
      const next = visibleHospitals[nextIdx];
      if (next) {
        selectHospital(next.id);
      }
    },
    [activeIndex, selectHospital, visibleHospitals],
  );

  // Hold TTL timer
  useEffect(() => {
    const id = window.setInterval(() => {
      setHoldSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Call timer
  useEffect(() => {
    if (!callOpen) {
      return;
    }
    const id = window.setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => {
      window.clearInterval(id);
      setCallSeconds(0);
    };
  }, [callOpen]);

  // Arrow key navigation + Escape modal close
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowLeft") {
        stepHospital(-1);
      } else if (ev.key === "ArrowRight") {
        stepHospital(1);
      } else if (ev.key === "Escape") {
        setCallOpen(false);
        setFamilyOpen(false);
        setNewCaseOpen(false);
        setFilterOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepHospital]);

  const handleRouteHere = () => {
    saveStitchState({
      activeHospitalKey: hospital.id,
      activeHospitalId: hospital.id,
    });
    showToast(
      `Routing ambulance to ${hospital.shortName} · ${hospital.eta}`,
      "emerald",
    );
    window.setTimeout(() => {
      void navigate("/route");
    }, 450);
  };

  const handleHoldBed = () => {
    if (hospital.icuFree === 0) {
      showToast(
        `${hospital.shortName} has 0 open ICU beds right now`,
        "crimson",
      );
      return;
    }
    setHeldHospitalId(hospital.id);
    setHoldSeconds(15 * 60);
    saveStitchState({
      bedHeldHospital: hospital.id,
      activeHospitalId: hospital.id,
    });
    showToast(
      `ICU bed held at ${hospital.shortName} (15:00 TTL)`,
      "emerald",
      true,
    );
  };

  const holdBadgeText =
    heldHospitalId === hospital.id && hospital.icuFree > 0
      ? `${hospital.icuFree} ICU Open · Held ${formatMmSs(holdSeconds)}`
      : hospital.holdPill;

  const toastDot =
    toast?.tone === "crimson"
      ? "bg-crimson"
      : toast?.tone === "amber"
        ? "bg-amber-soft"
        : "bg-emerald";

  const activeFilterLabel =
    FILTER_OPTIONS.find((f) => f.id === filter)?.label ?? "All Hospitals";

  return (
    <div className="stitch-cinema w-screen h-dvh overflow-hidden bg-obsidian text-alabaster select-none">
      <div className="relative w-full h-full overflow-hidden bg-obsidian">
        {/* Full-Viewport Landscape Hospital Photo */}
        <img
          src={hospital.photo}
          alt={`${hospital.title} Mumbai architectural exterior`}
          className={`hero-backdrop-img absolute inset-0 w-full h-full object-cover object-center pointer-events-none ${
            transitioning ? "is-transitioning" : ""
          }`}
        />

        {/* Atmospheric Vignette + Top & Lower-Third Progressive Blurs */}
        <div className="cinema-vignette absolute inset-0 pointer-events-none" />
        <div className="edge-blur-top absolute top-0 left-0 right-0 h-[14vh] pointer-events-none" />
        <div className="edge-blur-bottom absolute bottom-0 left-0 right-0 h-[54vh] pointer-events-none" />

        {/* Floating Confirmation Toast */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className="liquid-pill fixed top-[4.6rem] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-pill flex items-center gap-2.5 text-[0.8125rem] text-alabaster"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${toastDot}`} />
            <span>{toast.text}</span>
            {toast.withErLink ? (
              <Link
                to="/er"
                className="px-2.5 py-0.5 rounded-pill bg-emerald/20 hover:bg-emerald/30 border border-emerald/40 text-[0.72rem] font-medium text-emerald whitespace-nowrap transition-colors"
              >
                View in ER Portal ↗
              </Link>
            ) : null}
          </div>
        ) : null}

        {/* Subtle Floating Edge Parallax Arrows */}
        <button
          id="edge-prev"
          type="button"
          aria-label="Previous hospital"
          onClick={() => stepHospital(-1)}
          className="liquid-pill hidden lg:flex fixed left-[clamp(0.75rem,1.2vw,1.25rem)] top-[44%] -translate-y-1/2 z-30 w-9 h-9 rounded-pill items-center justify-center text-alabaster/80 hover:text-alabaster hover:scale-105 transition-all"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <button
          id="edge-next"
          type="button"
          aria-label="Next hospital"
          onClick={() => stepHospital(1)}
          className="liquid-pill hidden lg:flex fixed right-[clamp(0.75rem,1.2vw,1.25rem)] top-[44%] -translate-y-1/2 z-30 w-9 h-9 rounded-pill items-center justify-center text-alabaster/80 hover:text-alabaster hover:scale-105 transition-all"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>

        {/* Responsive Fluid Viewport Shell */}
        <div className="relative z-20 w-full h-full grid grid-rows-[auto_minmax(0,1fr)_auto_auto] px-[clamp(1rem,2.4vw,2.5rem)] py-[clamp(0.75rem,1.5vh,1.25rem)] gap-[clamp(0.5rem,1vh,0.85rem)]">
          {/* 1. Top Floating Liquid Glass Bar */}
          <header className="flex items-center justify-between gap-3 flex-wrap xl:flex-nowrap">
            <div className="flex items-center gap-2.5 shrink-0">
              <Link
                to="/route"
                className="liquid-pill h-11 px-3.5 rounded-pill flex items-center gap-2 whitespace-nowrap hover:bg-white/[0.08] transition-colors"
              >
                <StitchBrandMark />
                <span className="text-[1rem] tracking-tight text-alabaster">
                  <span className="font-normal">Corridor</span>
                  <span className="font-light text-silver">Zero</span>
                </span>
              </Link>

              <nav
                aria-label="Primary navigation"
                className="liquid-pill h-11 p-1 rounded-pill flex items-center gap-0.5 whitespace-nowrap"
              >
                <Link
                  to="/route"
                  className="h-9 px-3.5 rounded-pill text-silver hover:text-alabaster text-[0.8125rem] font-normal flex items-center transition-colors"
                >
                  Live Route
                </Link>
                <span
                  aria-current="page"
                  className="liquid-tab-active h-9 px-3.5 rounded-pill text-alabaster text-[0.8125rem] font-medium flex items-center transition-colors"
                >
                  Hospitals
                </span>
                <Link
                  to="/er"
                  className="h-9 px-3.5 rounded-pill text-silver hover:text-alabaster text-[0.8125rem] font-normal flex items-center gap-1 transition-colors"
                >
                  <span>ER Portal</span>
                  <span className="text-[0.7rem] opacity-80">↗</span>
                </Link>
              </nav>
            </div>

            {/* Top-Center: Sleek Interactive Search & Specialty Dropdown */}
            <div className="relative hidden md:block">
              <div className="liquid-pill h-11 px-3 rounded-pill flex items-center gap-2 w-[clamp(12rem,20vw,19rem)] min-w-0">
                <svg
                  className="w-3.5 h-3.5 text-silver shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  id="hospital-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Mumbai hospitals..."
                  aria-label="Search Mumbai hospitals"
                  className="flex-1 min-w-0 bg-transparent border-none focus:ring-0 focus:outline-none text-[0.8125rem] text-alabaster placeholder:text-silver p-0"
                />
                <div className="h-4 w-px bg-white/15 shrink-0" />
                <button
                  id="btn-specialty-filter"
                  type="button"
                  onClick={() => setFilterOpen((v) => !v)}
                  className="h-7 px-2.5 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-[0.75rem] font-medium text-alabaster whitespace-nowrap transition-colors"
                >
                  {`${filter === "all" ? "All" : activeFilterLabel} ▾`}
                </button>
              </div>

              {filterOpen ? (
                <div className="liquid-glass absolute left-1/2 -translate-x-1/2 top-[3.3rem] w-48 p-1.5 rounded-[18px] flex flex-col gap-0.5 z-50">
                  {FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFilter(opt.id);
                        setFilterOpen(false);
                        const first =
                          opt.id === "all"
                            ? STITCH_CINEMA_HOSPITALS[0]
                            : STITCH_CINEMA_HOSPITALS.find((h) =>
                                h.tags.includes(opt.id),
                              );
                        if (first) {
                          setActiveId(first.id);
                        }
                      }}
                      className={`px-3 py-2 rounded-inner text-left text-[0.8rem] flex items-center justify-between transition-colors ${
                        filter === opt.id
                          ? "bg-white/[0.14] text-alabaster font-medium"
                          : "text-silver hover:bg-white/[0.08] hover:text-alabaster"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {filter === opt.id ? (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Right Utilities */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                id="btn-top-call"
                type="button"
                onClick={() => setCallOpen(true)}
                className="liquid-pill h-11 px-3.5 rounded-pill hidden sm:flex items-center gap-2 text-alabaster hover:bg-white/[0.08] transition-colors whitespace-nowrap"
              >
                <svg
                  className="w-3.5 h-3.5 text-emerald shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span className="font-mono text-[0.75rem] tabular-nums">
                  {`Call ER · ${hospital.phone}`}
                </span>
              </button>

              <button
                id="btn-verify-beds"
                type="button"
                onClick={() =>
                  showToast(
                    `Live bed ping requested for ${hospital.shortName}`,
                    "emerald",
                  )
                }
                className="liquid-pill h-11 px-3 rounded-pill flex items-center gap-1.5 text-[0.75rem] font-medium text-alabaster hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                title="Verify Live Beds"
              >
                <svg
                  className="w-3.5 h-3.5 text-emerald shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 16h5v5" />
                </svg>
                <span>Verify Live Beds</span>
              </button>

              <button
                id="btn-new-case"
                type="button"
                onClick={() => setNewCaseOpen(true)}
                className="liquid-cta h-11 px-3.5 rounded-pill text-[0.8125rem] font-semibold tracking-tight flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>+ New Case</span>
              </button>
            </div>
          </header>

          {/* 2. Monumental Movie-Title Hero over Open Architecture */}
          <section
            className="min-h-0 flex flex-col justify-start pt-[clamp(0.5rem,2.4vh,2rem)] px-[clamp(0.5rem,2vw,2rem)] pointer-events-none"
            aria-label="Featured Hospital"
          >
            <div
              className={`hero-title-wrap flex flex-col gap-[clamp(0.4rem,0.9vh,0.75rem)] ${
                transitioning ? "is-entering" : ""
              }`}
            >
              <h1 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.88] text-[clamp(3.25rem,8.4vw,7.5rem)] text-alabaster/90 drop-shadow-[0_14px_38px_rgba(0,0,0,0.68)]">
                {hospital.title}
              </h1>

              <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 pointer-events-auto">
                <span className="inline-flex items-center gap-2 text-[clamp(0.8125rem,1vw,0.95rem)] font-medium text-alabaster">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${dotColorClass(hospital.statusColor)}`}
                  />
                  <span>{hospital.matchText}</span>
                </span>
                <span className="text-silver/50">·</span>
                <span className="text-[clamp(0.75rem,0.95vw,0.875rem)] text-silver">
                  {hospital.areaText}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-pill font-mono text-[0.72rem] tabular-nums border ${
                    hospital.icuFree === 0
                      ? "bg-crimson/20 border-crimson/40 text-alabaster"
                      : hospital.statusColor === "amber"
                        ? "bg-amber-soft/20 border-amber-soft/40 text-amber-soft"
                        : "bg-emerald/15 border-emerald/35 text-emerald"
                  }`}
                >
                  {holdBadgeText}
                </span>
              </div>
            </div>
          </section>

          {/* 3. Lower-Third Liquid Glass Trio */}
          <section
            className="grid grid-cols-1 md:grid-cols-3 gap-[clamp(0.75rem,1.2vw,1.1rem)] min-h-0"
            aria-label="Hospital Readiness Details"
          >
            {/* CARD 1 — Live Readiness */}
            <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2.5 min-h-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[0.875rem] font-medium text-alabaster">
                  Live Readiness
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-silver">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      hospital.freshColor === "amber"
                        ? "bg-amber-soft"
                        : "bg-emerald"
                    }`}
                  />
                  <span>{hospital.freshText}</span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 py-0.5">
                <div>
                  <div className="text-[clamp(1.35rem,2vw,1.85rem)] font-light text-alabaster tabular-nums leading-none">
                    {`${hospital.icuFree} / ${hospital.icuTotal}`}
                  </div>
                  <div className="text-[0.75rem] text-silver mt-1">
                    Cardiac ICU
                  </div>
                </div>
                <div>
                  <div className="text-[clamp(1.35rem,2vw,1.85rem)] font-light text-alabaster tabular-nums leading-none">
                    {hospital.vent}
                  </div>
                  <div className="text-[0.75rem] text-silver mt-1">
                    Ventilators
                  </div>
                </div>
                <div>
                  <div className="text-[clamp(1.35rem,2vw,1.85rem)] font-light text-alabaster tabular-nums leading-none">
                    {hospital.beds}
                  </div>
                  <div className="text-[0.75rem] text-silver mt-1">
                    Total Beds
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[0.74rem] text-alabaster">
                {hospital.capabilities.map((cap) => (
                  <div
                    key={cap}
                    className="rounded-[0.65rem] bg-white/[0.05] border border-white/[0.07] px-2.5 py-1.5 flex items-center gap-2 truncate"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        cap.startsWith("0 ") || cap.startsWith("No ")
                          ? "bg-crimson"
                          : "bg-emerald"
                      }`}
                    />
                    <span className="truncate">{cap}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  showToast(
                    `Nurse check requested for ${hospital.shortName} ICU desk`,
                    "amber",
                  )
                }
                className="self-start text-[0.75rem] font-medium text-silver hover:text-alabaster transition-colors"
              >
                Request Nurse Check ↻
              </button>
            </article>

            {/* CARD 2 — Fastest Safe Arrival */}
            <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2.5 min-h-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[0.875rem] font-medium text-alabaster">
                  Fastest Safe Arrival
                </h2>
                <span className="px-2.5 py-0.5 rounded-pill bg-vermilion/15 border border-vermilion/35 text-[0.6875rem] font-medium text-alabaster whitespace-nowrap">
                  {hospital.routePill}
                </span>
              </div>

              <div className="grid grid-cols-[1.25fr_1fr] gap-2.5 items-center flex-1 min-h-0">
                <div className="flex flex-col gap-1">
                  <span className="text-[clamp(1.75rem,2.6vw,2.35rem)] font-light text-alabaster tabular-nums leading-none">
                    {hospital.eta}
                  </span>
                  <span className="text-[0.75rem] text-silver">
                    {hospital.distance}
                  </span>
                  <p className="text-[0.72rem] text-silver/90 leading-snug mt-0.5">
                    {hospital.compare}
                  </p>
                </div>

                <button
                  type="button"
                  title="Open corridor on Live Route"
                  onClick={handleRouteHere}
                  className="h-full min-h-[5.25rem] max-h-[6.5rem] rounded-[0.875rem] bg-[#080C0B]/85 hover:bg-[#0D1412] border border-white/[0.08] hover:border-vermilion/40 overflow-hidden relative transition-colors cursor-pointer"
                >
                  <svg
                    className="w-full h-full"
                    viewBox="0 0 180 110"
                    fill="none"
                    aria-label="Safe flood-detour route preview"
                  >
                    <path
                      d="M0 28 H180 M0 56 H180 M0 84 H180 M45 0 V110 M90 0 V110 M135 0 V110"
                      stroke="#15201D"
                      strokeWidth="0.8"
                    />
                    <polygon
                      points="56,42 84,36 90,56 66,66 50,56"
                      fill="#E54D4D"
                      fillOpacity="0.22"
                      stroke="#E54D4D"
                      strokeWidth="1"
                    />
                    <path
                      d="M 138 18 C 152 40, 144 68, 92 88"
                      stroke="#EC723B"
                      strokeWidth="6"
                      strokeOpacity="0.18"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 138 18 C 152 40, 144 68, 92 88"
                      stroke="#EC723B"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      className="route-flow"
                      d="M 138 18 C 152 40, 144 68, 92 88"
                      stroke="#F5F7F7"
                      strokeWidth="1"
                      strokeOpacity="0.85"
                    />
                    <circle
                      cx="138"
                      cy="18"
                      r="3.5"
                      fill="#EC723B"
                      stroke="#F5F7F7"
                      strokeWidth="1"
                    />
                    <circle
                      className="pulse-ring"
                      cx="92"
                      cy="88"
                      r="11"
                      fill="none"
                      stroke="#30D590"
                      strokeWidth="1.2"
                    />
                    <circle cx="92" cy="88" r="4" fill="#30D590" />
                  </svg>
                </button>
              </div>

              <div className="grid grid-cols-[1.35fr_1fr] gap-2">
                <button
                  type="button"
                  onClick={handleRouteHere}
                  className="liquid-cta h-9 rounded-pill text-[0.78rem] font-semibold tracking-tight flex items-center justify-center whitespace-nowrap px-3"
                >
                  <span>Route Ambulance Here</span>
                </button>
                <button
                  type="button"
                  onClick={handleHoldBed}
                  className="h-9 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[0.78rem] font-medium text-alabaster flex items-center justify-center whitespace-nowrap px-3 transition-colors"
                >
                  <span>Hold ICU Bed</span>
                </button>
              </div>
            </article>

            {/* CARD 3 — Emergency Desk & Location */}
            <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2 min-h-0">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-[0.875rem] font-medium text-alabaster">
                  Emergency Desk &amp; Location
                </h2>
                <p className="text-[0.75rem] text-silver truncate">
                  {hospital.address}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => setCallOpen(true)}
                  className="w-full px-3 py-2 rounded-[0.75rem] bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="text-[0.78rem] text-alabaster">
                    Direct ER Hotline
                  </span>
                  <span className="font-mono text-[0.72rem] text-emerald tabular-nums">
                    {hospital.phone}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setFamilyOpen(true)}
                  className="w-full px-3 py-2 rounded-[0.75rem] bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="text-[0.78rem] text-alabaster">
                    Share Family Live Tracker
                  </span>
                  <span className="text-[0.72rem] text-silver">Preview →</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    showToast(`Entrance bay: ${hospital.bay}`, "emerald")
                  }
                  className="w-full px-3 py-2 rounded-[0.75rem] bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <span className="text-[0.78rem] text-alabaster">
                    Ambulance Gate &amp; Bay
                  </span>
                  <span className="text-[0.72rem] text-silver">
                    {hospital.bay}
                  </span>
                </button>
              </div>
            </article>
          </section>

          {/* 4. Bottom Floating Numbered Hospital Switcher Dock */}
          <footer className="flex items-center justify-center gap-3 flex-wrap">
            <div className="liquid-pill h-10 px-1.5 rounded-pill flex items-center gap-0.5 max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                aria-label="Previous hospital"
                onClick={() => stepHospital(-1)}
                className="w-7 h-7 rounded-pill hover:bg-white/[0.12] flex items-center justify-center text-silver hover:text-alabaster transition-colors shrink-0"
              >
                ‹
              </button>
              {visibleHospitals.map((item) => {
                const isActive = item.id === hospital.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectHospital(item.id)}
                    className={`h-8 px-3 rounded-pill flex items-center gap-1.5 text-[0.76rem] whitespace-nowrap transition-colors ${
                      isActive
                        ? "liquid-tab-active text-alabaster font-medium"
                        : "text-silver hover:text-alabaster"
                    }`}
                  >
                    <span className="font-mono text-[0.68rem] opacity-70">
                      {item.code}
                    </span>
                    <span>{item.shortName}</span>
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Next hospital"
                onClick={() => stepHospital(1)}
                className="w-7 h-7 rounded-pill hover:bg-white/[0.12] flex items-center justify-center text-silver hover:text-alabaster transition-colors shrink-0"
              >
                ›
              </button>
            </div>

            <span className="hidden lg:inline text-[0.72rem] text-silver/80 whitespace-nowrap">
              Scroll or click to switch hospital
            </span>
          </footer>
        </div>

        {/* Direct ER Hotline Modal */}
        {callOpen ? (
          <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="liquid-glass rounded-card w-[min(22rem,92vw)] p-5 flex flex-col items-center gap-4 text-center">
              <div className="w-full flex items-center justify-between">
                <span className="text-[0.72rem] font-medium uppercase tracking-wider text-silver">
                  Direct ER Hotline
                </span>
                <button
                  type="button"
                  onClick={() => setCallOpen(false)}
                  className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster text-[0.875rem]"
                >
                  ✕
                </button>
              </div>
              <div className="w-14 h-14 rounded-pill bg-emerald/15 border border-emerald/40 flex items-center justify-center">
                <svg
                  className="w-6 h-6 text-emerald animate-pulse"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </div>
              <div>
                <h3 className="text-[1.15rem] font-medium text-alabaster">
                  {`${hospital.shortName} Hospital ER Desk`}
                </h3>
                <p className="font-mono text-[0.85rem] text-silver mt-0.5 tabular-nums">
                  {hospital.phone}
                </p>
                <p className="font-mono text-[0.8rem] text-emerald mt-1.5 tabular-nums">
                  {callSeconds > 0
                    ? `Connected · ${formatMmSs(callSeconds)}`
                    : "Connecting..."}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 w-full pt-1">
                <button
                  type="button"
                  onClick={() => setCallMuted((v) => !v)}
                  className={`h-9 rounded-pill text-[0.78rem] text-alabaster transition-colors ${
                    callMuted
                      ? "bg-amber-soft/25 border border-amber-soft/40"
                      : "bg-white/[0.08] hover:bg-white/[0.15]"
                  }`}
                >
                  {callMuted ? "Muted" : "Mute"}
                </button>
                <button
                  type="button"
                  onClick={() => setCallSpeaker((v) => !v)}
                  className={`h-9 rounded-pill text-[0.78rem] text-alabaster transition-colors ${
                    callSpeaker
                      ? "bg-emerald/20 border border-emerald/40"
                      : "bg-white/[0.08] hover:bg-white/[0.15]"
                  }`}
                >
                  Speaker
                </button>
                <button
                  type="button"
                  onClick={() => setCallOpen(false)}
                  className="h-9 rounded-pill bg-crimson/25 hover:bg-crimson/40 border border-crimson/45 text-[0.78rem] font-medium text-alabaster transition-colors"
                >
                  End Call
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Family Live Tracker Modal */}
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
                    {`Reserved · ${hospital.shortName}`}
                  </span>
                </div>
                <div className="text-[2.2rem] font-light text-alabaster tabular-nums leading-none">
                  {hospital.eta}
                </div>
                <p className="text-[0.72rem] text-silver leading-relaxed">
                  A specialist emergency bay is reserved and ready at the
                  entrance. Zero clinical jargon shared.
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

        {/* New Case Modal */}
        {newCaseOpen ? (
          <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="liquid-glass rounded-card w-[min(24rem,92vw)] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[0.95rem] font-medium text-alabaster">
                  Start New Case
                </h2>
                <button
                  type="button"
                  onClick={() => setNewCaseOpen(false)}
                  className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <p className="text-[0.78rem] text-silver leading-relaxed">
                Launch a new ambulance transfer directly on Live Route targeting{" "}
                {hospital.shortName}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewCaseOpen(false);
                  handleRouteHere();
                }}
                className="liquid-cta h-10 rounded-pill text-[0.8125rem] font-semibold"
              >
                Open Live Route Intake
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
