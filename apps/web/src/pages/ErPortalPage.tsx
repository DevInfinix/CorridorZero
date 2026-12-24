import { Link, useNavigate } from "react-router";
import { formatMinutesSeconds } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function ErPortalPage() {
  const navigate = useNavigate();
  const hospitals = useOperationalStore((s) => s.hospitals);
  const preAlerts = useOperationalStore((s) => s.preAlerts);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const acknowledgePreAlert = useOperationalStore((s) => s.acknowledgePreAlert);
  const toggleBayChecklistItem = useOperationalStore(
    (s) => s.toggleBayChecklistItem,
  );
  const confirmBed = useOperationalStore((s) => s.confirmBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);

  const alert = preAlerts[0];
  const hospital = alert
    ? hospitals.find((h) => h.staticData.id === alert.hospitalId)
    : hospitals[0];
  const lock = alert?.lockId
    ? bedLocks.find((l) => l.bed_id === alert.lockId)
    : bedLocks.find(
        (l) =>
          l.hospital_id === hospital?.staticData.id &&
          (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
      );

  function handleShareEta() {
    if (!alert) {
      return;
    }
    const res = createTrackToken(alert.alertId);
    if (res.ok && res.data) {
      void navigate(`/track/${res.data.token}`);
    }
  }

  if (!alert || !hospital) {
    return (
      <div className="liquid-glass my-auto self-center rounded-3xl p-6 text-center">
        <p className="text-[14px] font-medium text-on-surface">
          No inbound pre-alerts queued
        </p>
        <Link
          to="/route"
          className="liquid-cta mt-4 inline-flex min-h-11 items-center rounded-full px-5 text-[13px] font-semibold"
        >
          Open Live Route
        </Link>
      </div>
    );
  }

  const completedCount = alert.checklist.filter(
    (item) => item.completed,
  ).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-4 pt-2 sm:pt-4">
      {/* Upper-Half Countdown Hero + Approach Mini-Radar Slot (clean-er-portal.html geometry) */}
      <section className="flex flex-wrap items-start justify-between gap-4 px-1 sm:px-3">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
            ER Receiving Desk · {hospital.staticData.short_name} (#15 slot)
          </p>
          <h1 className="font-display text-[clamp(2.8rem,7.6vw,6rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.02em] text-on-surface tabular-nums">
            ARRIVING · {formatMinutesSeconds(alert.etaSeconds)}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-mineral">
            <span className="inline-flex items-center gap-2 text-on-surface">
              <span
                className="h-2 w-2 rounded-full bg-signal-vermilion"
                aria-hidden="true"
              />
              <span>{alert.acuity.replaceAll("_", "-")}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Bay Status: {alert.bayStatus}</span>
            <span className="smoked-pill rounded-full px-3 py-1 font-mono text-[10px] uppercase text-surgical-emerald">
              {lock ? lock.state : "No Active Lock"}
            </span>
          </div>
        </div>

        <Link
          to="/route"
          className="liquid-glass hidden w-full max-w-[300px] flex-col gap-2 rounded-[20px] p-3 transition-colors hover:border-signal-vermilion/40 md:flex"
        >
          <div className="flex items-center justify-between font-mono text-[10px] uppercase text-muted-mineral">
            <span className="text-on-surface">{alert.transferId}</span>
            <span>Open Live Route ↗</span>
          </div>
          <div className="dot-grid-well flex h-20 items-center justify-center rounded-[10px] border border-white/[0.07] font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
            Approach radar slot (#15)
          </div>
        </Link>
      </section>

      {/* Lower-Third Floating Liquid Glass Console Trio */}
      <section
        aria-label="ER pre-alert console"
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
      >
        {/* Card 1: Patient Brief */}
        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-medium text-on-surface">
              Patient Brief
            </h2>
            <span className="rounded-full border border-white/[0.09] bg-white/[0.06] px-2.5 py-0.5 font-mono text-[10px] uppercase text-muted-mineral">
              Clinical Only
            </span>
          </div>
          <p className="text-[13px] leading-relaxed text-on-surface">
            {alert.scrubbedSummary}
          </p>
          <button
            type="button"
            onClick={() => acknowledgePreAlert(alert.alertId)}
            disabled={alert.acknowledged}
            className="flex min-h-11 w-full items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-4 text-[12px] font-medium text-on-surface transition-colors hover:bg-white/[0.12] disabled:cursor-default disabled:border-surgical-emerald/35 disabled:bg-surgical-emerald/12 disabled:text-surgical-emerald"
          >
            {alert.acknowledged
              ? "Pre-Alert Acknowledged"
              : "Acknowledge Alert"}
          </button>
        </article>

        {/* Card 2: Vitals Telemetry Well Slot */}
        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-medium text-on-surface">
              Telemetry &amp; ETA
            </h2>
            <span className="font-mono text-[10px] uppercase text-tactical-ochre">
              Simulated
            </span>
          </div>
          <div className="dot-grid-well flex h-24 items-center justify-center rounded-[10px] border border-white/[0.07] font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
            Waveform panel slot (#15)
          </div>
          <button
            type="button"
            onClick={handleShareEta}
            className="matte-card flex min-h-11 w-full items-center justify-between rounded-[10px] px-3 text-[12px] text-on-surface transition-colors hover:bg-surface-elevated"
          >
            <span>Open Family ETA Link</span>
            <span className="text-muted-mineral">↗</span>
          </button>
        </article>

        {/* Card 3: Bay Preparation & Bed Lock Actions */}
        <article className="liquid-glass flex flex-col justify-between gap-3 rounded-3xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-medium text-on-surface">
              Bay Prep &amp; Lock
            </h2>
            <span className="font-mono text-[10px] uppercase text-surgical-emerald tabular-nums">
              {completedCount} / {alert.checklist.length} Ready
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {alert.checklist.slice(0, 3).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleBayChecklistItem(alert.alertId, item.key)}
                aria-pressed={item.completed}
                className={`flex min-h-11 w-full items-center justify-between rounded-[10px] border px-3 text-left text-[12px] transition-colors ${
                  item.completed
                    ? "border-surgical-emerald/40 bg-surgical-emerald/12 text-on-surface"
                    : "border-white/[0.07] bg-surface-container text-muted-mineral hover:text-on-surface"
                }`}
              >
                <span className="truncate">{item.label}</span>
                <span
                  className={
                    item.completed
                      ? "text-surgical-emerald"
                      : "text-recessed-slate"
                  }
                >
                  {item.completed ? "✓" : "○"}
                </span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!lock || lock.state !== "SOFT_LOCKED"}
              onClick={() => lock && confirmBed(lock.bed_id)}
              className="liquid-cta flex min-h-11 items-center justify-center rounded-full px-3 text-[12px] font-semibold disabled:opacity-40"
            >
              Confirm Bed
            </button>
            <button
              type="button"
              disabled={
                !lock ||
                (lock.state !== "SOFT_LOCKED" && lock.state !== "CONFIRMED")
              }
              onClick={() =>
                lock && releaseBed(lock.bed_id, "Released from ER Portal")
              }
              className="flex min-h-11 items-center justify-center rounded-full border border-arterial-crimson/40 bg-arterial-crimson/12 px-3 text-[12px] font-medium text-on-surface transition-colors hover:bg-arterial-crimson/20 disabled:opacity-40"
            >
              Release
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}
