import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { StitchBrandMark } from "../components/StitchBrandMark";
import {
  formatMmSs,
  loadStitchState,
  nowHhMm,
  saveStitchState,
  STITCH_CAPACITY,
  STITCH_ER_BAYS,
  STITCH_ER_CASES,
  STITCH_ER_HOSPITALS,
  STITCH_INITIAL_BED_LOG,
} from "../lib/stitch-data";
import type {
  StitchBedLogItem,
  StitchCapacityItem,
  StitchErBay,
  StitchErCase,
} from "../lib/stitch-data";

type ErTab = "incoming" | "bays" | "beds";

function dotClass(color: StitchErCase["dotColor"]): string {
  if (color === "vermilion") {
    return "bg-vermilion shadow-[0_0_10px_#EC723B]";
  }
  if (color === "amber") {
    return "bg-amber-soft shadow-[0_0_10px_#D9A13B]";
  }
  return "bg-emerald shadow-[0_0_10px_#30D590]";
}

export function ErPortalPage() {
  const initialShared = loadStitchState();
  const [activeHospKey, setActiveHospKey] = useState<string>(
    initialShared.activeHospitalId &&
      initialShared.activeHospitalId in STITCH_ER_HOSPITALS
      ? initialShared.activeHospitalId
      : "kem",
  );
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [tab, setTab] = useState<ErTab>("incoming");
  const [cases, setCases] = useState<Array<StitchErCase>>(STITCH_ER_CASES);
  const [activeCaseIdx, setActiveCaseIdx] = useState(0);
  const [transitioning, setTransitioning] = useState(false);
  const [countdowns, setCountdowns] = useState<Array<number>>(
    STITCH_ER_CASES.map((c) => c.secondsLeft),
  );

  const [bays, setBays] = useState<Array<StitchErBay>>(STITCH_ER_BAYS);
  const [icuFree, setIcuFree] = useState<number>(
    initialShared.icuFree ?? STITCH_ER_HOSPITALS.kem?.icu ?? 3,
  );
  const [capacity, setCapacity] =
    useState<Array<StitchCapacityItem>>(STITCH_CAPACITY);
  const [bedLog, setBedLog] = useState<Array<StitchBedLogItem>>(
    initialShared.bedLog ?? STITCH_INITIAL_BED_LOG,
  );

  const [familyOpen, setFamilyOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [redirectOpen, setRedirectOpen] = useState(false);
  const [toast, setToast] = useState<{
    text: string;
    tone: "emerald" | "amber" | "crimson";
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const activeCase = cases[activeCaseIdx] ?? STITCH_ER_CASES[0];
  const activeSeconds = countdowns[activeCaseIdx] ?? activeCase.secondsLeft;
  const activeHosp = STITCH_ER_HOSPITALS[activeHospKey] ?? {
    name: "KEM Hospital, Parel",
    short: "KEM",
    icu: 3,
  };

  const showToast = useCallback(
    (text: string, tone: "emerald" | "amber" | "crimson" = "emerald") => {
      setToast({ text, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
    },
    [],
  );

  const appendLog = useCallback((text: string) => {
    setBedLog((prev) => {
      const next = [{ time: nowHhMm(), text }, ...prev].slice(0, 8);
      saveStitchState({ bedLog: next });
      return next;
    });
  }, []);

  const switchUnit = useCallback(
    (nextIdx: number) => {
      const wrapped = (nextIdx + cases.length) % cases.length;
      setTransitioning(true);
      window.setTimeout(() => {
        setActiveCaseIdx(wrapped);
        setTransitioning(false);
      }, 110);
    },
    [cases.length],
  );

  // Live arrival countdown ticks
  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdowns((prev) => prev.map((sec) => (sec > 0 ? sec - 1 : 0)));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Keyboard unit switching & Escape modal close
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "ArrowLeft") {
        switchUnit(activeCaseIdx - 1);
      } else if (ev.key === "ArrowRight") {
        switchUnit(activeCaseIdx + 1);
      } else if (ev.key === "Escape") {
        setSwitcherOpen(false);
        setFamilyOpen(false);
        setCallOpen(false);
        setRedirectOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeCaseIdx, switchUnit]);

  const togglePrepItem = (itemIdx: number) => {
    setCases((prev) =>
      prev.map((c, idx) => {
        if (idx !== activeCaseIdx) {
          return c;
        }
        return {
          ...c,
          prep: c.prep.map((p, pi) =>
            pi === itemIdx ? { ...p, ready: !p.ready } : p,
          ),
        };
      }),
    );
  };

  const confirmBayReady = () => {
    setCases((prev) =>
      prev.map((c, idx) =>
        idx === activeCaseIdx
          ? { ...c, prep: c.prep.map((p) => ({ ...p, ready: true })) }
          : c,
      ),
    );
    appendLog(
      `${activeCase.bayTitle.replace(" · Team Prep", "")} confirmed ready for ${activeCase.unitId}`,
    );
    showToast(
      `${activeCase.bayTitle.replace(" · Team Prep", "")} confirmed Ready`,
      "emerald",
    );
  };

  const adjustIcu = (delta: number) => {
    setIcuFree((prev) => {
      const next = Math.max(0, prev + delta);
      saveStitchState({ icuFree: next });
      return next;
    });
  };

  const readyCount = activeCase.prep.filter((p) => p.ready).length;
  const toastDot =
    toast?.tone === "crimson"
      ? "bg-crimson"
      : toast?.tone === "amber"
        ? "bg-amber-soft"
        : "bg-emerald";

  return (
    <div className="stitch-cinema stitch-er w-screen h-dvh overflow-hidden bg-obsidian text-alabaster select-none">
      <div className="relative w-full h-full overflow-hidden bg-obsidian">
        {/* Full-Viewport Dark-Graded Clinical Bay Photo */}
        <img
          src={activeCase.photo}
          alt={`${activeHosp.short} Hospital emergency bay interior`}
          className={`hero-backdrop-img absolute inset-0 w-full h-full object-cover object-center pointer-events-none ${
            transitioning ? "is-transitioning" : ""
          }`}
        />

        {/* Atmospheric Vignette + Progressive Blurs */}
        <div className="cinema-vignette absolute inset-0 pointer-events-none" />
        <div className="edge-blur-top absolute top-0 left-0 right-0 h-[14vh] pointer-events-none" />
        <div className="edge-blur-bottom absolute bottom-0 left-0 right-0 h-[54vh] pointer-events-none" />

        {/* Floating Confirmation Toast */}
        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className="liquid-pill fixed top-[4.6rem] left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-pill flex items-center gap-2 text-[0.8125rem] text-alabaster"
          >
            <span className={`w-2 h-2 rounded-full ${toastDot}`} />
            <span>{toast.text}</span>
          </div>
        ) : null}

        {/* Subtle Floating Edge Arrows */}
        <button
          type="button"
          aria-label="Previous incoming ambulance"
          onClick={() => switchUnit(activeCaseIdx - 1)}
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
          type="button"
          aria-label="Next incoming ambulance"
          onClick={() => switchUnit(activeCaseIdx + 1)}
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
          {/* 1. Hospital-Only Top Floating Liquid Glass Bar */}
          <header className="flex items-center justify-between gap-2.5 flex-wrap xl:flex-nowrap">
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((v) => !v)}
                  className="liquid-pill h-11 px-3.5 rounded-pill flex items-center gap-2.5 whitespace-nowrap hover:bg-white/[0.08] transition-colors"
                >
                  <StitchBrandMark />
                  <span className="text-[1rem] tracking-tight text-alabaster">
                    <span className="font-normal">Corridor</span>
                    <span className="font-light text-silver">Zero</span>
                  </span>
                  <span className="h-4 w-px bg-white/15" />
                  <span className="inline-flex items-center gap-1.5 text-[0.78rem] font-medium text-alabaster">
                    <span className="w-2 h-2 rounded-full bg-emerald" />
                    <span>{`ER · ${activeHosp.short}`}</span>
                    <span className="text-[0.65rem] text-silver">▾</span>
                  </span>
                </button>

                {switcherOpen ? (
                  <div className="liquid-glass absolute left-0 top-[3.35rem] w-60 p-1.5 rounded-[18px] flex flex-col gap-0.5 z-50">
                    {Object.entries(STITCH_ER_HOSPITALS).map(([key, h]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setActiveHospKey(key);
                          setIcuFree(h.icu);
                          setSwitcherOpen(false);
                          saveStitchState({
                            activeHospitalId: key,
                            icuFree: h.icu,
                          });
                          showToast(
                            `Switched ER console to ${h.short}`,
                            "emerald",
                          );
                        }}
                        className={`px-3 py-2 rounded-[0.7rem] text-left text-[0.8125rem] flex items-center justify-between transition-colors ${
                          key === activeHospKey
                            ? "bg-white/[0.12] text-alabaster font-medium"
                            : "text-silver hover:bg-white/[0.08] hover:text-alabaster"
                        }`}
                      >
                        <span>{`Hospital ER · ${h.short}`}</span>
                        <span className="text-[0.7rem] text-emerald">
                          {key === activeHospKey ? "Active" : `${h.icu} ICU`}
                        </span>
                      </button>
                    ))}
                    <div className="h-px bg-white/[0.08] my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setSwitcherOpen(false);
                        setFamilyOpen(true);
                      }}
                      className="px-3 py-2 rounded-[0.7rem] hover:bg-white/[0.08] text-left text-[0.8125rem] text-silver hover:text-alabaster flex items-center justify-between transition-colors"
                    >
                      <span>Family Live Tracker</span>
                      <span className="text-[0.7rem] text-silver">Preview</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <nav
                aria-label="ER Portal tabs"
                className="liquid-pill h-11 p-1 rounded-pill flex items-center gap-0.5 whitespace-nowrap"
              >
                {(
                  [
                    ["incoming", "Incoming"],
                    ["bays", "Bay Status"],
                    ["beds", "Bed Log"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`h-9 px-3.5 rounded-pill text-[0.8125rem] transition-colors ${
                      tab === id
                        ? "liquid-tab-active text-alabaster font-medium"
                        : "text-silver hover:text-alabaster font-normal"
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <Link
                  to="/route"
                  className="h-9 px-3 rounded-pill text-silver hover:text-alabaster text-[0.8125rem] flex items-center gap-1 transition-colors"
                >
                  <span>Live Route</span>
                  <span className="text-[0.7rem] opacity-80">↗</span>
                </Link>
              </nav>
            </div>

            {/* Top-Right Hospital Utility Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="liquid-pill h-11 px-1.5 rounded-pill flex items-center gap-1.5 whitespace-nowrap">
                <button
                  type="button"
                  aria-label="Decrease free ICU beds"
                  onClick={() => adjustIcu(-1)}
                  className="w-7 h-7 rounded-pill bg-white/[0.07] hover:bg-white/[0.14] text-alabaster text-[0.875rem] flex items-center justify-center transition-colors"
                >
                  −
                </button>
                <span className="font-mono text-[0.75rem] font-medium text-emerald tabular-nums px-1.5">
                  {`${icuFree} ICU Free`}
                </span>
                <button
                  type="button"
                  aria-label="Increase free ICU beds"
                  onClick={() => adjustIcu(1)}
                  className="w-7 h-7 rounded-pill bg-white/[0.07] hover:bg-white/[0.14] text-alabaster text-[0.875rem] flex items-center justify-center transition-colors"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => {
                    appendLog(
                      `ICU availability verified at ${icuFree} free (${activeHosp.short})`,
                    );
                    showToast(`Verified ${icuFree} ICU beds open`, "emerald");
                  }}
                  className="h-8 px-3 rounded-pill bg-emerald/15 hover:bg-emerald/25 border border-emerald/35 text-[0.72rem] font-medium text-emerald transition-colors"
                >
                  Confirm Beds
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCallOpen(true)}
                className="liquid-pill h-11 px-3.5 rounded-pill hidden sm:flex items-center gap-1.5 text-[0.8125rem] font-medium text-alabaster hover:bg-white/[0.08] transition-colors whitespace-nowrap"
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
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>Call Crew</span>
              </button>
            </div>
          </header>

          {/* 2. Upper-Half Hero Band (Countdown + Approach Mini-Radar) */}
          <section
            className="min-h-0 flex items-start justify-between gap-6 pt-[clamp(0.5rem,2.2vh,1.75rem)] px-[clamp(0.5rem,1.5vw,1.5rem)]"
            aria-label="Incoming Ambulance Countdown"
          >
            <div
              className={`hero-title-wrap flex flex-col gap-[clamp(0.4rem,0.9vh,0.75rem)] min-w-0 ${
                transitioning ? "is-entering" : ""
              }`}
            >
              <h1 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.88] text-[clamp(3rem,7.8vw,7rem)] text-alabaster/95 tabular-nums drop-shadow-[0_14px_38px_rgba(0,0,0,0.68)]">
                {`ARRIVING · ${formatMmSs(activeSeconds)}`}
              </h1>

              <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5">
                <span className="inline-flex items-center gap-2 text-[clamp(0.8125rem,1vw,0.95rem)] font-medium text-alabaster">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${dotClass(activeCase.dotColor)}`}
                  />
                  <span>{activeCase.caseLabel}</span>
                </span>
                <span className="text-silver/50">·</span>
                <span className="text-[clamp(0.75rem,0.95vw,0.875rem)] text-silver">
                  {activeCase.unitRoute}
                </span>
                <span className="px-2.5 py-0.5 rounded-pill bg-emerald/15 border border-emerald/35 font-mono text-[0.72rem] font-medium text-emerald">
                  {activeCase.bayPill}
                </span>
              </div>
            </div>

            {/* Right Approach Mini-Radar */}
            <Link
              to="/route"
              title="Open Live Route"
              className="hidden md:flex liquid-glass flex-col gap-2 p-3 rounded-[1.25rem] w-[clamp(18rem,24vw,22.5rem)] shrink-0 hover:border-vermilion/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-[0.69rem] whitespace-nowrap">
                <span className="font-mono font-medium text-alabaster shrink-0">
                  {activeCase.unitId}
                </span>
                <span className="text-silver truncate">
                  {activeCase.distance}
                </span>
              </div>
              <div className="h-[5.5rem] rounded-[0.875rem] bg-[#080C0B]/85 border border-white/[0.08] overflow-hidden relative">
                <svg
                  className="w-full h-full"
                  viewBox="0 0 220 100"
                  fill="none"
                >
                  <path
                    d="M0 32 H210 M0 64 H210 M52 0 V96 M105 0 V96 M158 0 V96"
                    stroke="#15201D"
                    strokeWidth="0.8"
                  />
                  <polygon
                    points="74,34 102,28 108,46 82,54 68,45"
                    fill="#E54D4D"
                    fillOpacity="0.22"
                    stroke="#E54D4D"
                    strokeWidth="1"
                  />
                  <path
                    d="M 28 24 C 82 14, 134 26, 174 68"
                    stroke="#EC723B"
                    strokeWidth="5"
                    strokeOpacity="0.18"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 28 24 C 82 14, 134 26, 174 68"
                    stroke="#EC723B"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    className="route-flow"
                    d="M 28 24 C 82 14, 134 26, 174 68"
                    stroke="#F5F7F7"
                    strokeWidth="1"
                    strokeOpacity="0.85"
                  />
                  <circle
                    cx="28"
                    cy="24"
                    r="4"
                    fill="#EC723B"
                    stroke="#F5F7F7"
                    strokeWidth="1"
                  />
                  <circle
                    className="pulse-ring"
                    cx="174"
                    cy="68"
                    r="11"
                    fill="none"
                    stroke="#30D590"
                    strokeWidth="1.2"
                  />
                  <circle cx="174" cy="68" r="4" fill="#30D590" />
                </svg>
              </div>
              <span className="text-[0.6875rem] text-emerald font-medium">
                Open Live Route ↗
              </span>
            </Link>
          </section>

          {/* 3. Floating Lower-Third Liquid Glass Trio (3 Tab Views) */}
          {tab === "incoming" ? (
            <section
              className="grid grid-cols-1 md:grid-cols-3 gap-[clamp(0.75rem,1.2vw,1.1rem)] min-h-0"
              aria-label="Hospital ER Preparation Console"
            >
              {/* CARD 1 — Patient Brief */}
              <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2 min-h-0">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[0.875rem] font-medium text-alabaster">
                    Patient Brief
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-pill bg-white/[0.07] border border-white/[0.09] text-[0.6875rem] text-silver whitespace-nowrap">
                    Clinical Only · No Personal ID
                  </span>
                </div>

                <div>
                  <div className="text-[clamp(1.05rem,1.35vw,1.25rem)] font-light text-alabaster leading-snug">
                    {activeCase.patientSummary}
                  </div>
                  <p className="text-[0.8125rem] text-silver mt-0.5">
                    {activeCase.complaint}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[0.72rem] text-alabaster">
                  {activeCase.given.map((item) => (
                    <div
                      key={item}
                      className="rounded-[0.65rem] bg-white/[0.05] border border-white/[0.07] px-2.5 py-1.5 truncate"
                    >
                      {item}
                    </div>
                  ))}
                </div>

                <p className="text-[0.72rem] leading-snug text-silver line-clamp-2">
                  {activeCase.transcript}
                </p>
              </article>

              {/* CARD 2 — Live Patient Vitals */}
              <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2 min-h-0">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[0.875rem] font-medium text-alabaster">
                    Live Patient Vitals
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-[0.72rem] text-silver">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald animate-pulse" />
                    <span>Live · Updating every 5s</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-[clamp(1.45rem,2.1vw,1.95rem)] font-light text-alabaster tabular-nums leading-none">
                      {activeCase.hr}
                    </div>
                    <div className="text-[0.72rem] text-silver mt-1">
                      bpm · Heart
                    </div>
                  </div>
                  <div>
                    <div
                      className={`text-[clamp(1.45rem,2.1vw,1.95rem)] font-light tabular-nums leading-none ${
                        activeCase.spo2Warn
                          ? "text-amber-soft"
                          : "text-alabaster"
                      }`}
                    >
                      {activeCase.spo2}
                    </div>
                    <div className="text-[0.72rem] text-silver mt-1">
                      Oxygen
                    </div>
                  </div>
                  <div>
                    <div className="text-[clamp(1.45rem,2.1vw,1.95rem)] font-light text-alabaster tabular-nums leading-none">
                      {activeCase.bp}
                    </div>
                    <div className="text-[0.72rem] text-silver mt-1">
                      Blood Pressure
                    </div>
                  </div>
                </div>

                <div className="ecg-well h-[clamp(3.25rem,6.5vh,4.5rem)] rounded-[0.875rem] bg-[#080C0B]/85 border border-white/[0.08] overflow-hidden relative flex items-center">
                  <svg
                    className="ecg-trace w-[200%] h-full shrink-0"
                    viewBox="0 0 600 60"
                    preserveAspectRatio="none"
                    fill="none"
                    aria-label="Live heart rhythm waveform"
                  >
                    <path
                      d="M0 34 H32 L38 28 L44 34 H56 L62 42 L68 10 L74 48 L80 32 L92 34 H132 L138 28 L144 34 H156 L162 42 L168 10 L174 48 L180 32 L192 34 H232 L238 28 L244 34 H256 L262 42 L268 10 L274 48 L280 32 L292 34 H332 L338 28 L344 34 H356 L362 42 L368 10 L374 48 L380 32 L392 34 H432 L438 28 L444 34 H456 L462 42 L468 10 L474 48 L480 32 L492 34 H532 L538 28 L544 34 H556 L562 42 L568 10 L574 48 L580 32 L592 34 H600"
                      stroke="#30D590"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="flex items-center justify-between text-[0.7rem] text-silver pt-0.5 whitespace-nowrap">
                  <span className="text-alabaster font-medium">
                    15m Alert <span className="text-emerald">✓</span>
                  </span>
                  <span className="text-silver/40">—</span>
                  <span className="text-alabaster font-medium">
                    5m Vitals <span className="text-vermilion">•</span>
                  </span>
                  <span className="text-silver/40">—</span>
                  <span>2m Bay Prep</span>
                  <span className="text-silver/40">—</span>
                  <span>Arrival</span>
                </div>
              </article>

              {/* CARD 3 — Bay Preparation & Zero-Delay Redirect */}
              <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2 min-h-0">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[0.875rem] font-medium text-alabaster">
                    {activeCase.bayTitle}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-pill bg-emerald/15 border border-emerald/35 font-mono text-[0.6875rem] font-medium text-emerald tabular-nums">
                    {`${readyCount} / ${activeCase.prep.length} Ready`}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[0.74rem]">
                  {activeCase.prep.map((item, idx) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => togglePrepItem(idx)}
                      className={`rounded-[0.65rem] border px-2.5 py-2 flex items-center gap-2 text-left transition-colors ${
                        item.ready
                          ? "bg-emerald/15 border-emerald/35 text-alabaster"
                          : "bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08] text-silver"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          item.ready ? "bg-emerald" : "bg-silver/40"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-[1.2fr_1fr] gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={confirmBayReady}
                    className="liquid-cta h-9 rounded-pill text-[0.76rem] font-semibold tracking-tight flex items-center justify-center whitespace-nowrap px-3"
                  >
                    <span>Confirm Bay Ready</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRedirectOpen(true)}
                    className="h-9 rounded-pill bg-crimson/15 hover:bg-crimson/25 border border-crimson/35 text-[0.75rem] font-medium text-alabaster flex items-center justify-center whitespace-nowrap px-2.5 transition-colors"
                  >
                    <span className="truncate">{activeCase.redirectLabel}</span>
                  </button>
                </div>
              </article>
            </section>
          ) : null}

          {tab === "bays" ? (
            <section
              className="grid grid-cols-1 md:grid-cols-3 gap-[clamp(0.75rem,1.2vw,1.1rem)] min-h-0"
              aria-label="ER Bay Readiness Status"
            >
              {bays.map((bay) => (
                <article
                  key={bay.id}
                  className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[1rem] font-medium text-alabaster">
                      {bay.name}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-pill text-[0.7rem] font-medium border ${
                        bay.status === "Ready"
                          ? "bg-emerald/15 border-emerald/35 text-emerald"
                          : "bg-vermilion/15 border-vermilion/35 text-vermilion"
                      }`}
                    >
                      {bay.status}
                    </span>
                  </div>
                  <div className="text-[0.8125rem] text-silver">{bay.unit}</div>
                  <div className="text-[0.75rem] text-silver/90">
                    {bay.team}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBays((prev) =>
                        prev.map((item) =>
                          item.id === bay.id
                            ? {
                                ...item,
                                status:
                                  item.status === "Ready"
                                    ? "Preparing"
                                    : "Ready",
                                tone:
                                  item.status === "Ready"
                                    ? "vermilion"
                                    : "emerald",
                              }
                            : item,
                        ),
                      );
                      appendLog(
                        `${bay.name} toggled to ${bay.status === "Ready" ? "Preparing" : "Ready"}`,
                      );
                    }}
                    className="h-9 rounded-pill bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[0.76rem] font-medium text-alabaster transition-colors"
                  >
                    Toggle Bay Status
                  </button>
                </article>
              ))}
            </section>
          ) : null}

          {tab === "beds" ? (
            <section
              className="grid grid-cols-1 md:grid-cols-3 gap-[clamp(0.75rem,1.2vw,1.1rem)] min-h-0"
              aria-label="Live Capacity and Bed Log"
            >
              <article className="md:col-span-2 liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col justify-between gap-2.5">
                <h2 className="text-[0.875rem] font-medium text-alabaster">
                  Live Capacity Controls
                </h2>
                <div className="flex flex-col gap-2">
                  {capacity.map((cap) => (
                    <div
                      key={cap.key}
                      className="rounded-[0.75rem] bg-white/[0.05] border border-white/[0.08] px-3 py-2 flex items-center justify-between"
                    >
                      <span className="text-[0.8rem] text-alabaster">
                        {cap.label}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCapacity((prev) =>
                              prev.map((c) =>
                                c.key === cap.key
                                  ? { ...c, count: Math.max(0, c.count - 1) }
                                  : c,
                              ),
                            )
                          }
                          className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                        >
                          −
                        </button>
                        <span className="w-6 text-center font-mono text-[0.85rem] text-emerald tabular-nums">
                          {cap.count}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCapacity((prev) =>
                              prev.map((c) =>
                                c.key === cap.key
                                  ? { ...c, count: c.count + 1 }
                                  : c,
                              ),
                            )
                          }
                          className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              <article className="liquid-glass rounded-card p-[clamp(0.9rem,1.25vw,1.25rem)] flex flex-col gap-2.5 min-h-0">
                <h2 className="text-[0.875rem] font-medium text-alabaster">
                  Audit Log
                </h2>
                <div className="flex flex-col gap-1.5 overflow-y-auto thin-scroll">
                  {bedLog.map((entry, idx) => (
                    <div
                      key={`${entry.time}-${idx}`}
                      className="rounded-[0.7rem] bg-white/[0.04] border border-white/[0.07] px-3 py-2 flex items-center gap-3 text-[0.76rem]"
                    >
                      <span className="font-mono text-emerald tabular-nums shrink-0">
                        {entry.time}
                      </span>
                      <span className="text-alabaster truncate">
                        {entry.text}
                      </span>
                    </div>
                  ))}
                </div>
              </article>
            </section>
          ) : null}

          {/* 4. Bottom Floating Incoming Unit Switcher Dock */}
          <footer className="flex items-center justify-center gap-3 flex-wrap">
            <div className="liquid-pill h-10 px-1.5 rounded-pill flex items-center gap-0.5 max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                aria-label="Previous incoming unit"
                onClick={() => switchUnit(activeCaseIdx - 1)}
                className="w-7 h-7 rounded-pill hover:bg-white/[0.12] flex items-center justify-center text-silver hover:text-alabaster transition-colors shrink-0"
              >
                ‹
              </button>
              <div className="flex items-center gap-0.5">
                {cases.map((item, idx) => {
                  const isActive = idx === activeCaseIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => switchUnit(idx)}
                      className={`h-8 px-3 rounded-pill flex items-center gap-1.5 text-[0.76rem] whitespace-nowrap transition-colors ${
                        isActive
                          ? "liquid-tab-active text-alabaster font-medium"
                          : "text-silver hover:text-alabaster"
                      }`}
                    >
                      <span className="font-mono text-[0.68rem] opacity-70">
                        {item.code}
                      </span>
                      <span>{item.dockLabel}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                aria-label="Next incoming unit"
                onClick={() => switchUnit(activeCaseIdx + 1)}
                className="w-7 h-7 rounded-pill hover:bg-white/[0.12] flex items-center justify-center text-silver hover:text-alabaster transition-colors shrink-0"
              >
                ›
              </button>
            </div>

            <span className="hidden lg:inline text-[0.72rem] text-silver/80 whitespace-nowrap">
              Auto-clears 15m after handover · Scroll or click to switch unit
            </span>
          </footer>
        </div>

        {/* Family Live Tracker Preview Modal */}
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
                    {`${activeCase.unitId} · Arriving`}
                  </span>
                </div>
                <div className="text-[2.2rem] font-light text-alabaster tabular-nums leading-none">
                  {formatMmSs(activeSeconds)}
                </div>
                <p className="text-[0.72rem] text-silver leading-relaxed">
                  {activeHosp.name} emergency bay is preparing for arrival. Zero
                  clinical jargon shared.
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

        {/* Call Crew Modal */}
        {callOpen ? (
          <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="liquid-glass rounded-card w-[min(22rem,92vw)] p-5 flex flex-col items-center gap-3 text-center">
              <div className="w-full flex items-center justify-between">
                <span className="text-[0.72rem] font-medium uppercase tracking-wider text-silver">
                  Ambulance Radio Patch
                </span>
                <button
                  type="button"
                  onClick={() => setCallOpen(false)}
                  className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <div className="text-[1.15rem] font-medium text-alabaster">
                {`${activeCase.unitId} Crew Channel`}
              </div>
              <p className="text-[0.8rem] text-emerald font-mono">
                Patch Ready · Low-Latency Simulation
              </p>
              <button
                type="button"
                onClick={() => setCallOpen(false)}
                className="w-full h-9 rounded-pill bg-crimson/25 hover:bg-crimson/40 border border-crimson/45 text-[0.78rem] font-medium text-alabaster transition-colors mt-1"
              >
                Close Patch
              </button>
            </div>
          </div>
        ) : null}

        {/* Redirect Confirmation Modal */}
        {redirectOpen ? (
          <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="liquid-glass rounded-card w-[min(24rem,92vw)] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[0.95rem] font-medium text-alabaster">
                  Confirm Ambulance Redirect
                </h2>
                <button
                  type="button"
                  onClick={() => setRedirectOpen(false)}
                  className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <p className="text-[0.8rem] text-silver leading-relaxed">
                {`Redirect ${activeCase.unitId} to ${activeCase.redirectTarget} and notify the crew immediately on Live Route.`}
              </p>
              <button
                type="button"
                onClick={() => {
                  setRedirectOpen(false);
                  appendLog(
                    `${activeCase.unitId} redirected to ${activeCase.redirectTarget}`,
                  );
                  showToast(
                    `Redirect sent: ${activeCase.unitId} → ${activeCase.redirectTarget}`,
                    "crimson",
                  );
                }}
                className="h-10 rounded-pill bg-crimson hover:bg-crimson/90 text-alabaster text-[0.85rem] font-semibold transition-colors"
              >
                Confirm Redirect &amp; Reroute Live Route
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
