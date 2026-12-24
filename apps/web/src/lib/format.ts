export function formatMinutesSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatMinutes(totalSeconds: number): string {
  const mins = Math.max(0, Math.round(totalSeconds / 60));
  return `${mins} min`;
}

export function formatCountdownMs(remainingMs: number): string {
  return formatMinutesSeconds(Math.ceil(Math.max(0, remainingMs) / 1000));
}

export function formatCoordinates(lng: number, lat: number): string {
  return `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E`;
}

export function formatIsoTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "--:--";
  }
  return date.toISOString().slice(11, 16) + " UTC";
}

const SPECIALTY_LABELS: Readonly<Record<string, string>> = {
  icu: "ICU",
  cath_lab: "Cath Lab",
};

export function formatSpecialtyLabel(specialty: string): string {
  const mapped = SPECIALTY_LABELS[specialty];
  if (mapped) {
    return mapped;
  }
  return specialty
    .replaceAll("_", " ")
    .replaceAll(/\b\w/g, (ch) => ch.toUpperCase());
}
