import { useState } from "react";
import { STITCH_CASES } from "../../lib/stitch-data";
import type { CaseKey, StitchRouteHospital } from "../../lib/stitch-data";

export type LiveRouteToastTone = "emerald" | "vermilion" | "crimson" | "amber";

export interface CustomCasePayload {
  title: string;
  hr: string;
  spo2: string;
  origin: [number, number];
}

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

interface LiveRouteModalsProps {
  activeUnitId: string;
  activeHospital: Pick<StitchRouteHospital, "shortName" | "etaMin" | "bay">;
  heroHr: string;
  heroSpo2: string;
  newCaseOpen: boolean;
  setNewCaseOpen: (open: boolean) => void;
  voiceOpen: boolean;
  setVoiceOpen: (open: boolean) => void;
  familyOpen: boolean;
  setFamilyOpen: (open: boolean) => void;
  smsOpen: boolean;
  setSmsOpen: (open: boolean) => void;
  applyPresetCase: (key: CaseKey) => void;
  setCustomCase: (value: CustomCasePayload) => void;
  showToast: (
    text: string,
    tone?: LiveRouteToastTone,
    withErLink?: boolean,
  ) => void;
}

export function LiveRouteModals({
  activeUnitId,
  activeHospital,
  heroHr,
  heroSpo2,
  newCaseOpen,
  setNewCaseOpen,
  voiceOpen,
  setVoiceOpen,
  familyOpen,
  setFamilyOpen,
  smsOpen,
  setSmsOpen,
  applyPresetCase,
  setCustomCase,
  showToast,
}: LiveRouteModalsProps) {
  const [newCaseTab, setNewCaseTab] = useState<"presets" | "custom">("presets");
  const [selectedVoiceKey, setSelectedVoiceKey] = useState<CaseKey>("cardiac");
  const [customDesc, setCustomDesc] = useState("Acute Chest Tightness");
  const [customZone, setCustomZone] = useState("kurla");
  const [customHr, setCustomHr] = useState("114");
  const [customSpo2, setCustomSpo2] = useState("90");

  return (
    <>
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
              {`CZ|${activeUnitId}|DEST:${activeHospital.shortName}|ETA:${activeHospital.etaMin}m|HR:${heroHr}|SPO2:${heroSpo2}|BAY:${activeHospital.bay}`}
            </pre>
            <button
              type="button"
              onClick={() => {
                setSmsOpen(false);
                showToast("SMS fallback queued for tunnel reconnect", "amber");
              }}
              className="liquid-cta h-9 rounded-pill text-[12.5px] font-semibold"
            >
              Queue SMS Burst
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
