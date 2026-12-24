import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { StitchBrandMark } from "../components/StitchBrandMark";
import { LiveRouteMap } from "../components/route/LiveRouteMap";
import type {
  StitchLayerState,
  StitchMapCommand,
} from "../components/route/LiveRouteMap";
import {
  formatMmSs,
  loadStitchState,
  saveStitchState,
  STITCH_CASES,
  STITCH_ROUTE_HOSPITALS,
} from "../lib/stitch-data";
import type { CaseKey, StitchRouteHospital } from "../lib/stitch-data";

type ToastTone = "emerald" | "vermilion" | "crimson" | "amber";

const VOICE_PRESETS: Array<{
  key: CaseKey;
  quote: string;
  tag: string;
  tone: string;
}> = [
  {
    key: "cardiac",
    quote: '"58M chest pain near Kurla, oxygen 91%, BP dropping"',
    tag: "Cardiac",
    tone: "text-vermilion",
  },
  {
    key: "trauma",
    quote: '"Bike accident at Chembur, leg fracture, HR 104"',
    tag: "Trauma",
    tone: "text-amber-soft",
  },
  {
    key: "stroke",
    quote: '"Sudden slurred speech in Santacruz, BP high"',
    tag: "Stroke",
    tone: "text-crimson",
  },
];

const PICKUP_ZONES: Record<string, [number, number]> = {
  kurla: [72.8889, 19.0863],
  chembur: [72.8997, 19.0623],
  dadar: [72.8421, 19.0176],
  andheri: [72.8697, 19.1136],
};

function statusDotClass(tone: StitchRouteHospital["tone"]): string {
  if (tone === "emerald") {
    return "bg-emerald";
  }
  if (tone === "amber") {
    return "bg-amber-soft";
  }
  if (tone === "crimson") {
    return "bg-crimson";
  }
  return "bg-silver";
}

function statusTextClass(tone: StitchRouteHospital["tone"]): string {
  if (tone === "emerald") {
    return "text-emerald";
  }
  if (tone === "amber") {
    return "text-amber-soft";
  }
  if (tone === "crimson") {
    return "text-crimson";
  }
  return "text-silver";
}

