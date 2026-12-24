import {
  ChevronDown,
  Clock,
  ExternalLink,
  Hospital as HospitalIcon,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { ErApproachRadar } from "../components/er/ErApproachRadar";
import { ErBayStatusTab } from "../components/er/ErBayStatusTab";
import { ErBedLogTab } from "../components/er/ErBedLogTab";
import type {
  CapacityAdjusterItem,
  ErBaySlot,
  SessionLogEntry,
} from "../components/er/er-helpers";
import {
  buildActivityLog,
  deriveBackupHospitals,
  deriveCapacityAdjusters,
  deriveCorridorProgress,
  deriveErBays,
  formatLockBadgeLabel,
  projectFamilyEtaView,
} from "../components/er/er-helpers";
import {
  ErFamilyPreviewModal,
  ErRedirectModal,
} from "../components/er/ErModals";
import { ErIncomingPanels } from "../components/er/ErIncomingPanels";
import "../components/er/er-portal.css";
import { formatMinutesSeconds } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";
import type {
  BayChecklistKey,
  FamilyTrackToken,
} from "../lib/operational-types";

type ErTab = "incoming" | "bay" | "log";

const ER_TABS: ReadonlyArray<{ id: ErTab; label: string }> = [
  { id: "incoming", label: "Incoming" },
  { id: "bay", label: "Bay Status" },
  { id: "log", label: "Bed Log" },
];

const BAY_STATUS_CYCLE: Record<ErBaySlot["status"], ErBaySlot["status"]> = {
  Ready: "Preparing",
  Preparing: "Occupied",
  Occupied: "Ready",
};

const BADGE_TONE_CLASSES: Record<
  "emerald" | "vermilion" | "ochre" | "crimson" | "neutral",
  string
> = {
  emerald:
    "border-surgical-emerald/35 bg-surgical-emerald/12 text-surgical-emerald",
  vermilion:
    "border-signal-vermilion/35 bg-signal-vermilion/12 text-signal-vermilion",
  ochre: "border-tactical-ochre/35 bg-tactical-ochre/12 text-tactical-ochre",
  crimson:
    "border-arterial-crimson/35 bg-arterial-crimson/12 text-arterial-crimson",
  neutral: "border-white/12 bg-white/[0.06] text-muted-mineral",
};

export function ErPortalPage() {
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const activeIncident = useOperationalStore((s) => s.activeIncident);
  const preAlerts = useOperationalStore((s) => s.preAlerts);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const bedLockEvents = useOperationalStore((s) => s.bedLockEvents);
  const environment = useOperationalStore((s) => s.environment);
  const floodZoneCount = useOperationalStore(
    (s) => s.cityMeta.floodZones.length,
  );
  const acknowledgePreAlert = useOperationalStore((s) => s.acknowledgePreAlert);
  const setBayStatus = useOperationalStore((s) => s.setBayStatus);
  const toggleBayChecklistItem = useOperationalStore(
    (s) => s.toggleBayChecklistItem,
  );
  const holdBed = useOperationalStore((s) => s.holdBed);
  const confirmBed = useOperationalStore((s) => s.confirmBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const redirectBed = useOperationalStore((s) => s.redirectBed);
  const simulateIcuContention = useOperationalStore(
    (s) => s.simulateIcuContention,
  );
  const sendPreAlert = useOperationalStore((s) => s.sendPreAlert);
  const tickLocks = useOperationalStore((s) => s.tickLocks);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);
  const resolveTrackToken = useOperationalStore((s) => s.resolveTrackToken);

  const [activeTab, setActiveTab] = useState<ErTab>("incoming");
  const [manualHospitalId, setManualHospitalId] = useState<string | null>(null);
  const [hospitalMenuOpen, setHospitalMenuOpen] = useState(false);
  const [redirectOpen, setRedirectOpen] = useState(false);
  const [familyToken, setFamilyToken] = useState<string | null>(null);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [countdown, setCountdown] = useState<{ key: string; elapsed: number }>({
    key: "",
    elapsed: 0,
  });
  const [sessionLogs, setSessionLogs] = useState<Array<SessionLogEntry>>([]);
  const [capacityOverrides, setCapacityOverrides] = useState<
    Record<string, Array<CapacityAdjusterItem>>
  >({});
  const [bayOverrides, setBayOverrides] = useState<
    Record<string, Array<ErBaySlot>>
  >({});
  const [toast, setToast] = useState<{
    message: string;
    tone: "emerald" | "vermilion" | "crimson";
  } | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const effectiveHospitalId = manualHospitalId ?? selectedHospitalId;
  const activeHospital =
    hospitals.find((h) => h.staticData.id === effectiveHospitalId) ??
    hospitals[0];

  const primaryAlert = useMemo(() => {
    if (!activeHospital) {
      return undefined;
    }
    return preAlerts.find((a) => a.hospitalId === activeHospital.staticData.id);
  }, [preAlerts, activeHospital]);

  const fallbackAlert = preAlerts[0];
  const displayAlert = primaryAlert ?? null;

  const activeLock = useMemo(() => {
    if (!activeHospital) {
      return undefined;
    }
    if (displayAlert?.lockId) {
      return bedLocks.find((l) => l.bed_id === displayAlert.lockId);
    }
    return bedLocks.find(
      (l) =>
        l.hospital_id === activeHospital.staticData.id &&
        (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
    );
  }, [bedLocks, displayAlert, activeHospital]);

  const storeEtaAnchor =
    displayAlert?.etaSeconds ??
    activeHospital?.readiness.ttdc.t_travel_seconds ??
    0;

  const anchorKey = `${activeHospital?.staticData.id ?? ""}:${storeEtaAnchor}:${environment.floodsActive}:${environment.trafficLevel}`;
  const elapsedTick = countdown.key === anchorKey ? countdown.elapsed : 0;

  // 1-second live countdown & lock TTL expiration ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      setCountdown((prev) =>
        prev.key === anchorKey
          ? { key: anchorKey, elapsed: prev.elapsed + 1 }
          : { key: anchorKey, elapsed: 1 },
      );
      tickLocks(current);
    }, 1000);
    return () => window.clearInterval(id);
  }, [anchorKey, tickLocks]);

  // Close hospital switcher popover on outside click / Escape
  useEffect(() => {
    if (!hospitalMenuOpen) {
      return;
    }
    const onMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !event.composedPath().includes(menuRef.current)) {
        setHospitalMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHospitalMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [hospitalMenuOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  function pushToast(
    message: string,
    tone: "emerald" | "vermilion" | "crimson" = "emerald",
  ) {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }

  function appendSessionLog(
    badge: string,
    message: string,
    tone: SessionLogEntry["tone"] = "neutral",
    actor = "ER DESK",
  ) {
    const entry: SessionLogEntry = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestampIso: new Date().toISOString(),
      badge,
      tone,
      actor,
      message,
    };
    setSessionLogs((prev) => [entry, ...prev].slice(0, 40));
  }

  const hospitalId = activeHospital?.staticData.id ?? "";

  const backupCandidates = useMemo(
    () => deriveBackupHospitals(hospitals, hospitalId, 3),
    [hospitals, hospitalId],
  );

  const quickHospitals = useMemo(() => {
    const list: typeof hospitals = [];
    const seen = new Set<string>();
    const add = (id: string) => {
      const found = hospitals.find((h) => h.staticData.id === id);
      if (found && !seen.has(id)) {
        seen.add(id);
        list.push(found);
      }
    };
    add(selectedHospitalId);
    for (const h of hospitals.slice(0, 3)) {
      add(h.staticData.id);
      if (list.length >= 3) {
        break;
      }
    }
    return list;
  }, [hospitals, selectedHospitalId]);

  const capacityItems = useMemo(() => {
    if (!activeHospital) {
      return [];
    }
    return (
      capacityOverrides[activeHospital.staticData.id] ??
      deriveCapacityAdjusters(activeHospital)
    );
  }, [capacityOverrides, activeHospital]);

  const baySlots = useMemo(() => {
    if (!activeHospital) {
      return [];
    }
    return (
      bayOverrides[activeHospital.staticData.id] ??
      deriveErBays(
        displayAlert?.requiredCapability ?? "icu",
        activeIncident.ambulanceUnitId,
        displayAlert?.bayStatus ?? "PENDING",
      )
    );
  }, [
    bayOverrides,
    activeHospital,
    displayAlert,
    activeIncident.ambulanceUnitId,
  ]);

  const activityEntries = useMemo(
    () => buildActivityLog(bedLockEvents, preAlerts, sessionLogs),
    [bedLockEvents, preAlerts, sessionLogs],
  );

  function handleSimulateContention() {
    const result = simulateIcuContention();
    if (!result.ok || !result.data) {
      pushToast(result.error ?? "Unable to simulate ICU contention", "crimson");
      return;
    }
    const redirectedHospitalId = result.data.hospital_id;
    appendSessionLog(
      "SIMULATION REDIRECT",
      `Assigned ICU full; redirected to ${hospitals.find((h) => h.staticData.id === redirectedHospitalId)?.staticData.short_name ?? "Rank #2"}`,
      "vermilion",
    );
    setManualHospitalId(null);
    setActiveTab("log");
  }

  if (!activeHospital) {
    return null;
  }

  const liveEtaSeconds = Math.max(0, storeEtaAnchor - elapsedTick);
  const lockBadge = formatLockBadgeLabel(activeLock, nowMs);
  const corridorProgress = deriveCorridorProgress(
    liveEtaSeconds,
    displayAlert?.bayStatus ?? "PENDING",
    activeLock?.state ?? "NONE",
  );

  function ensureFamilyToken(): FamilyTrackToken | null {
    const targetAlert = displayAlert ?? fallbackAlert;
    if (!targetAlert) {
      return null;
    }
    if (familyToken) {
      const existing = resolveTrackToken(familyToken);
      if (existing && existing.alertId === targetAlert.alertId) {
        return existing;
      }
    }
    const res = createTrackToken(targetAlert.alertId);
    if (res.ok && res.data) {
      setFamilyToken(res.data.token);
      return res.data;
    }
    return null;
  }

  const resolvedFamilyRecord = familyToken
    ? resolveTrackToken(familyToken)
    : null;
  const familyView = resolvedFamilyRecord
    ? projectFamilyEtaView(
        resolvedFamilyRecord,
        hospitals.find(
          (h) => h.staticData.id === resolvedFamilyRecord.destinationHospitalId,
        ),
        activeIncident.ambulanceUnitId,
      )
    : null;

  function handleOpenFamilyPreview() {
    const tokenRecord = ensureFamilyToken();
    if (!tokenRecord) {
      pushToast("No active pre-alert to generate a tracking link", "crimson");
      return;
    }
    appendSessionLog(
      "FAMILY LINK",
      `Generated privacy-safe preview token for ${activeHospital?.staticData.short_name ?? "destination"}`,
      "neutral",
    );
    setFamilyOpen(true);
  }

  function handleCopyFamilyLink() {
    const tokenRecord = ensureFamilyToken();
    if (!tokenRecord) {
      return;
    }
    const url = `${window.location.origin}/track/${tokenRecord.token}`;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    pushToast("Privacy-safe Family ETA link copied");
  }

  function handleAcknowledge() {
    if (!displayAlert) {
      return;
    }
    const res = acknowledgePreAlert(displayAlert.alertId);
    if (res.ok) {
      appendSessionLog(
        "ALERT ACK",
        `Acknowledged pre-alert ${displayAlert.transferId} at ${activeHospital.staticData.short_name}`,
        "emerald",
      );
      pushToast(
        `Pre-alert acknowledged at ${activeHospital.staticData.short_name}`,
      );
    }
  }

  function handleToggleChecklist(itemKey: BayChecklistKey) {
    if (!displayAlert) {
      return;
    }
    const targetItem = displayAlert.checklist.find((i) => i.key === itemKey);
    const res = toggleBayChecklistItem(displayAlert.alertId, itemKey);
    if (res.ok && targetItem) {
      const nextState = !targetItem.completed ? "ready" : "pending";
      appendSessionLog(
        "CHECKLIST",
        `${targetItem.label} marked ${nextState}`,
        nextState === "ready" ? "emerald" : "neutral",
      );
    }
  }

  function handleConfirmBed() {
    if (!activeLock) {
      return;
    }
    const res = confirmBed(activeLock.bed_id);
    if (res.ok) {
      appendSessionLog(
        "LOCK CONFIRMED",
        `${activeLock.bed_id} confirmed at ${activeHospital.staticData.short_name}`,
        "emerald",
      );
      pushToast(`Bed confirmed at ${activeHospital.staticData.short_name}`);
    } else if (res.error) {
      pushToast(res.error, "crimson");
    }
  }

  function handleHoldBed() {
    const res = holdBed(
      activeHospital.staticData.id,
      "ICU_GENERAL",
      "Soft-lock re-acquired from ER Portal",
    );
    if (res.ok && res.data) {
      appendSessionLog(
        "SOFT LOCK",
        `Held ${res.data.bed_id} for 15 minutes at ${activeHospital.staticData.short_name}`,
        "vermilion",
      );
      pushToast(
        `15-minute bed soft-lock active at ${activeHospital.staticData.short_name}`,
      );
    } else if (res.error) {
      pushToast(res.error, "crimson");
    }
  }

  function handleReleaseBed() {
    if (!activeLock) {
      return;
    }
    const res = releaseBed(activeLock.bed_id, "Released from ER Portal");
    if (res.ok) {
      appendSessionLog(
        "LOCK RELEASED",
        `${activeLock.bed_id} released back to pool`,
        "crimson",
      );
      pushToast(
        `Bed lock released at ${activeHospital.staticData.short_name}`,
        "crimson",
      );
    } else if (res.error) {
      pushToast(res.error, "crimson");
    }
  }

  function handleConfirmRedirect(targetHospitalId: string, reason: string) {
    const targetHospital = hospitals.find(
      (h) => h.staticData.id === targetHospitalId,
    );
    if (!targetHospital) {
      return;
    }
    if (
      activeLock &&
      (activeLock.state === "SOFT_LOCKED" || activeLock.state === "CONFIRMED")
    ) {
      const res = redirectBed(activeLock.bed_id, targetHospitalId, reason);
      if (!res.ok) {
        pushToast(res.error ?? "Unable to redirect bed lock", "crimson");
        return;
      }
      appendSessionLog(
        "REDIRECT",
        `${activeIncident.ambulanceUnitId} redirected from ${activeHospital.staticData.short_name} to ${targetHospital.staticData.short_name} (${reason})`,
        "crimson",
      );
      setRedirectOpen(false);
      setManualHospitalId(null);
      pushToast(
        `Lock transferred to ${targetHospital.staticData.short_name}`,
        "vermilion",
      );
      return;
    }
    const held = holdBed(
      targetHospitalId,
      "ICU_GENERAL",
      `Redirect: ${reason}`,
    );
    if (held.ok) {
      sendPreAlert({
        hospitalId: targetHospitalId,
        lockId: held.data?.bed_id ?? null,
        scrubbedSummary:
          displayAlert?.scrubbedSummary ?? activeIncident.chiefComplaint,
      });
      appendSessionLog(
        "REDIRECT",
        `Pre-alert routed to ${targetHospital.staticData.short_name} (${reason})`,
        "vermilion",
      );
      setRedirectOpen(false);
      setManualHospitalId(null);
      pushToast(
        `Alert redirected to ${targetHospital.staticData.short_name}`,
        "vermilion",
      );
    } else if (held.error) {
      pushToast(held.error, "crimson");
    }
  }

  function handleAdjustCapacity(
    key: CapacityAdjusterItem["key"],
    delta: number,
  ) {
    const current = capacityItems;
    const next = current.map((item) =>
      item.key === key
        ? { ...item, count: Math.max(0, item.count + delta) }
        : item,
    );
    setCapacityOverrides((prev) => ({
      ...prev,
      [activeHospital.staticData.id]: next,
    }));
  }

  function handlePublishCapacity() {
    const summary = capacityItems
      .map((item) => `${item.label}: ${item.count}`)
      .join(" · ");
    appendSessionLog(
      "CAPACITY SIM",
      `${activeHospital.staticData.short_name} updated (${summary})`,
      "ochre",
    );
    pushToast(
      `Simulated capacity update logged for ${activeHospital.staticData.short_name}`,
    );
  }

  function handleCycleBayStatus(bayId: string) {
    const nextBays = baySlots.map((bay) =>
      bay.id === bayId ? { ...bay, status: BAY_STATUS_CYCLE[bay.status] } : bay,
    );
    const updatedBay = nextBays.find((b) => b.id === bayId);
    setBayOverrides((prev) => ({
      ...prev,
      [activeHospital.staticData.id]: nextBays,
    }));
    if (updatedBay) {
      if (bayId === "bay-primary" && displayAlert) {
        const mapped = updatedBay.status === "Ready" ? "READY" : "PREPARING";
        setBayStatus(displayAlert.alertId, mapped);
      }
      appendSessionLog(
        "BAY STATUS",
        `${updatedBay.name} marked ${updatedBay.status}`,
        updatedBay.status === "Ready" ? "emerald" : "vermilion",
      );
      pushToast(`${updatedBay.name} status: ${updatedBay.status}`);
    }
  }

  function handleAssignUnit(bayId: string) {
    const nextBays = baySlots.map((bay) =>
      bay.id === bayId
        ? {
            ...bay,
            unitLabel: `${activeIncident.ambulanceUnitId} (Assigned)`,
            status: "Preparing" as const,
          }
        : bay,
    );
    const updatedBay = nextBays.find((b) => b.id === bayId);
    setBayOverrides((prev) => ({
      ...prev,
      [activeHospital.staticData.id]: nextBays,
    }));
    if (updatedBay) {
      appendSessionLog(
        "BAY ASSIGN",
        `${activeIncident.ambulanceUnitId} assigned to ${updatedBay.name}`,
        "emerald",
      );
      pushToast(
        `${activeIncident.ambulanceUnitId} assigned to ${updatedBay.name}`,
      );
    }
  }

  function handleSendHere() {
    const res = sendPreAlert({
      hospitalId: activeHospital.staticData.id,
      scrubbedSummary: activeIncident.chiefComplaint,
    });
    if (res.ok) {
      appendSessionLog(
        "PRE-ALERT",
        `Dispatched simulated pre-alert to ${activeHospital.staticData.short_name}`,
        "vermilion",
      );
      pushToast(`Pre-alert queued at ${activeHospital.staticData.short_name}`);
    } else if (res.error) {
      pushToast(res.error, "crimson");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 pt-1">
      {/* Live Action Toast */}
      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className="liquid-pill fixed left-1/2 top-20 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-[12px] text-on-surface"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              toast.tone === "crimson"
                ? "bg-arterial-crimson"
                : toast.tone === "vermilion"
                  ? "bg-signal-vermilion"
                  : "bg-surgical-emerald"
            }`}
            aria-hidden="true"
          />
          <span>{toast.message}</span>
        </div>
      ) : null}

      {/* 1. ER Portal Sub-Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {/* Hospital Switcher Popover */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setHospitalMenuOpen((prev) => !prev)}
              aria-expanded={hospitalMenuOpen}
              aria-haspopup="listbox"
              className="liquid-pill flex min-h-11 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.08]"
            >
              <HospitalIcon
                className="h-3.5 w-3.5 shrink-0 text-surgical-emerald"
                aria-hidden="true"
              />
              <span className="max-w-[14rem] truncate">
                {activeHospital.staticData.short_name}
              </span>
              <ChevronDown
                className="h-3.5 w-3.5 shrink-0 text-muted-mineral"
                aria-hidden="true"
              />
            </button>

            {hospitalMenuOpen ? (
              <div
                role="listbox"
                aria-label="Inspect ER desk by hospital"
                className="liquid-glass thin-scroll absolute left-0 top-[calc(100%+8px)] z-40 flex max-h-72 w-72 flex-col gap-1 overflow-y-auto rounded-[20px] p-2"
              >
                <span className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
                  Verified Mumbai City Pack ({hospitals.length})
                </span>
                {hospitals.map((h) => {
                  const isCurrent =
                    h.staticData.id === activeHospital.staticData.id;
                  const hasAlert = preAlerts.some(
                    (a) => a.hospitalId === h.staticData.id,
                  );
                  return (
                    <button
                      key={h.staticData.id}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      onClick={() => {
                        setManualHospitalId(h.staticData.id);
                        setHospitalMenuOpen(false);
                      }}
                      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left text-[12px] transition-colors ${
                        isCurrent
                          ? "border border-surgical-emerald/35 bg-surgical-emerald/14 font-medium text-on-surface"
                          : "text-muted-mineral hover:bg-white/[0.07] hover:text-on-surface"
                      }`}
                    >
                      <span className="truncate">
                        {h.staticData.short_name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] uppercase text-surgical-emerald">
                        {hasAlert ? "Active" : h.staticData.ownership}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Quick Pills for top facilities */}
          <div className="hidden items-center gap-1 xl:flex">
            {quickHospitals.map((h) => {
              const active = h.staticData.id === activeHospital.staticData.id;
              return (
                <button
                  key={h.staticData.id}
                  type="button"
                  onClick={() => setManualHospitalId(h.staticData.id)}
                  className={`flex min-h-11 items-center rounded-full border px-3 text-[11px] transition-colors whitespace-nowrap ${
                    active
                      ? "border-surgical-emerald/40 bg-surgical-emerald/12 font-medium text-on-surface"
                      : "border-white/10 bg-white/[0.04] text-muted-mineral hover:text-on-surface"
                  }`}
                >
                  {h.staticData.short_name.replace(" Hospital", "")}
                </button>
              );
            })}
          </div>
        </div>

        {/* Portal Tabs + Family Tracker Preview */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="ER Portal views"
            className="liquid-pill flex min-h-11 items-center gap-0.5 rounded-full p-1"
          >
            {ER_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-9 items-center rounded-full px-3 text-[12px] whitespace-nowrap transition-colors sm:px-3.5 ${
                    selected
                      ? "liquid-tab-active font-medium text-on-surface"
                      : "text-muted-mineral hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleOpenFamilyPreview}
            className="liquid-pill flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.08] whitespace-nowrap"
          >
            <ExternalLink
              className="h-3.5 w-3.5 text-surgical-emerald"
              aria-hidden="true"
            />
            <span>Family Live Tracker Preview</span>
          </button>
        </div>
      </div>

      {/* 2. Hero Countdown & Approach Radar */}
      <section
        aria-label="Inbound ambulance countdown and approach status"
        className="flex flex-col items-start justify-between gap-4 px-0.5 sm:px-2 md:flex-row"
      >
        <div className="flex min-w-0 flex-col gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
            ER Receiving Desk · {activeHospital.staticData.name} ·{" "}
            {activeHospital.staticData.ward_or_zone}
          </p>

          <h1 className="font-display text-[clamp(2.8rem,7.2vw,6.2rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-on-surface tabular-nums">
            {displayAlert
              ? `ARRIVING · ${formatMinutesSeconds(liveEtaSeconds)}`
              : "STANDBY · DESK OPEN"}
          </h1>

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-signal-vermilion/35 bg-signal-vermilion/12 px-2.5 py-1 font-mono text-[10px] uppercase text-signal-vermilion">
              <span
                className="h-1.5 w-1.5 rounded-full bg-signal-vermilion"
                aria-hidden="true"
              />
              <span>
                {(displayAlert?.acuity ?? activeIncident.acuity).replaceAll(
                  "_",
                  "-",
                )}
              </span>
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tabular-nums ${BADGE_TONE_CLASSES[lockBadge.tone]}`}
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>{lockBadge.label}</span>
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-tactical-ochre/35 bg-tactical-ochre/12 px-2.5 py-1 font-mono text-[10px] uppercase text-tactical-ochre">
              Simulation
            </span>

            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] uppercase text-muted-mineral">
              <ShieldCheck
                className="h-3 w-3 text-surgical-emerald"
                aria-hidden="true"
              />
              <span>City Pack Verified</span>
            </span>
          </div>
        </div>

        <ErApproachRadar
          unitId={activeIncident.ambulanceUnitId}
          originLabel={activeIncident.originLabel}
          destinationShortName={activeHospital.staticData.short_name}
          etaSeconds={liveEtaSeconds}
          progressPercent={corridorProgress.progressPercent}
          floodsActive={environment.floodsActive}
          floodZoneCount={floodZoneCount}
        />
      </section>

      {/* 3. Tab Content Views */}
      {activeTab === "incoming" ? (
        displayAlert ? (
          <ErIncomingPanels
            alert={displayAlert}
            hospital={activeHospital}
            lock={activeLock}
            backupHospital={backupCandidates[0]}
            originLabel={activeIncident.originLabel}
            pulseOffset={elapsedTick}
            onAcknowledge={handleAcknowledge}
            onToggleChecklist={handleToggleChecklist}
            onConfirmBed={handleConfirmBed}
            onHoldBed={handleHoldBed}
            onReleaseBed={handleReleaseBed}
            onOpenRedirect={() => setRedirectOpen(true)}
            onSimulateContention={handleSimulateContention}
            onOpenFamilyPreview={handleOpenFamilyPreview}
          />
        ) : (
          <section className="liquid-glass flex flex-col items-start justify-between gap-4 rounded-3xl p-5 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <h2 className="text-[16px] font-medium text-on-surface">
                No inbound pre-alert assigned to{" "}
                {activeHospital.staticData.short_name}
              </h2>
              <p className="text-[13px] text-muted-mineral">
                You are inspecting a standby desk. Switch back to the active
                receiving hospital or queue a simulated pre-alert here.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {fallbackAlert ? (
                <button
                  type="button"
                  onClick={() => setManualHospitalId(fallbackAlert.hospitalId)}
                  className="liquid-cta flex min-h-11 items-center rounded-full px-4 text-[12px] font-semibold"
                >
                  View Active Desk
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleSendHere}
                className="flex min-h-11 items-center rounded-full border border-white/15 bg-white/[0.06] px-4 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12]"
              >
                Send Simulated Pre-Alert
              </button>
              <Link
                to="/hospitals"
                className="flex min-h-11 items-center rounded-full border border-white/10 bg-white/[0.04] px-4 text-[12px] text-muted-mineral transition-colors hover:text-on-surface"
              >
                Hospitals Directory
              </Link>
            </div>
          </section>
        )
      ) : null}

      {activeTab === "bay" ? (
        <ErBayStatusTab
          hospitalName={activeHospital.staticData.short_name}
          bays={baySlots}
          capacity={capacityItems}
          onCycleBayStatus={handleCycleBayStatus}
          onAssignUnit={handleAssignUnit}
          onAdjustCapacity={handleAdjustCapacity}
          onPublishCapacity={handlePublishCapacity}
        />
      ) : null}

      {activeTab === "log" ? (
        <ErBedLogTab
          hospital={activeHospital}
          lock={activeLock}
          entries={activityEntries}
          lockBadgeLabel={lockBadge.label}
          onOpenFamilyPreview={handleOpenFamilyPreview}
        />
      ) : null}

      {/* Modals */}
      <ErRedirectModal
        open={redirectOpen}
        unitId={activeIncident.ambulanceUnitId}
        currentHospitalName={activeHospital.staticData.short_name}
        candidates={backupCandidates}
        onClose={() => setRedirectOpen(false)}
        onConfirm={handleConfirmRedirect}
      />

      <ErFamilyPreviewModal
        open={familyOpen}
        token={familyToken ?? ""}
        view={familyView}
        onClose={() => setFamilyOpen(false)}
        onCopyLink={handleCopyFamilyLink}
      />
    </div>
  );
}
