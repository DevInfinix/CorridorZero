import {
  CheckCircle2,
  Link2,
  LockKeyhole,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ShellHeader } from "../components/PlaceholderNotice";
import { StatusBadge } from "../components/StatusBadge";
import { formatMinutes } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";

export function ErPortalPage() {
  const preAlerts = useOperationalStore((s) => s.preAlerts);
  const hospitals = useOperationalStore((s) => s.hospitals);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const acknowledgePreAlert = useOperationalStore((s) => s.acknowledgePreAlert);
  const toggleBayChecklistItem = useOperationalStore(
    (s) => s.toggleBayChecklistItem,
  );
  const confirmBed = useOperationalStore((s) => s.confirmBed);
  const releaseBed = useOperationalStore((s) => s.releaseBed);
  const createTrackToken = useOperationalStore((s) => s.createTrackToken);

  const [lastToken, setLastToken] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hospitalName = (hospitalId: string) =>
    hospitals.find((h) => h.staticData.id === hospitalId)?.staticData
      .short_name ?? hospitalId;

  const handleGenerateTrackLink = (alertId: string) => {
    const result = createTrackToken(alertId);
    if (result.ok && result.data) {
      setLastToken(result.data.token);
      setNotice("Privacy-safe family ETA token created (zero patient PII).");
    } else {
      setNotice(result.error ?? "Unable to create tracker link.");
    }
  };

  return (
    <div className="space-y-6">
      <ShellHeader
        milestoneLabel="Shell ready for Issue #15"
        title="ER Portal"
        description="Full inbound feed, SSE live streaming, and bay handoff controls land in Issue #15. Changes here immediately update the shared shell badges, Live Route lock state, and family ETA tracker."
      />

      {notice && (
        <div
          role="status"
          className="cz-surface-tint-emerald flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border px-4 py-3 text-sm text-[var(--on-surface)]"
        >
          <span>{notice}</span>
          {lastToken && (
            <Link
              to={`/track/${lastToken}`}
              className="cz-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-3 text-xs font-semibold text-[var(--surface)]"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open tracker</span>
            </Link>
          )}
        </div>
      )}

      <div className="space-y-4">
        {preAlerts.map((alert) => {
          const lock = alert.lockId
            ? bedLocks.find((l) => l.bed_id === alert.lockId)
            : undefined;
          return (
            <article
              key={alert.alertId}
              className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--outline)] pb-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      tone={alert.acknowledged ? "emerald" : "vermilion"}
                      icon={<ShieldCheck className="h-3.5 w-3.5" />}
                    >
                      {alert.acknowledged ? "Acknowledged" : "Pending review"}
                    </StatusBadge>
                    <StatusBadge tone="neutral" mono>
                      {alert.acuity}
                    </StatusBadge>
                    <StatusBadge
                      tone={
                        alert.bayStatus === "READY"
                          ? "emerald"
                          : alert.bayStatus === "PREPARING"
                            ? "ochre"
                            : "neutral"
                      }
                    >
                      Bay {alert.bayStatus}
                    </StatusBadge>
                  </div>
                  <h2 className="mt-2.5 text-lg font-semibold text-[var(--on-surface)]">
                    {hospitalName(alert.hospitalId)}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--muted-mineral)]">
                    {alert.scrubbedSummary}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs text-[var(--muted-mineral)]">ETA</p>
                  <p className="font-mono text-2xl font-semibold text-[var(--on-surface)] tabular-nums">
                    {formatMinutes(alert.etaSeconds)}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {alert.checklist.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      toggleBayChecklistItem(alert.alertId, item.key)
                    }
                    aria-pressed={item.completed}
                    className="cz-press flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-left text-xs font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
                  >
                    <CheckCircle2
                      className={
                        item.completed
                          ? "h-4 w-4 shrink-0 text-[var(--surgical-emerald)]"
                          : "h-4 w-4 shrink-0 text-[var(--recessed-slate)]"
                      }
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--outline)] pt-4">
                {!alert.acknowledged && (
                  <button
                    type="button"
                    onClick={() => acknowledgePreAlert(alert.alertId)}
                    className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--signal-vermilion)] px-4 text-sm font-semibold text-[var(--surface)]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Acknowledge alert</span>
                  </button>
                )}

                {lock && lock.state === "SOFT_LOCKED" && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = confirmBed(lock.bed_id);
                      setNotice(
                        res.ok
                          ? `Bed ${lock.bed_id} confirmed.`
                          : (res.error ?? "Confirm failed."),
                      );
                    }}
                    className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-4 text-sm font-semibold text-[var(--surface)]"
                  >
                    <LockKeyhole className="h-4 w-4" aria-hidden="true" />
                    <span>Confirm ICU bed</span>
                  </button>
                )}

                {lock &&
                  (lock.state === "SOFT_LOCKED" ||
                    lock.state === "CONFIRMED") && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = releaseBed(
                          lock.bed_id,
                          "Released from ER Portal shell",
                          "ER_DOCTOR",
                        );
                        setNotice(
                          res.ok
                            ? `Bed ${lock.bed_id} released.`
                            : (res.error ?? "Release failed."),
                        );
                      }}
                      className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--on-surface)] hover:border-[var(--arterial-crimson)]"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Release lock</span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => handleGenerateTrackLink(alert.alertId)}
                  className="cz-press inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
                >
                  <Link2 className="h-4 w-4" aria-hidden="true" />
                  <span>Create family ETA link</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
