import { ArrowUpRight, Droplets } from "lucide-react";
import { Link } from "react-router";
import type { FloodZone } from "../../../../../packages/contracts/src/index";
import { formatMinutes, formatMinutesSeconds } from "../../lib/format";
import type { HospitalRecord } from "../../lib/operational-types";

interface RankedHospitalsRailProps {
  hospitals: ReadonlyArray<HospitalRecord>;
  selectedHospitalId: string;
  floodZones: ReadonlyArray<FloodZone>;
  floodsActive: boolean;
  selectedFloodId: string | null;
  onChooseHospital: (hospitalId: string) => void;
  onInspectFloodZone: (zone: FloodZone) => void;
}

export function RankedHospitalsRail({
  hospitals,
  selectedHospitalId,
  floodZones,
  floodsActive,
  selectedFloodId,
  onChooseHospital,
  onInspectFloodZone,
}: RankedHospitalsRailProps) {
  return (
    <aside
      aria-label="Ranked hospitals and flood hazards"
      className="pointer-events-auto flex w-full flex-col gap-2.5 lg:w-[clamp(18rem,21vw,19.75rem)]"
    >
      {/* Ranked Hospitals Card */}
      <section className="liquid-glass flex max-h-[min(26rem,52dvh)] flex-col gap-2.5 rounded-3xl p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
              Verified Pack · {hospitals.length} Hospitals
            </span>
            <h2 className="text-[14px] font-medium text-on-surface">
              Ranked Options
            </h2>
          </div>
          <Link
            to="/hospitals"
            className="flex min-h-8 items-center gap-1 rounded-full bg-white/[0.06] px-2.5 text-[11px] font-medium text-muted-mineral transition-colors hover:bg-white/[0.12] hover:text-on-surface"
          >
            <span>All</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>

        <ul className="thin-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
          {hospitals.slice(0, 8).map((hospital) => {
            const id = hospital.staticData.id;
            const isSelected = id === selectedHospitalId;
            const freeBeds = hospital.readiness.available_icu_beds ?? 0;
            const penaltySec = hospital.readiness.ttdc.t_flood_penalty_seconds;

            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onChooseHospital(id)}
                  aria-pressed={isSelected}
                  className={`flex min-h-11 w-full flex-col gap-1 rounded-[12px] px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "emerald-lock-card"
                      : "matte-card hover:bg-surface-elevated"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12.5px] font-medium text-on-surface">
                      <span className="mr-1.5 font-mono text-[10px] text-muted-mineral tabular-nums">
                        #{hospital.readiness.rank}
                      </span>
                      {hospital.staticData.short_name}
                    </span>
                    <span
                      className={`shrink-0 font-mono text-[11px] tabular-nums ${
                        isSelected ? "text-surgical-emerald" : "text-on-surface"
                      }`}
                    >
                      {formatMinutes(hospital.readiness.ttdc.t_travel_seconds)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.05em] text-muted-mineral">
                    <span className="tabular-nums">
                      TTDC{" "}
                      {formatMinutesSeconds(
                        hospital.readiness.ttdc.ttdc_total_seconds,
                      )}{" "}
                      · {freeBeds} ICU Sim
                    </span>
                    {penaltySec > 0 ? (
                      <span className="text-arterial-crimson tabular-nums">
                        +{Math.round(penaltySec / 60)}m flood
                      </span>
                    ) : (
                      <span className="text-surgical-emerald">Clear</span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* BMC Monsoon Flood Zone Chips (8 real polygons) */}
      <section className="liquid-glass flex flex-col gap-2 rounded-3xl p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.09em] text-muted-mineral">
            <Droplets
              className={`h-3.5 w-3.5 ${
                floodsActive ? "text-arterial-crimson" : "text-recessed-slate"
              }`}
              aria-hidden="true"
            />
            <span>Flood Zones ({floodZones.length})</span>
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase ${
              floodsActive
                ? "bg-arterial-crimson/20 text-arterial-crimson"
                : "bg-white/[0.06] text-muted-mineral"
            }`}
          >
            {floodsActive ? "Active" : "Dimmed"}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {floodZones.map((zone) => {
            const active = zone.id === selectedFloodId;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => onInspectFloodZone(zone)}
                className={`min-h-8 rounded-full border px-2.5 text-[11px] transition-colors ${
                  active
                    ? "border-on-surface/50 bg-white/[0.16] text-on-surface"
                    : floodsActive
                      ? "border-arterial-crimson/35 bg-arterial-crimson/12 text-on-surface hover:bg-arterial-crimson/22"
                      : "border-white/10 bg-white/[0.04] text-muted-mineral hover:text-on-surface"
                }`}
              >
                {zone.name.split("(")[0]?.trim() ?? zone.name}
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
