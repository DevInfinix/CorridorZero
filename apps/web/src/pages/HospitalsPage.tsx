import { LockKeyhole, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { HospitalSpecialty } from "../../../../packages/contracts/src/index";
import { ShellHeader } from "../components/PlaceholderNotice";
import { StatusBadge } from "../components/StatusBadge";
import { formatMinutes, formatSpecialtyLabel } from "../lib/format";
import { useOperationalStore } from "../lib/operational-store";
import { cn } from "../lib/utils";

const QUICK_FILTERS: ReadonlyArray<HospitalSpecialty> = [
  "icu",
  "trauma",
  "cardiac",
  "stroke",
  "burns",
  "pediatric",
];

export function HospitalsPage() {
  const navigate = useNavigate();
  const hospitals = useOperationalStore((s) => s.hospitals);
  const selectedHospitalId = useOperationalStore((s) => s.selectedHospitalId);
  const capabilityFilter = useOperationalStore((s) => s.capabilityFilter);
  const searchQuery = useOperationalStore((s) => s.searchQuery);
  const bedLocks = useOperationalStore((s) => s.bedLocks);
  const setCapabilityFilter = useOperationalStore((s) => s.setCapabilityFilter);
  const setSearchQuery = useOperationalStore((s) => s.setSearchQuery);
  const selectHospital = useOperationalStore((s) => s.selectHospital);
  const holdBed = useOperationalStore((s) => s.holdBed);

  const [notice, setNotice] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return hospitals.filter((record) => {
      if (
        capabilityFilter &&
        !record.staticData.specialties.includes(capabilityFilter)
      ) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        record.staticData.name.toLowerCase().includes(query) ||
        record.staticData.short_name.toLowerCase().includes(query) ||
        record.staticData.ward_or_zone.toLowerCase().includes(query)
      );
    });
  }, [hospitals, capabilityFilter, searchQuery]);

  const handleHold = (hospitalId: string, name: string) => {
    const result = holdBed(hospitalId);
    setNotice(
      result.ok
        ? `Placed 15-minute soft-lock at ${name}.`
        : (result.error ?? "Unable to place soft-lock."),
    );
  };

  return (
    <div className="space-y-6">
      <ShellHeader
        milestoneLabel="Shell ready for Issue #14"
        title="Hospitals"
        description="Full TTDC breakdown drawer and filter matrix land in Issue #14. Facility metadata comes from the verified Mumbai City Pack; bed availability and TTDC values are labeled simulation state."
      />

      <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--muted-mineral)]"
            aria-hidden="true"
          />
          <label htmlFor="hospital-search" className="sr-only">
            Filter hospitals by name or zone
          </label>
          <input
            id="hospital-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter by hospital name or ward"
            className="min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] pr-3 pl-9 text-sm text-[var(--on-surface)] placeholder:text-[var(--muted-mineral)]"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCapabilityFilter(null)}
            aria-pressed={capabilityFilter === null}
            className={cn(
              "cz-press min-h-[44px] rounded-[var(--radius-sm)] border px-3 text-xs font-medium",
              capabilityFilter === null
                ? "border-[var(--surgical-emerald)] bg-[var(--surface-elevated)] text-[var(--on-surface)]"
                : "border-[var(--outline)] bg-[var(--surface)] text-[var(--muted-mineral)]",
            )}
          >
            All specialties
          </button>
          {QUICK_FILTERS.map((spec) => {
            const active = capabilityFilter === spec;
            return (
              <button
                key={spec}
                type="button"
                onClick={() => setCapabilityFilter(active ? null : spec)}
                aria-pressed={active}
                className={cn(
                  "cz-press min-h-[44px] rounded-[var(--radius-sm)] border px-3 text-xs font-medium",
                  active
                    ? "border-[var(--surgical-emerald)] bg-[var(--surface-elevated)] text-[var(--on-surface)]"
                    : "border-[var(--outline)] bg-[var(--surface)] text-[var(--muted-mineral)] hover:text-[var(--on-surface)]",
                )}
              >
                {formatSpecialtyLabel(spec)}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="cz-surface-tint-emerald rounded-[var(--radius-sm)] border px-4 py-2.5 text-sm text-[var(--on-surface)]"
        >
          {notice}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--outline)] bg-[var(--surface-container)] p-8 text-center">
          <p className="text-sm text-[var(--muted-mineral)]">
            No Mumbai facilities match the current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setCapabilityFilter(null);
              setSearchQuery("");
            }}
            className="cz-press mt-4 inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--on-surface)]"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filtered.slice(0, 12).map((record) => {
            const isSelected = record.staticData.id === selectedHospitalId;
            const hasLock = bedLocks.some(
              (l) =>
                l.hospital_id === record.staticData.id &&
                (l.state === "SOFT_LOCKED" || l.state === "CONFIRMED"),
            );
            return (
              <article
                key={record.staticData.id}
                className={cn(
                  "flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border bg-[var(--surface-container)] p-4",
                  isSelected
                    ? "border-[var(--surgical-emerald)]"
                    : "border-[var(--outline)]",
                )}
              >
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-xs text-[var(--muted-mineral)] tabular-nums">
                        Rank #{record.readiness.rank}
                      </span>
                      <h2 className="mt-0.5 text-base font-semibold text-[var(--on-surface)]">
                        {record.staticData.short_name}
                      </h2>
                      <p className="text-xs text-[var(--muted-mineral)]">
                        {record.staticData.ward_or_zone}
                      </p>
                    </div>
                    <StatusBadge tone="neutral">
                      Verified public metadata
                    </StatusBadge>
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] p-2">
                      <dt className="text-[var(--muted-mineral)]">TTDC</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--on-surface)] tabular-nums">
                        {formatMinutes(
                          record.readiness.ttdc.ttdc_total_seconds,
                        )}
                      </dd>
                    </div>
                    <div className="rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] p-2">
                      <dt className="text-[var(--muted-mineral)]">Flood</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--on-surface)] tabular-nums">
                        {formatMinutes(
                          record.readiness.ttdc.t_flood_penalty_seconds,
                        )}
                      </dd>
                    </div>
                    <div className="rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] p-2">
                      <dt className="text-[var(--muted-mineral)]">Sim ICU</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--on-surface)] tabular-nums">
                        {record.readiness.available_icu_beds ?? 0}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      selectHospital(record.staticData.id);
                      void navigate("/route");
                    }}
                    className="cz-press inline-flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--outline)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--on-surface)] hover:bg-[var(--surface-elevated)]"
                  >
                    {isSelected ? "Active destination" : "Select route"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleHold(
                        record.staticData.id,
                        record.staticData.short_name,
                      )
                    }
                    className="cz-press inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surgical-emerald)] px-3 text-xs font-semibold text-[var(--surface)]"
                  >
                    <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{hasLock ? "Add lock" : "Hold bed"}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