export function LiveRoutePage() {
  const initialShared = useMemo(() => loadStitchState(), []);
  const [caseKey, setCaseKey] = useState<CaseKey>("cardiac");
  const [customCase, setCustomCase] = useState<{
    title: string;
    hr: string;
    spo2: string;
    origin: [number, number];
  } | null>(null);

  const [activeHospitalKey, setActiveHospitalKey] = useState<string>(
    initialShared.activeHospitalKey &&
      STITCH_ROUTE_HOSPITALS.some(
        (h) => h.key === initialShared.activeHospitalKey,
      )
      ? initialShared.activeHospitalKey
      : "kem",
  );
  const [preAlertSent, setPreAlertSent] = useState<boolean>(
    Boolean(initialShared.preAlertSent),
  );
  const [routeOption, setRouteOption] = useState<"safe" | "direct">("safe");
  const [holdSeconds, setHoldSeconds] = useState<number>(14 * 60 + 38);
  const [mapMode, setMapMode] = useState<"2d" | "3d">("3d");
  const [layers, setLayers] = useState<StitchLayerState>({
    satellite: true,
    roads: true,
    traffic: true,
    floods: true,
  });
  const [offlineTunnel, setOfflineTunnel] = useState(false);

  const [conditionsOpen, setConditionsOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [newCaseTab, setNewCaseTab] = useState<"presets" | "custom">("presets");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [selectedVoiceKey, setSelectedVoiceKey] = useState<CaseKey>("cardiac");
  const [familyOpen, setFamilyOpen] = useState(false);
  const [smsOpen, setSmsOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);

  const [customDesc, setCustomDesc] = useState("Acute Chest Tightness");
  const [customZone, setCustomZone] = useState("kurla");
  const [customHr, setCustomHr] = useState("114");
  const [customSpo2, setCustomSpo2] = useState("90");

  const [toast, setToast] = useState<{
    text: string;
    tone: ToastTone;
    withErLink: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const cmdSeqRef = useRef(0);
  const [mapCmd, setMapCmd] = useState<StitchMapCommand | null>(null);

  const activeCase = STITCH_CASES[caseKey];
  const activeHospital =
    STITCH_ROUTE_HOSPITALS.find((h) => h.key === activeHospitalKey) ??
    STITCH_ROUTE_HOSPITALS[0];
  const origin = customCase?.origin ?? activeCase.origin;
  const heroTitle = customCase?.title ?? activeCase.title;
  const heroHr = customCase?.hr ?? activeCase.hr;
  const heroSpo2 = customCase?.spo2 ?? activeCase.spo2;

  const backupHospitals = useMemo(
    () =>
      STITCH_ROUTE_HOSPITALS.filter(
        (h) => h.key !== activeHospital.key && h.icu > 0,
      ).slice(0, 2),
    [activeHospital.key],
  );

  const filteredHospitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return STITCH_ROUTE_HOSPITALS;
    }
    return STITCH_ROUTE_HOSPITALS.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.area.toLowerCase().includes(q) ||
        h.specialties.some((s) => s.toLowerCase().includes(q)),
    );
  }, [searchQuery]);

  const showToast = useCallback(
    (text: string, tone: ToastTone = "emerald", withErLink = false) => {
      setToast({ text, tone, withErLink });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3600);
    },
    [],
  );

  const dispatchMapCommand = useCallback(
    (
      action: StitchMapCommand["action"],
      target?: [number, number],
      zoom?: number,
    ) => {
      cmdSeqRef.current += 1;
      setMapCmd({ seq: cmdSeqRef.current, action, target, zoom });
    },
    [],
  );

  const handleSelectHospital = useCallback(
    (key: string) => {
      const target = STITCH_ROUTE_HOSPITALS.find((h) => h.key === key);
      if (!target) {
        return;
      }
      setActiveHospitalKey(key);
      setDrawerOpen(false);
      setSearchFocused(false);
      setSearchQuery("");
      setHoldSeconds(15 * 60);
      saveStitchState({ activeHospitalKey: key, activeHospitalId: key });
      dispatchMapCommand("flyTo", target.coords, 12.6);
      showToast(
        `Route updated to ${target.shortName} · ${target.etaMin} min`,
        "emerald",
      );
    },
    [dispatchMapCommand, showToast],
  );

  const handleSendPreAlert = () => {
    setPreAlertSent(true);
    saveStitchState({
      activeHospitalKey: activeHospital.key,
      preAlertSent: true,
      bedHeldHospital: activeHospital.key,
    });
    showToast(
      `ER Pre-Alert sent to ${activeHospital.shortName}`,
      "emerald",
      true,
    );
  };

  const applyPresetCase = (key: CaseKey) => {
    setCaseKey(key);
    setCustomCase(null);
    const preset = STITCH_CASES[key];
    setActiveHospitalKey(preset.defaultHospital);
    setNewCaseOpen(false);
    setVoiceOpen(false);
    setPreAlertSent(false);
    saveStitchState({
      activeHospitalKey: preset.defaultHospital,
      preAlertSent: false,
    });
    showToast(
      `Loaded ${preset.title} · Routed to best ready hospital`,
      "emerald",
    );
  };

  // Hold TTL countdown
  useEffect(() => {
    const id = window.setInterval(() => {
      setHoldSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Escape closes overlays
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setConditionsOpen(false);
        setLayersOpen(false);
        setDrawerOpen(false);
        setNewCaseOpen(false);
        setVoiceOpen(false);
        setFamilyOpen(false);
        setSmsOpen(false);
        setQuickActionsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const conditionsLabel = layers.floods
    ? "Mumbai · Heavy Rain · Avoiding Floods"
    : "Mumbai · Clear Corridor";

  const toastDotClass =
    toast?.tone === "crimson"
      ? "bg-crimson"
      : toast?.tone === "vermilion"
        ? "bg-vermilion"
        : toast?.tone === "amber"
          ? "bg-amber-soft"
          : "bg-emerald";

  return (
    <div className="w-screen h-[100dvh] overflow-hidden bg-obsidian text-alabaster select-none">
      <div className="relative w-full h-full overflow-hidden bg-obsidian">
        <LiveRouteMap
          origin={origin}
          activeHospital={activeHospital}
          layers={layers}
          preAlertSent={preAlertSent}
          command={mapCmd}
          onSelectHospital={handleSelectHospital}
          onToast={(msg, tone) => showToast(msg, tone)}
        />

        {/* Responsive 3-row HUD Stage */}
        <div className="relative z-20 w-full h-full grid grid-rows-[auto_minmax(0,1fr)_auto] p-4 lg:p-5 gap-3 pointer-events-none">
          {/* ZONE 1 — Top Floating Liquid Glass Bar (3 Balanced Islands) */}
          <header className="flex items-center justify-between gap-3 pointer-events-none">
            <div className="flex items-center gap-2.5 pointer-events-auto shrink-0">
              <button
                id="btn-brand-reset"
                type="button"
                onClick={() => {
                  dispatchMapCommand("recenter");
                  showToast("Corridor view reset", "emerald");
                }}
                className="liquid-pill h-11 px-3.5 rounded-pill flex items-center gap-2 whitespace-nowrap hover:bg-white/[0.08] transition-colors"
                title="Reset corridor view"
              >
                <StitchBrandMark />
                <span className="text-[16px] tracking-tight text-alabaster">
                  <span className="font-normal">Corridor</span>
                  <span className="font-light text-silver">Zero</span>
                </span>
              </button>

              <nav
                aria-label="Primary navigation"
                className="liquid-pill h-11 p-1 rounded-pill flex items-center gap-0.5 whitespace-nowrap"
              >
                <span
                  aria-current="page"
                  className="liquid-tab-active h-9 px-3.5 rounded-pill text-alabaster text-[13px] font-medium flex items-center transition-colors"
                >
                  Live Route
                </span>
                <Link
                  to="/hospitals"
                  className="h-9 px-3.5 rounded-pill text-silver hover:text-alabaster text-[13px] font-normal flex items-center transition-colors"
                >
                  Hospitals
                </Link>
                <Link
                  to="/er"
                  className="h-9 px-3.5 rounded-pill text-silver hover:text-alabaster text-[13px] font-normal flex items-center gap-1 transition-colors"
                >
                  <span>ER Portal</span>
                  <span className="text-[11px] opacity-80">↗</span>
                </Link>
              </nav>
            </div>

            {/* Top-Center Island: Live-Conditions Capsule + Popover */}
            <div className="relative pointer-events-auto hidden md:block">
              <button
                id="btn-conditions"
                type="button"
                aria-expanded={conditionsOpen}
                onClick={() => setConditionsOpen((v) => !v)}
                className="liquid-pill h-11 px-4 rounded-pill flex items-center gap-2 whitespace-nowrap hover:bg-white/[0.08] transition-colors"
              >
                <svg
                  className="w-4 h-4 text-vermilion shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                </svg>
                <span className="text-[13px] font-normal text-alabaster">
                  {conditionsLabel}
                </span>
                <span className="text-[10px] text-silver">▾</span>
              </button>

              {conditionsOpen ? (
                <div className="liquid-glass absolute left-1/2 -translate-x-1/2 top-[3.35rem] w-72 p-3 rounded-[20px] flex flex-col gap-2 z-50">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-medium tracking-[0.06em] text-silver uppercase">
                      MUMBAI CORRIDOR FEED
                    </span>
                    <span className="text-[10.5px] font-mono text-emerald">
                      Simulation
                    </span>
                  </div>
                  <p className="text-[12px] text-silver leading-snug">
                    Heavy Rain (42 mm/hr) · High Tide 4.1m · Automatic flood
                    detour active
                  </p>
                  <div className="h-px bg-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setLayers((l) => ({ ...l, floods: !l.floods }));
                      setConditionsOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-inner bg-white/[0.07] hover:bg-white/[0.12] text-[12px] text-alabaster flex items-center justify-between transition-colors"
                  >
                    <span>Flood Detour Polygons</span>
                    <span
                      className={layers.floods ? "text-emerald" : "text-silver"}
                    >
                      {layers.floods ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOfflineTunnel((v) => !v);
                      setConditionsOpen(false);
                    }}
                    className="w-full px-3 py-2 rounded-inner bg-white/[0.07] hover:bg-white/[0.12] text-[12px] text-alabaster flex items-center justify-between transition-colors"
                  >
                    <span>Simulate Tunnel Signal Loss</span>
                    <span
                      className={
                        offlineTunnel ? "text-amber-soft" : "text-silver"
                      }
                    >
                      {offlineTunnel ? "Active" : "Off"}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>

            {/* Top-Right Island: 2D/3D Toggle + + New Case CTA */}
            <div className="flex items-center gap-2 pointer-events-auto shrink-0">
              <div className="liquid-pill h-11 p-1 rounded-pill flex items-center gap-0.5">
                <button
                  id="toggle-2d"
                  type="button"
                  onClick={() => {
                    setMapMode("2d");
                    dispatchMapCommand("mode2d");
                  }}
                  className={`h-9 px-2.5 rounded-pill text-[12px] font-mono transition-colors ${
                    mapMode === "2d"
                      ? "bg-white/16 text-alabaster"
                      : "text-silver hover:text-alabaster"
                  }`}
                >
                  2D
                </button>
                <button
                  id="toggle-3d"
                  type="button"
                  onClick={() => {
                    setMapMode("3d");
                    dispatchMapCommand("mode3d");
                  }}
                  className={`h-9 px-2.5 rounded-pill text-[12px] font-mono transition-colors ${
                    mapMode === "3d"
                      ? "bg-white/16 text-alabaster"
                      : "text-silver hover:text-alabaster"
                  }`}
                >
                  3D
                </button>
              </div>

              <button
                id="btn-new-case"
                type="button"
                onClick={() => setNewCaseOpen(true)}
                className="liquid-cta h-11 px-4 rounded-pill text-[13px] font-semibold tracking-tight flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>+ New Case</span>
              </button>
            </div>
          </header>

          {/* Floating Top-Center Toast */}
          {toast ? (
            <div
              role="status"
              aria-live="polite"
              className="liquid-pill fixed top-[4.5rem] left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-pill flex items-center gap-2.5 text-[12px] text-alabaster pointer-events-auto"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${toastDotClass}`}
              />
              <span>{toast.text}</span>
              {toast.withErLink ? (
                <Link
                  to="/er"
                  className="px-2.5 py-0.5 rounded-pill bg-emerald/20 hover:bg-emerald/30 border border-emerald/40 text-[11px] font-medium text-emerald whitespace-nowrap transition-colors"
                >
                  Open ER Portal ↗
                </Link>
              ) : null}
            </div>
          ) : null}

          {/* MIDDLE ROW — Vertically Centered Left & Right Floating Panels */}
          <div className="min-h-0 flex items-center justify-between gap-4 pointer-events-none">
            {/* ZONE 3 — Left Floating Liquid Glass Column */}
            <aside
              className="pointer-events-auto w-[clamp(19rem,24vw,22.5rem)] max-h-full flex flex-col gap-2.5"
              aria-label="Hospital Readiness and Live Navigation"
            >
              {/* CARD A — Hero Destination & Readiness Card */}
              <section className="liquid-glass rounded-card p-4 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-vermilion shadow-[0_0_8px_#EC723B] shrink-0" />
                    <h1 className="text-[14px] font-medium text-alabaster truncate">
                      {heroTitle}
                    </h1>
                    <span className="px-2 py-0.5 rounded-pill bg-crimson/20 border border-crimson/35 text-[11px] font-medium text-alabaster shrink-0">
                      {activeCase.severity}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        offlineTunnel ? "bg-amber-soft" : "bg-emerald"
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        offlineTunnel ? "text-amber-soft" : "text-emerald"
                      }`}
                    >
                      {offlineTunnel ? "Cached" : "Live GPS"}
                    </span>
                  </div>
                </div>

                {offlineTunnel ? (
                  <div className="rounded-inner px-3 py-1.5 bg-amber-soft/[0.12] border border-amber-soft/30 text-[11.5px] leading-snug text-amber-soft flex items-center justify-between gap-2">
                    <span className="truncate">
                      Tunnel signal lost — cached readiness active
                    </span>
                    <button
                      type="button"
                      onClick={() => setSmsOpen(true)}
                      className="px-2 py-0.5 rounded-pill bg-amber-soft/20 hover:bg-amber-soft/30 text-[10.5px] font-medium text-amber-soft shrink-0 transition-colors"
                    >
                      SMS Preview
                    </button>
                  </div>
                ) : null}

                <div className="rounded-inner px-3 py-2 bg-[#E54D4D]/[0.11] border border-[#E54D4D]/25">
                  <p className="text-[12.5px] leading-[1.35] text-alabaster">
                    Skipped{" "}
                    <span className="font-medium">{activeCase.bypassed}</span> (
                    <span className="font-mono text-[11.5px] tabular-nums">
                      {activeCase.bypassDist}
                    </span>{" "}
                    away) — {activeCase.bypassReason}{" "}
                    <span className="text-emerald font-medium">
                      Saves ~{activeCase.saves}.
                    </span>
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10.5px] font-medium tracking-[0.06em] text-silver uppercase">
                      BEST READY HOSPITAL
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-[18px] font-medium text-alabaster tracking-tight truncate">
                        {activeHospital.name}
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-pill bg-emerald/15 border border-emerald/35 font-mono text-[11px] font-medium text-emerald tabular-nums whitespace-nowrap shrink-0">
                        {`ICU Held · ${formatMmSs(holdSeconds)}`}
                      </span>
                    </div>
                  </div>

                  {/* Hero Time Row */}
                  <div className="flex items-baseline gap-2">
                    <span className="text-[36px] leading-none font-light text-alabaster tracking-tight tabular-nums">
                      {`${activeHospital.etaMin} min`}
                    </span>
                    <span className="text-[12px] text-silver">
                      Time to Care
                    </span>
                  </div>

                  {/* 3 Scannable Info Chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-pill bg-white/[0.06] text-[11.5px] text-alabaster">
                      {`${activeHospital.icu} ICU Free`}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-pill bg-white/[0.06] text-[11.5px] text-alabaster">
                      {`${activeHospital.specialties[0] ?? "Emergency"} Ready`}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-pill bg-white/[0.06] text-[11.5px] text-emerald">
                      {preAlertSent ? "ER Notified" : activeHospital.verified}
                    </span>
                  </div>

                  {/* Compact 2-Option Segmented Route Selector */}
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-pill bg-white/[0.04] border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setRouteOption("safe")}
                      className={`h-7 px-2.5 rounded-pill text-[11.5px] tabular-nums transition-colors whitespace-nowrap ${
                        routeOption === "safe"
                          ? "bg-vermilion/15 border border-vermilion/45 font-medium text-alabaster"
                          : "border border-transparent hover:bg-white/[0.06] font-normal text-silver"
                      }`}
                    >
                      {`Flood-Safe · ${activeHospital.etaMin}m`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteOption("direct");
                        showToast(
                          "Direct route crosses 1.8 ft flood zone at Hindmata",
                          "crimson",
                        );
                      }}
                      className={`h-7 px-2.5 rounded-pill text-[11.5px] tabular-nums transition-colors whitespace-nowrap ${
                        routeOption === "direct"
                          ? "bg-crimson/20 border border-crimson/45 font-medium text-alabaster"
                          : "border border-transparent hover:bg-white/[0.06] font-normal text-silver"
                      }`}
                    >
                      Direct · Blocked
                    </button>
                  </div>

                  {/* Slim 2-Segment Split Bar */}
                  <div className="flex flex-col gap-1">
                    <div className="w-full h-1.5 rounded-pill bg-white/10 overflow-hidden flex gap-0.5">
                      <div className="h-full w-[78%] rounded-pill bg-vermilion transition-all duration-300" />
                      <div className="h-full w-[22%] rounded-pill bg-emerald transition-all duration-300" />
                    </div>
                    <p className="text-[11.5px] text-silver">
                      {`${Math.max(4, activeHospital.etaMin - activeHospital.prepMin)} min drive (flood detour) · ${activeHospital.prepMin} min ER prep`}
                    </p>
                  </div>

                  {/* Primary CTA + Quiet Override */}
                  <div className="flex flex-col items-center gap-1 pt-0.5">
                    <button
                      id="btn-send-prealert"
                      type="button"
                      onClick={handleSendPreAlert}
                      className="liquid-cta w-full h-10 rounded-pill text-[13.5px] font-semibold tracking-tight flex items-center justify-center gap-2"
                    >
                      <span>
                        {preAlertSent
                          ? "Pre-Alert Sent ✓"
                          : "Send ER Pre-Alert"}
                      </span>
                    </button>
                    <button
                      id="btn-choose-other"
                      type="button"
                      onClick={() => setDrawerOpen(true)}
                      className="text-[11.5px] text-silver hover:text-alabaster transition-colors"
                    >
                      Choose another hospital
                    </button>
                  </div>
                </div>
              </section>

              {/* Backup Hospital Strip (2 Sleek Single-Row Interactive Pills) */}
              <div id="backup-list" className="flex flex-col gap-2">
                {backupHospitals.map((h) => (
                  <button
                    key={h.key}
                    type="button"
                    onClick={() => handleSelectHospital(h.key)}
                    className="liquid-pill w-full px-3.5 py-2 rounded-pill flex items-center justify-between gap-2 text-left hover:bg-white/[0.08] transition-colors"
                  >
                    <span className="text-[12.5px] font-medium text-alabaster truncate min-w-0">
                      {h.name}
                    </span>
                    <span className="flex items-center gap-1.5 text-[11.5px] text-silver tabular-nums whitespace-nowrap shrink-0">
                      <span className="font-mono text-alabaster">
                        {h.etaMin} min
                      </span>
                      <span>· {h.icu} ICU</span>
                      <span
                        className={`inline-flex items-center gap-1 ${statusTextClass(h.tone)}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${statusDotClass(h.tone)}`}
                        />
                        <span>
                          {h.verified === "Live Verified" ? "Live" : h.verified}
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>

              {/* CARD B — Live Turn & Patient Vitals Card */}
              <section
                className="liquid-glass rounded-card p-3.5 flex flex-col gap-2.5"
                aria-label="Live Turn and Patient Vitals"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-pill bg-white/[0.08] flex items-center justify-center text-alabaster shrink-0">
                      <svg
                        className="w-4 h-4"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M9 18l-6-6 6-6" />
                        <path d="M3 12h11a5 5 0 0 1 5 5v4" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-mono text-silver tabular-nums">
                        {activeCase.stepDist}
                      </p>
                      <p className="text-[12.5px] font-medium text-alabaster leading-snug truncate">
                        {activeCase.instruction}
                      </p>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-pill bg-emerald/15 border border-emerald/35 text-[11px] font-medium text-emerald shrink-0">
                    Clear
                  </span>
                </div>

                <div className="h-px bg-white/[0.08]" />

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-4">
                    <div>
                      <div className="text-[11px] text-silver">Heart Rate</div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-[20px] font-light text-alabaster tabular-nums leading-tight">
                          {heroHr}
                        </span>
                        <span className="text-[11px] text-silver">bpm</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-silver">Oxygen</div>
                      <div className="flex items-baseline gap-1">
                        <span className="text-[20px] font-light text-alabaster tabular-nums leading-tight">
                          {heroSpo2}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div
                      className="flex items-center gap-[3px] h-5"
                      aria-hidden="true"
                    >
                      <span className="wave-bar w-[2px] h-2 bg-emerald rounded-full" />
                      <span
                        className="wave-bar w-[2px] h-4 bg-emerald rounded-full"
                        style={{ animationDelay: "0.15s" }}
                      />
                      <span
                        className="wave-bar w-[2px] h-3 bg-emerald rounded-full"
                        style={{ animationDelay: "0.3s" }}
                      />
                      <span
                        className="wave-bar w-[2px] h-5 bg-emerald rounded-full"
                        style={{ animationDelay: "0.45s" }}
                      />
                    </div>
                    <Link
                      to="/er"
                      className="px-2.5 py-1 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-[11px] font-medium text-alabaster whitespace-nowrap transition-colors"
                    >
                      ER View ↗
                    </Link>
                  </div>
                </div>
              </section>
            </aside>

            {/* Right Floating Map Controls */}
            <div className="pointer-events-auto flex flex-col items-center gap-2 relative">
              <div className="relative">
                <div className="liquid-pill p-1.5 rounded-pill">
                  <button
                    id="btn-layers"
                    type="button"
                    aria-label="Toggle map layers"
                    onClick={() => setLayersOpen((v) => !v)}
                    className="w-8 h-8 rounded-pill flex items-center justify-center text-alabaster hover:bg-white/10 transition-colors"
                  >
                    <svg
                      className="w-4 h-4"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 2L2 7l10 5 10-5-10-5z" />
                      <path d="M2 12l10 5 10-5" />
                      <path d="M2 17l10 5 10-5" />
                    </svg>
                  </button>
                </div>

                {layersOpen ? (
                  <div className="liquid-glass absolute right-12 top-0 w-44 p-2 rounded-[18px] flex flex-col gap-1 z-50">
                    {(
                      [
                        ["satellite", "Satellite"],
                        ["roads", "Road Labels"],
                        ["traffic", "Traffic"],
                        ["floods", "Floods"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setLayers((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-inner bg-white/[0.08] hover:bg-white/[0.14] text-[11.5px] text-alabaster flex items-center justify-between transition-colors"
                      >
                        <span>{label}</span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            layers[key] ? "bg-emerald" : "bg-silver/40"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="liquid-pill p-1.5 rounded-pill flex flex-col items-center gap-1">
                <button
                  id="btn-zoom-in"
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => dispatchMapCommand("zoomIn")}
                  className="w-8 h-8 rounded-pill flex items-center justify-center text-alabaster hover:bg-white/10 transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                <button
                  id="btn-zoom-out"
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => dispatchMapCommand("zoomOut")}
                  className="w-8 h-8 rounded-pill flex items-center justify-center text-alabaster hover:bg-white/10 transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  >
                    <path d="M5 12h14" />
                  </svg>
                </button>
                <div className="w-4 h-px bg-white/15" />
                <button
                  id="btn-recenter"
                  type="button"
                  aria-label="Recenter on ambulance"
                  onClick={() => dispatchMapCommand("recenter")}
                  className="w-8 h-8 rounded-pill flex items-center justify-center text-alabaster hover:bg-white/10 transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {/* ZONE 5 — Bottom Floating Liquid Glass Anchors */}
          <footer className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] items-end gap-4 pointer-events-none">
            <div className="hidden lg:block" aria-hidden="true" />

            <div className="pointer-events-auto flex flex-col items-center gap-2">
              <div
                className="flex items-center gap-2.5 text-[12px] whitespace-nowrap"
                aria-label="Journey progress"
              >
                <span className="text-alabaster font-medium">
                  Dispatched <span className="text-emerald">✓</span>
                </span>
                <span className="text-silver/50">—</span>
                <span className="text-alabaster font-medium">
                  Bed Held <span className="text-emerald">✓</span>
                </span>
                <span className="text-silver/50">—</span>
                <span className="text-alabaster font-medium">
                  En Route <span className="text-vermilion">•</span>
                </span>
                <span className="text-silver/50">—</span>
                <span
                  className={
                    preAlertSent ? "text-emerald font-medium" : "text-silver"
                  }
                >
                  ER Ready {preAlertSent ? "✓" : ""}
                </span>
              </div>

              <div className="relative w-[clamp(20rem,29vw,27rem)]">
                {quickActionsOpen ? (
                  <div className="liquid-glass absolute left-0 bottom-14 w-56 p-1.5 rounded-[18px] flex flex-col gap-1 z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickActionsOpen(false);
                        setVoiceOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-inner hover:bg-white/[0.10] text-left text-[12px] text-alabaster flex items-center justify-between transition-colors"
                    >
                      <span>Voice Triage</span>
                      <span className="text-[11px] text-vermilion">Mic</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickActionsOpen(false);
                        setNewCaseOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-inner hover:bg-white/[0.10] text-left text-[12px] text-alabaster flex items-center justify-between transition-colors"
                    >
                      <span>New Case</span>
                      <span className="text-[11px] text-silver">Intake</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickActionsOpen(false);
                        setFamilyOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-inner hover:bg-white/[0.10] text-left text-[12px] text-alabaster flex items-center justify-between transition-colors"
                    >
                      <span>Family Tracker</span>
                      <span className="text-[11px] text-emerald">Share</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickActionsOpen(false);
                        setSmsOpen(true);
                      }}
                      className="w-full px-3 py-2 rounded-inner hover:bg-white/[0.10] text-left text-[12px] text-alabaster flex items-center justify-between transition-colors"
                    >
                      <span>Offline SMS Fallback</span>
                      <span className="text-[11px] text-amber-soft">
                        Preview
                      </span>
                    </button>
                  </div>
                ) : null}

                {searchFocused && filteredHospitals.length > 0 ? (
                  <div className="liquid-glass absolute inset-x-0 bottom-14 p-1.5 rounded-[18px] max-h-56 overflow-y-auto thin-scroll flex flex-col gap-0.5 z-50">
                    {filteredHospitals.slice(0, 6).map((h) => (
                      <button
                        key={h.key}
                        type="button"
                        onMouseDown={() => handleSelectHospital(h.key)}
                        className="w-full px-3 py-2 rounded-inner hover:bg-white/[0.10] text-left flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="text-[12px] text-alabaster truncate">
                          {h.name}
                        </span>
                        <span className="text-[11px] font-mono text-silver shrink-0">
                          {h.etaMin}m · {h.icu} ICU
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="liquid-pill h-12 px-2 rounded-pill flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Quick actions"
                    onClick={() => setQuickActionsOpen((v) => !v)}
                    className="w-8 h-8 rounded-pill bg-white/[0.08] hover:bg-white/[0.14] flex items-center justify-center text-alabaster shrink-0 transition-colors"
                  >
                    +
                  </button>
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() =>
                      window.setTimeout(() => setSearchFocused(false), 120)
                    }
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Speak triage or search hospital..."
                    aria-label="Search hospital or speak triage"
                    className="flex-1 min-w-0 bg-transparent border-0 text-[12.5px] text-alabaster placeholder:text-silver/70 focus:ring-0 focus:outline-none px-1.5"
                  />
                  <button
                    type="button"
                    aria-label="Open voice triage"
                    onClick={() => setVoiceOpen(true)}
                    className="w-8 h-8 rounded-pill bg-vermilion/20 hover:bg-vermilion/35 border border-vermilion/40 flex items-center justify-center text-vermilion shrink-0 transition-colors"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" x2="12" y1="19" y2="22" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            <div className="hidden lg:flex justify-end pointer-events-auto">
              <button
                type="button"
                onClick={() => dispatchMapCommand("recenter")}
                className="liquid-pill h-11 px-4 rounded-pill flex items-center gap-2 whitespace-nowrap hover:bg-white/[0.08] transition-colors"
              >
                <span className="w-2 h-2 rounded-full bg-vermilion shadow-[0_0_8px_#EC723B]" />
                <span className="font-mono text-[12px] font-medium text-alabaster">
                  {activeCase.unitId}
                </span>
                <span className="text-silver/50">·</span>
                <span className="font-mono text-[12px] text-alabaster tabular-nums">
                  {activeCase.speed}
                </span>
                <span className="text-silver/50">·</span>
                <span className="font-mono text-[12px] text-silver tabular-nums">
                  {activeHospital.distKm} km left
                </span>
                <span className="text-silver/50">·</span>
                <span className="font-mono text-[12px] font-medium text-emerald tabular-nums">
                  ETA {activeCase.etaClock}
                </span>
              </button>
            </div>
          </footer>
        </div>

        {/* 10-Hospital Selector Drawer */}
        {drawerOpen ? (
          <div className="liquid-glass fixed left-4 lg:left-5 top-[4.5rem] bottom-[5.2rem] w-[clamp(19.5rem,25vw,23.5rem)] z-50 rounded-card p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-medium tracking-[0.06em] text-silver uppercase">
                  MUMBAI &amp; THANE
                </div>
                <h2 className="text-[15px] font-medium text-alabaster">
                  Choose Hospital (10 Ready)
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close hospital picker"
                onClick={() => setDrawerOpen(false)}
                className="w-8 h-8 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster text-[13px]"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto thin-scroll flex flex-col gap-1.5 pr-0.5">
              {STITCH_ROUTE_HOSPITALS.map((h) => (
                <button
                  key={h.key}
                  type="button"
                  onClick={() => handleSelectHospital(h.key)}
                  className={`w-full px-3 py-2.5 rounded-inner border text-left flex items-center justify-between gap-2 transition-colors ${
                    h.key === activeHospital.key
                      ? "bg-emerald/15 border-emerald/40"
                      : "bg-white/[0.05] hover:bg-white/[0.10] border-white/[0.08]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-alabaster truncate">
                      {h.name}
                    </div>
                    <div className="text-[11px] text-silver truncate">
                      {h.area} · {h.type} · {h.specialties.join(", ")}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[12px] font-mono text-alabaster tabular-nums">
                      {h.etaMin}m
                    </div>
                    <div
                      className={`text-[10.5px] font-mono ${statusTextClass(h.tone)}`}
                    >
                      {h.icu} ICU
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* New Case Modal */}
        {newCaseOpen ? (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="liquid-glass w-full max-w-md rounded-card p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-medium text-alabaster">
                  New Emergency Case
                </h2>
                <button
                  type="button"
                  aria-label="Close new case dialog"
                  onClick={() => setNewCaseOpen(false)}
                  className="w-8 h-8 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-pill bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setNewCaseTab("presets")}
                  className={`h-8 rounded-pill text-[12px] transition-colors ${
                    newCaseTab === "presets"
                      ? "bg-white/15 text-alabaster font-medium"
                      : "text-silver hover:text-alabaster"
                  }`}
                >
                  Quick Presets
                </button>
                <button
                  type="button"
                  onClick={() => setNewCaseTab("custom")}
                  className={`h-8 rounded-pill text-[12px] transition-colors ${
                    newCaseTab === "custom"
                      ? "bg-white/15 text-alabaster font-medium"
                      : "text-silver hover:text-alabaster"
                  }`}
                >
                  Custom Case
                </button>
              </div>

              {newCaseTab === "presets" ? (
                <div className="flex flex-col gap-1.5">
                  {Object.values(STITCH_CASES).map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => applyPresetCase(c.key)}
                      className="w-full px-3.5 py-2.5 rounded-inner bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.08] text-left flex items-center justify-between gap-2 transition-colors"
                    >
                      <div>
                        <div className="text-[12.5px] font-medium text-alabaster">
                          {c.title}
                        </div>
                        <div className="text-[11px] text-silver">
                          {c.unitId} · {c.needSpec}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-vermilion">
                        {c.severity}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <form
                  className="flex flex-col gap-2.5"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    setCustomCase({
                      title: customDesc.trim() || "Emergency Transfer",
                      hr: customHr.trim() || "110",
                      spo2: customSpo2.trim().endsWith("%")
                        ? customSpo2.trim()
                        : `${customSpo2.trim() || "92"}%`,
                      origin: PICKUP_ZONES[customZone] ?? [72.8889, 19.0863],
                    });
                    setNewCaseOpen(false);
                    showToast("Custom case applied & routed", "emerald");
                  }}
                >
                  <div>
                    <label className="text-[11px] text-silver block mb-1">
                      Chief Complaint
                    </label>
                    <input
                      value={customDesc}
                      onChange={(e) => setCustomDesc(e.target.value)}
                      className="w-full h-9 px-3 rounded-inner bg-white/[0.06] border border-white/[0.10] text-[12.5px] text-alabaster focus:border-emerald/50 focus:ring-0"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-silver block mb-1">
                        Pickup Area
                      </label>
                      <select
                        value={customZone}
                        onChange={(e) => setCustomZone(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-inner bg-[#101715] border border-white/[0.10] text-[12.5px] text-alabaster focus:border-emerald/50 focus:ring-0"
                      >
                        <option value="kurla">Kurla West</option>
                        <option value="chembur">Chembur</option>
                        <option value="dadar">Dadar East</option>
                        <option value="andheri">Andheri East</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-silver block mb-1">
                        Needed Care
                      </label>
                      <select className="w-full h-9 px-2.5 rounded-inner bg-[#101715] border border-white/[0.10] text-[12.5px] text-alabaster focus:border-emerald/50 focus:ring-0">
                        <option value="Heart Lab">Heart Lab</option>
                        <option value="Trauma">Trauma</option>
                        <option value="Stroke Unit">Stroke Unit</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-silver block mb-1">
                        Heart Rate (bpm)
                      </label>
                      <input
                        type="number"
                        value={customHr}
                        onChange={(e) => setCustomHr(e.target.value)}
                        className="w-full h-9 px-3 rounded-inner bg-white/[0.06] border border-white/[0.10] text-[12.5px] text-alabaster focus:border-emerald/50 focus:ring-0"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-silver block mb-1">
                        Oxygen (%)
                      </label>
                      <input
                        type="number"
                        value={customSpo2}
                        onChange={(e) => setCustomSpo2(e.target.value)}
                        className="w-full h-9 px-3 rounded-inner bg-white/[0.06] border border-white/[0.10] text-[12.5px] text-alabaster focus:border-emerald/50 focus:ring-0"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="liquid-cta h-10 rounded-pill text-[13px] font-semibold mt-1"
                  >
                    Apply &amp; Compute Live Route
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : null}

        {/* Voice Triage Modal */}
        {voiceOpen ? (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="liquid-glass w-full max-w-md rounded-card p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-vermilion animate-pulse" />
                  <span className="text-[11px] font-medium tracking-[0.06em] text-silver uppercase">
                    HANDS-FREE VOICE TRIAGE
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setVoiceOpen(false)}
                  className="w-8 h-8 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                {VOICE_PRESETS.map((vp) => (
                  <button
                    key={vp.key}
                    type="button"
                    onClick={() => setSelectedVoiceKey(vp.key)}
                    className={`w-full px-3 py-2 rounded-inner text-left text-[12px] text-alabaster flex items-center justify-between border transition-colors ${
                      selectedVoiceKey === vp.key
                        ? "bg-white/[0.14] border-emerald/45"
                        : "bg-white/[0.06] hover:bg-white/[0.12] border-transparent"
                    }`}
                  >
                    <span className="truncate">{vp.quote}</span>
                    <span className={`text-[11px] shrink-0 ml-2 ${vp.tone}`}>
                      {vp.tag}
                    </span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => applyPresetCase(selectedVoiceKey)}
                className="liquid-cta h-10 rounded-pill text-[13px] font-semibold"
              >
                Apply Triage &amp; Reroute
              </button>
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
                    En Route · {activeHospital.shortName}
                  </span>
                </div>
                <div className="text-[2.2rem] font-light text-alabaster tabular-nums leading-none">
                  {activeHospital.etaMin} min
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

        {/* Offline SMS Fallback Modal */}
        {smsOpen ? (
          <div className="fixed inset-0 z-50 bg-obsidian/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="liquid-glass rounded-card w-[min(24rem,92vw)] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-amber-soft">
                  Offline SMS Burst Preview
                </span>
                <button
                  type="button"
                  onClick={() => setSmsOpen(false)}
                  className="w-7 h-7 rounded-pill bg-white/[0.08] hover:bg-white/[0.15] text-alabaster"
                >
                  ✕
                </button>
              </div>
              <pre className="rounded-inner bg-[#0B100F] border border-white/[0.08] p-3 font-mono text-[11px] text-alabaster whitespace-pre-wrap leading-relaxed">
                {`CZ|${activeCase.unitId}|DEST:${activeHospital.shortName}|ETA:${activeHospital.etaMin}m|HR:${heroHr}|SPO2:${heroSpo2}|BAY:${activeHospital.bay}`}
              </pre>
              <button
                type="button"
                onClick={() => {
                  setSmsOpen(false);
                  showToast(
                    "SMS fallback queued for tunnel reconnect",
                    "amber",
                  );
                }}
                className="liquid-cta h-9 rounded-pill text-[12.5px] font-semibold"
              >
                Queue SMS Burst
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
