import type { HospitalRecord } from "../../lib/operational-types";

interface HospitalHeroBackdropProps {
  hospital: HospitalRecord;
  floodsActive: boolean;
}

/**
 * Lightweight mineral-basalt architectural coordinate backdrop replacing
 * inline multi-megabyte photos while preserving the Stitch cinema depth.
 */
export function HospitalHeroBackdrop({
  hospital,
  floodsActive,
}: HospitalHeroBackdropProps) {
  const [lng, lat] = hospital.staticData.location.coordinates;
  const hasFlood =
    floodsActive && hospital.readiness.ttdc.t_flood_penalty_seconds > 0;
  const accentStroke = hasFlood ? "#e86f3a" : "#2fd18c";

  // Deterministic subtle focal offset from real coordinates inside Mumbai bbox
  const normX = Math.max(0, Math.min(1, (lng - 72.76) / (73.06 - 72.76)));
  const normY = Math.max(0, Math.min(1, 1 - (lat - 18.88) / (19.3 - 18.88)));
  const focusX = 940 + Math.round(normX * 260);
  const focusY = 175 + Math.round(normY * 165);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      <div
        className="absolute inset-0 transition-colors duration-500"
        style={{
          background: hasFlood
            ? "radial-gradient(ellipse 58% 50% at 72% 28%, rgba(232,111,58,0.12) 0%, rgba(16,22,20,0.22) 48%, rgba(9,12,11,0.92) 100%)"
            : "radial-gradient(ellipse 58% 50% at 72% 28%, rgba(47,209,140,0.1) 0%, rgba(16,22,20,0.2) 48%, rgba(9,12,11,0.92) 100%)",
        }}
      />
      <svg
        className="absolute inset-0 h-full w-full opacity-45"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <pattern
            id="cz-arch-grid"
            width="72"
            height="72"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M72 0H0V72"
              stroke="#252e2b"
              strokeWidth="0.7"
              strokeOpacity="0.65"
            />
          </pattern>
        </defs>

        <rect width="1440" height="900" fill="url(#cz-arch-grid)" />

        {/* Architectural horizon elevation lines */}
        <path
          d="M0 320H1440M0 540H1440M560 0V900M1080 0V900"
          stroke="#252e2b"
          strokeWidth="1"
          strokeDasharray="4 8"
          strokeOpacity="0.65"
        />

        {/* Subtle geometric hospital beacon reticle */}
        <g transform={`translate(${focusX} ${focusY})`}>
          <circle
            r="168"
            stroke={accentStroke}
            strokeOpacity="0.09"
            strokeWidth="1"
          />
          <circle
            r="104"
            stroke={accentStroke}
            strokeOpacity="0.18"
            strokeWidth="1"
            strokeDasharray="3 6"
          />
          <circle
            r="46"
            stroke={accentStroke}
            strokeOpacity="0.32"
            strokeWidth="1"
          />
          <path
            d="M-210 0H-58M58 0H210M0 -210V-58M0 58V210"
            stroke="#f1f3f2"
            strokeOpacity="0.14"
            strokeWidth="1"
          />
          <circle r="4" fill={accentStroke} fillOpacity="0.85" />
        </g>

        {/* Bottom subtle corner datum line */}
        <path
          d="M84 440C280 420 520 350 740 310C920 278 1120 250 1360 220"
          stroke={accentStroke}
          strokeOpacity="0.16"
          strokeWidth="1.2"
          strokeDasharray="6 10"
        />
      </svg>

      {/* Bottom edge scrim to keep smoked-glass cards legible */}
      <div className="absolute inset-x-0 bottom-0 h-[52vh] bg-gradient-to-t from-surface via-surface/70 to-transparent" />
    </div>
  );
}
