import {
  ArrowUpRight,
  Compass,
  Copy,
  Crosshair,
  Minus,
  Plus,
  Share2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import type { FloodZone } from "../../../../packages/contracts/src/index";
import { MumbaiMapCanvas } from "../components/route/MumbaiMapCanvas";
import type { MapCameraCommand } from "../components/route/MumbaiMapCanvas";
import { RankedHospitalsRail } from "../components/route/RankedHospitalsRail";
import { VoiceTriageBar } from "../components/route/VoiceTriageBar";
import {
  buildRouteSpline,
  executeVoiceCommand,
} from "../components/route/route-geometry";
import {
  formatCountdownMs,
  formatMinutes,
  formatMinutesSeconds,
} from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";
import type { FamilyTrackToken } from "../lib/operational-types";

export function LiveRoutePage() {
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const activeIncident = useOperationalStore((s) => s.activeIncident);
  const environment = useOperationalStore((s) => s.environment);
  const cityMeta = useOperationalStore((s) => s.cityMeta);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const preAlerts = useOperationalStore((s) => s.preAlerts);
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const holdBed = useOperationalStore((s) => s.holdBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const sendPreAlert = useOperationalStore((s) => s.sendPreAlert);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);
  const submitVoiceTriage = useOperationalStore((s) => s.submitVoiceTriage);
  const setFloodsActive = useOperationalStore((s) => s.setFloodsActive);
  const tickLocks = useOperationalStore((s) => s.tickLocks);

  const [is3D, setIs3D] = useState(true);
  const [routeDetour, setRouteDetour] = useState(true);
  const [cameraCmd, setCameraCmd] = useState<MapCameraCommand | null>(null);
  const [selectedFlood, setSelectedFlood] = useState<FloodZone | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [voiceMessage, setVoiceMessage] = useState<string | null>(null);
  const [shareToken, setShareToken] = useState<FamilyTrackToken | null>(null);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      tickLocks(current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [tickLocks]);

  const selected =
    hospitals.find((h) => h.staticData.id === selectedHospitalId) ??
    hospitals[0];

  const rank2Alternate = useMemo(
    () =>
      hospitals.find(
        (h) =>
          h.staticData.id !== selected?.staticData.id && h.readiness.eligible,
      ) ?? hospitals.find((h) => h.staticData.id !== selected?.staticData.id),
    [hospitals, selected],
  );

  const primaryRoute = useMemo(() => {
    if (!selected) {
      return {
        coordinates: [activeIncident.originCoordinates],
        avoidsFloodZones: [],
        intersectsFloodZones: [],
        distanceKm: 0,
      };
    }
    return buildRouteSpline(
      activeIncident.originCoordinates,
      selected.staticData.location.coordinates,
      cityMeta.floodZones,
      environment.floodsActive,
      routeDetour,
    );
  }, [
    activeIncident.originCoordinates,
    cityMeta.floodZones,
    environment.floodsActive,
    routeDetour,
    selected,
  ]);

  const alternateRoute = useMemo(() => {
    if (!rank2Alternate) {
      return null;
    }
    return buildRouteSpline(
      activeIncident.originCoordinates,
      rank2Alternate.staticData.location.coordinates,
      cityMeta.floodZones,
      environment.floodsActive,
      true,
    );
  }, [
    activeIncident.originCoordinates,
    cityMeta.floodZones,
    environment.floodsActive,
    rank2Alternate,
  ]);

  const activeLock = selected
    ? bedLocks.find(
        (l) =>
          l.hospital_id === selected.staticData.id &&
          (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
      )
    : undefined;

  const lockRemainingMs =
    activeLock?.lock_expires_at !== null &&
    activeLock?.lock_expires_at !== undefined
      ? Date.parse(activeLock.lock_expires_at) - nowMs
      : null;

  function pushCamera(
    action: MapCameraCommand["action"],
    target?: [number, number],
    zoom?: number,
  ) {
    setCameraCmd((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      action,
      target,
      zoom,
    }));
  }

  function handleSelectHospital(hospitalId: string) {
    const res = selectHospital(hospitalId);
    if (!res.ok) {
      setFeedback(res.error ?? "Unable to switch hospital.");
      return;
    }
    const target = hospitals.find((h) => h.staticData.id === hospitalId);
    if (target) {
      setFeedback(`Active route switched to ${target.staticData.short_name}.`);
      pushCamera("flyTo", target.staticData.location.coordinates, 12.6);
    }
  }

  function handleInspectFlood(zone: FloodZone | null) {
    setSelectedFlood(zone);
    if (zone) {
      pushCamera("flyTo", zone.centroid.coordinates, 13.6);
    }
  }

  function handleLockToggle() {
    if (!selected) {
      return;
    }
    if (activeLock) {
      const res = releaseBed(activeLock.bed_id, "Released from Live Route");
      setFeedback(
        res.ok
          ? `Released lock at ${selected.staticData.short_name}.`
          : (res.error ?? "Unable to release lock."),
      );
      return;
    }
    const res = holdBed(selected.staticData.id);
    setFeedback(
      res.ok
        ? `15-min simulated ICU soft-lock held at ${selected.staticData.short_name}.`
        : (res.error ?? "Unable to hold bed."),
    );
  }

  function handleShareEta() {
    if (!selected) {
      return;
    }
    let alert = preAlerts.find((a) => a.hospitalId === selected.staticData.id);
    if (!alert) {
      const created = sendPreAlert({ hospitalId: selected.staticData.id });
      if (!created.ok || !created.data) {
        setFeedback(created.error ?? "Unable to prepare share link.");
        return;
      }
      alert = created.data;
    }
    const tokenRes = createTrackToken(alert.alertId);
    if (!tokenRes.ok || !tokenRes.data) {
      setFeedback(tokenRes.error ?? "Unable to create family ETA token.");
      return;
    }
    setCopied(false);
    setShareToken(tokenRes.data);
  }

  function handleVoiceExecute(transcript: string, mode: "text" | "voice") {
    const result = executeVoiceCommand(transcript, mode, {
      submitVoiceTriage,
      setFloodsActive,
      holdBed,
      selectHospital,
      sendPreAlert,
      selectedHospitalId,
      hospitals,
    });
    setVoiceMessage(result.message);
    if (
      result.command?.intent === "OVERRIDE_HOSPITAL" &&
      result.command.targetHospitalId
    ) {
      const target = hospitals.find(
        (h) => h.staticData.id === result.command?.targetHospitalId,
      );
      if (target) {
        pushCamera("flyTo", target.staticData.location.coordinates, 12.6);
      }
    }
  }

  async function handleCopyTrackLink() {
    if (!shareToken) {
      return;
    }
    const url = `${window.location.origin}/track/${shareToken.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (!selected) {
    return (
      <div className="liquid-glass my-auto self-center rounded-3xl p-6 text-center text-[13px] text-muted-mineral">
        No City Pack hospitals loaded.
      </div>
    );
  }

  const driveSeconds = selected.readiness.ttdc.t_travel_seconds;
  const prepSeconds = selected.readiness.ttdc.t_bay_prep_seconds;
  const floodPenaltySeconds = selected.readiness.ttdc.t_flood_penalty_seconds;
  const ttdcSeconds = selected.readiness.ttdc.ttdc_total_seconds;
  const freeBeds = selected.readiness.available_icu_beds ?? 0;
  const driveShare = Math.min(
    90,
    Math.max(
      40,
      Math.round(
        (driveSeconds / Math.max(1, driveSeconds + prepSeconds)) * 100,
      ),
    ),
  );
  const backups = hospitals
    .filter((h) => h.staticData.id !== selected.staticData.id)
    .slice(0, 2);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3">
      {/* Full-bleed MapLibre GL stage on desktop; framed hero canvas on mobile */}
      <div className="relative h-[340px] w-full overflow-hidden rounded-3xl border border-white/10 sm:h-[400px] lg:pointer-events-auto lg:fixed lg:inset-0 lg:z-0 lg:h-auto lg:rounded-none lg:border-0">
        <MumbaiMapCanvas
          origin={activeIncident.originCoordinates}
          originLabel={activeIncident.originLabel}
          hospitals={hospitals}
          floodZones={cityMeta.floodZones}
          corridors={cityMeta.corridors}
          selectedHospitalId={selected.staticData.id}
          bedLocks={bedLocks}
          floodsActive={environment.floodsActive}
          primaryRoute={primaryRoute}
          alternateRoute={alternateRoute}
          is3D={is3D}
          cameraCommand={cameraCmd}
          selectedFloodId={selectedFlood?.id ?? null}
          onSelectHospital={handleSelectHospital}
          onSelectFloodZone={handleInspectFlood}
        />

        {/* Compact Flood Hazard Inspector Popup */}
        {selectedFlood ? (
          <div className="liquid-glass absolute bottom-3 left-3 right-3 z-20 flex flex-col gap-1.5 rounded-2xl p-3 sm:left-auto sm:right-4 sm:w-80 lg:bottom-24 lg:left-1/2 lg:right-auto lg:-translate-x-1/2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-arterial-crimson">
                  {selectedFlood.severity_tier} · +
                  {Math.round(selectedFlood.default_penalty_seconds / 60)}m
                  penalty
                </span>
                <h3 className="truncate text-[13px] font-medium text-on-surface">
                  {selectedFlood.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close flood zone details"
                onClick={() => setSelectedFlood(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-muted-mineral hover:text-on-surface"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11.5px] leading-snug text-muted-mineral">
              {selectedFlood.historical_note}
            </p>
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-recessed-slate">
              Static City Pack Baseline · Simulated Overlay
            </span>
          </div>
        ) : null}

        {/* Mobile/Compact Map Controls */}
        <div
          className="absolute right-3 top-3 z-20 flex flex-col gap-1.5 lg:hidden"
          role="toolbar"
          aria-label="Map view controls"
        >
          <div className="liquid-pill flex rounded-full p-0.5 font-mono text-[10px]">
            <button
              type="button"
              onClick={() => setIs3D(false)}
              className={`min-h-8 rounded-full px-2.5 ${
                !is3D ? "bg-white/18 text-on-surface" : "text-muted-mineral"
              }`}
            >
              2D
            </button>
            <button
              type="button"
              onClick={() => setIs3D(true)}
              className={`min-h-8 rounded-full px-2.5 ${
                is3D ? "bg-white/18 text-on-surface" : "text-muted-mineral"
              }`}
            >
              3D
            </button>
          </div>
        </div>
      </div>

      {/* Floating Smoked-Glass HUD Overlay Row (pointer-events pass through to map) */}
      <div className="pointer-events-none relative z-20 flex min-h-0 flex-1 flex-col justify-between gap-3">
        <div className="flex min-h-0 flex-1 flex-col items-stretch justify-between gap-3 lg:flex-row lg:items-center">
          {/* Left Floating Smoked-Glass Rail — Active Case + Destination + Actions */}
          <aside
            aria-label="Active transfer summary"
            className="pointer-events-auto flex w-full flex-col gap-2.5 lg:w-[clamp(19rem,23vw,21.5rem)]"
          >
            <section className="liquid-glass flex flex-col gap-2.5 rounded-3xl p-4">
              {/* Case Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-signal-vermilion"
                      aria-hidden="true"
                    />
                    <h1 className="truncate text-[14px] font-medium text-on-surface">
                      {activeIncident.acuity.replace("_", "-")} Transfer
                    </h1>
                    <span className="rounded-full border border-arterial-crimson/40 bg-arterial-crimson/18 px-2 py-0.5 font-mono text-[10px] uppercase text-on-surface">
                      Critical
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                    {activeIncident.ambulanceUnitId} · Simulation
                  </p>
                </div>

                {/* 2D / 3D Tilt Toggle */}
                <div
                  className="hidden items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5 font-mono text-[10px] lg:flex"
                  role="group"
                  aria-label="Map perspective toggle"
                >
                  <button
                    type="button"
                    onClick={() => setIs3D(false)}
                    aria-pressed={!is3D}
                    className={`min-h-7 rounded-full px-2 transition-colors ${
                      !is3D
                        ? "bg-white/18 text-on-surface"
                        : "text-muted-mineral hover:text-on-surface"
                    }`}
                  >
                    2D
                  </button>
                  <button
                    type="button"
                    onClick={() => setIs3D(true)}
                    aria-pressed={is3D}
                    className={`min-h-7 rounded-full px-2 transition-colors ${
                      is3D
                        ? "bg-white/18 text-on-surface"
                        : "text-muted-mineral hover:text-on-surface"
                    }`}
                  >
                    3D
                  </button>
                </div>
              </div>

              {/* Flood Detour Strip */}
              {environment.floodsActive ? (
                <div className="crimson-wash rounded-[12px] px-3 py-2 text-[11.5px] leading-snug text-on-surface">
                  <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-signal-vermilion">
                    Flood Detour Active ·{" "}
                  </span>
                  Avoiding {primaryRoute.avoidsFloodZones.length} active zone
                  {primaryRoute.avoidsFloodZones.length === 1 ? "" : "s"}
                  {floodPenaltySeconds > 0
                    ? ` (+${Math.round(floodPenaltySeconds / 60)}m penalty)`
                    : ""}
                </div>
              ) : null}

              {/* Selected Destination Readout */}
              <div className="emerald-lock-card flex flex-col gap-2 rounded-[14px] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                      Best Ready Destination
                    </span>
                    <h2 className="truncate text-[17px] font-medium text-on-surface">
                      {selected.staticData.short_name}
                    </h2>
                  </div>
                  <span className="shrink-0 rounded-full border border-surgical-emerald/35 bg-surgical-emerald/15 px-2 py-0.5 font-mono text-[10px] uppercase text-surgical-emerald tabular-nums">
                    {activeLock
                      ? lockRemainingMs !== null
                        ? `Held · ${formatCountdownMs(lockRemainingMs)}`
                        : activeLock.state
                      : `${freeBeds} ICU Sim`}
                  </span>
                </div>

                <div className="flex items-baseline gap-2.5">
                  <span className="text-[34px] font-light leading-none tracking-tight text-on-surface tabular-nums">
                    {formatMinutes(driveSeconds)}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-muted-mineral tabular-nums">
                    TTDC {formatMinutesSeconds(ttdcSeconds)}
                  </span>
                </div>

                {/* Detour vs Direct Route Option Toggle */}
                <div className="grid grid-cols-2 gap-1 rounded-full border border-white/[0.08] bg-white/[0.04] p-0.5">
                  <button
                    type="button"
                    onClick={() => setRouteDetour(true)}
                    aria-pressed={routeDetour}
                    className={`min-h-7 rounded-full px-2 text-[11px] font-medium transition-colors tabular-nums ${
                      routeDetour
                        ? "border border-signal-vermilion/45 bg-signal-vermilion/18 text-on-surface"
                        : "text-muted-mineral hover:text-on-surface"
                    }`}
                  >
                    Detour · {primaryRoute.distanceKm.toFixed(1)} km
                  </button>
                  <button
                    type="button"
                    onClick={() => setRouteDetour(false)}
                    aria-pressed={!routeDetour}
                    className={`min-h-7 rounded-full px-2 text-[11px] transition-colors ${
                      !routeDetour
                        ? "border border-white/25 bg-white/[0.12] text-on-surface"
                        : "text-muted-mineral hover:text-on-surface"
                    }`}
                  >
                    Direct Line
                  </button>
                </div>

                {/* Slim Drive / Prep Split Bar */}
                <div className="flex flex-col gap-1">
                  <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-signal-vermilion transition-all duration-300"
                      style={{ width: `${driveShare}%` }}
                    />
                    <div
                      className="h-full rounded-full bg-surgical-emerald transition-all duration-300"
                      style={{ width: `${100 - driveShare}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-muted-mineral tabular-nums">
                    {formatMinutes(driveSeconds)} drive ·{" "}
                    {formatMinutes(prepSeconds)} bay prep · {freeBeds} ICU free
                    (Sim)
                  </span>
                </div>
              </div>

              {feedback ? (
                <p
                  role="status"
                  className="matte-card rounded-[10px] px-3 py-1.5 text-[11px] text-on-surface"
                >
                  {feedback}
                </p>
              ) : null}

              {/* Primary Soft-Lock CTA + ER View & Share ETA */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleLockToggle}
                  className="liquid-cta flex min-h-11 w-full items-center justify-center rounded-full px-4 text-[13px] font-semibold"
                >
                  {activeLock ? "Release ICU Lock" : "Hold ICU Bed"}
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <Link
                    to="/er"
                    className="flex min-h-11 items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.11]"
                  >
                    <span>ER View</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleShareEta}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.11]"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Share ETA</span>
                  </button>
                </div>

                <Link
                  to="/hospitals"
                  className="py-1 text-center text-[11.5px] text-muted-mineral transition-colors hover:text-on-surface"
                >
                  Choose another hospital
                </Link>
              </div>
            </section>

            {/* 2 Quick Backup Pills */}
            <div className="flex flex-col gap-1.5">
              {backups.map((hospital) => (
                <button
                  key={hospital.staticData.id}
                  type="button"
                  onClick={() => handleSelectHospital(hospital.staticData.id)}
                  className="liquid-pill flex min-h-11 w-full items-center justify-between gap-2 rounded-full px-3.5 text-left transition-colors hover:bg-white/[0.08]"
                >
                  <span className="truncate text-[12px] font-medium text-on-surface">
                    {hospital.staticData.short_name}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-muted-mineral tabular-nums">
                    {formatMinutes(hospital.readiness.ttdc.t_travel_seconds)} ·{" "}
                    {hospital.readiness.available_icu_beds ?? 0} ICU
                  </span>
                </button>
              ))}
            </div>
          </aside>

          {/* Right Cluster: Slender Map Controls + Ranked Hospitals & Flood Chips */}
          <div className="flex items-center gap-2.5 self-stretch lg:self-center">
            <div
              className="pointer-events-auto hidden flex-col items-center gap-2 lg:flex"
              role="toolbar"
              aria-label="Map camera controls"
            >
              <div className="liquid-pill flex flex-col items-center gap-1 rounded-full p-1">
                <button
                  type="button"
                  aria-label="Reset map bearing"
                  onClick={() => pushCamera("resetBearing")}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-white/10"
                >
                  <Compass
                    className="h-4 w-4 text-signal-vermilion"
                    aria-hidden="true"
                  />
                </button>
                <div className="h-px w-4 bg-white/15" />
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => pushCamera("zoomIn")}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-white/10"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => pushCamera("zoomOut")}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-white/10"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <div className="h-px w-4 bg-white/15" />
                <button
                  type="button"
                  aria-label="Recenter on Mumbai corridor"
                  onClick={() => pushCamera("recenter")}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-on-surface transition-colors hover:bg-white/10"
                >
                  <Crosshair className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <RankedHospitalsRail
              hospitals={hospitals}
              selectedHospitalId={selected.staticData.id}
              floodZones={cityMeta.floodZones}
              floodsActive={environment.floodsActive}
              selectedFloodId={selectedFlood?.id ?? null}
              onChooseHospital={handleSelectHospital}
              onInspectFloodZone={handleInspectFlood}
            />
          </div>
        </div>

        {/* Bottom Floating Dock: Voice Triage Bar + Active Unit Telemetry Pill */}
        <footer className="flex flex-col items-center justify-between gap-2 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-end">
          <div className="hidden lg:block" aria-hidden="true" />

          <VoiceTriageBar
            lastMessage={voiceMessage}
            onExecute={handleVoiceExecute}
          />

          <div className="pointer-events-auto flex items-center justify-end lg:justify-self-end">
            <button
              type="button"
              onClick={() => pushCamera("recenter")}
              className="liquid-pill flex min-h-10 items-center gap-2 rounded-full px-3.5 font-mono text-[11px] text-on-surface transition-colors hover:bg-white/[0.08] whitespace-nowrap"
            >
              <span
                className="h-2 w-2 rounded-full bg-signal-vermilion"
                aria-hidden="true"
              />
              <span>{activeIncident.ambulanceUnitId}</span>
              <span className="text-recessed-slate">·</span>
              <span className="text-surgical-emerald tabular-nums">
                ETA {formatMinutes(driveSeconds)}
              </span>
              <span className="text-recessed-slate">·</span>
              <span className="text-muted-mineral">Sim</span>
            </button>
          </div>
        </footer>
      </div>

      {/* Share Family ETA Modal */}
      {shareToken ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share Family ETA Link"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="liquid-glass flex w-full max-w-sm flex-col gap-3 rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-surgical-emerald">
                Family Live Tracker · Safe Link
              </span>
              <button
                type="button"
                aria-label="Close share dialog"
                onClick={() => setShareToken(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.08] text-muted-mineral hover:text-on-surface"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="matte-card flex flex-col gap-1.5 rounded-[14px] p-3.5">
              <p className="text-[14px] font-medium text-on-surface">
                En route to {shareToken.destinationName}
              </p>
              <p className="text-[12px] text-muted-mineral tabular-nums">
                ETA {formatMinutes(shareToken.etaSeconds)} · Clinical jargon and
                patient identifiers omitted.
              </p>
              <code className="mt-1 block truncate rounded-[8px] bg-[#090c0b] px-2.5 py-2 font-mono text-[11px] text-on-surface">
                /track/{shareToken.token}
              </code>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyTrackLink()}
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 text-[12px] font-medium text-on-surface hover:bg-white/[0.14]"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{copied ? "Copied" : "Copy Link"}</span>
              </button>
              <Link
                to={`/track/${shareToken.token}`}
                onClick={() => setShareToken(null)}
                className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold"
              >
                Open Tracker
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
