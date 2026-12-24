import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router";

interface ErApproachRadarProps {
  unitId: string;
  originLabel: string;
  destinationShortName: string;
  etaSeconds: number;
  progressPercent: number;
  floodsActive: boolean;
  floodZoneCount: number;
}

export function ErApproachRadar({
  unitId,
  originLabel,
  destinationShortName,
  etaSeconds,
  progressPercent,
  floodsActive,
  floodZoneCount,
}: ErApproachRadarProps) {
  const etaMinutes = Math.max(0, Math.round(etaSeconds / 60));
  const distKm = Math.max(0.4, Number((etaMinutes * 0.48).toFixed(1)));
  const statusText = floodsActive
    ? `${distKm} km · Avoiding ${floodZoneCount} flood zone${floodZoneCount === 1 ? "" : "s"}`
    : `${distKm} km · Clear corridor (sim)`;

  return (
    <Link
      to="/route"
      className="liquid-glass flex w-full flex-col gap-2.5 rounded-[20px] p-3 transition-colors hover:border-signal-vermilion/45 md:w-[clamp(18.5rem,25vw,22.5rem)] md:shrink-0"
      aria-label={`Open Live Route for ${unitId} approaching ${destinationShortName}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px] whitespace-nowrap">
        <span className="font-mono font-medium text-on-surface shrink-0">
          {unitId}
        </span>
        <span className="truncate font-mono text-[10px] text-muted-mineral tabular-nums">
          {statusText}
        </span>
      </div>

      <div className="relative h-22 overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#080C0B]/90">
        <svg
          className="h-full w-full"
          viewBox="0 0 240 100"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M0 25 H240 M0 50 H240 M0 75 H240 M60 0 V100 M120 0 V100 M180 0 V100"
            stroke="#15201D"
            strokeWidth="0.9"
          />
          {floodsActive ? (
            <g>
              <polygon
                points="78,36 112,30 122,52 94,64 72,52"
                fill="#DC4C4C"
                fillOpacity="0.22"
                stroke="#DC4C4C"
                strokeWidth="1"
              />
              <text
                x="68"
                y="75"
                fill="#B5C1BD"
                fontFamily="Manrope Variable, Manrope, sans-serif"
                fontSize="8"
              >
                Flood detour
              </text>
            </g>
          ) : null}
          <path
            d="M 196 18 C 208 42, 188 68, 128 80"
            stroke="#E86F3A"
            strokeWidth="6"
            strokeOpacity="0.18"
            strokeLinecap="round"
          />
          <path
            d="M 196 18 C 208 42, 188 68, 128 80"
            stroke="#E86F3A"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            className="cz-route-flow"
            d="M 196 18 C 208 42, 188 68, 128 80"
            stroke="#F1F3F2"
            strokeWidth="1"
            strokeOpacity="0.85"
            strokeLinecap="round"
          />
          <circle
            cx="196"
            cy="18"
            r="4"
            fill="#E86F3A"
            stroke="#F1F3F2"
            strokeWidth="1.2"
          />
          <circle
            className="cz-pulse-ring"
            cx="128"
            cy="80"
            r="11"
            fill="none"
            stroke="#2FD18C"
            strokeWidth="1.2"
          />
          <circle cx="128" cy="80" r="4" fill="#2FD18C" />
        </svg>
      </div>

      {/* Pickup-to-ER progress bar */}
      <div className="flex flex-col gap-1.5">
        <div
          className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Approach corridor progress"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-signal-vermilion to-surgical-emerald transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-muted-mineral">
          <span className="truncate">
            {originLabel.replace(" (simulated)", "")}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-on-surface">
            <span>Open Live Route</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>
      </div>
    </Link>
  );
}
