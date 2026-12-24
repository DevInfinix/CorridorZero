import { z } from "zod";

export interface HospitalImageTarget {
  id: string;
  name: string;
  city?: string;
}

const CacheEntrySchema = z.object({
  url: z.string().nullable(),
  expiresAt: z.number(),
});
type CacheEntry = z.infer<typeof CacheEntrySchema>;

const WikipediaPageImagesSchema = z.object({
  query: z
    .object({
      pages: z
        .record(
          z.string(),
          z.object({
            index: z.number().optional(),
            thumbnail: z.object({ source: z.string().optional() }).optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

const CACHE_PREFIX = "cz.hospital-img.v1:";
const HIT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_FALLBACK_IMAGE = "/stitch/hospital-kem.jpg";

export const STITCH_HOSPITAL_IMAGES: Readonly<Record<string, string>> = {
  "kem-parel": "/stitch/hospital-kem.jpg",
  "ltmg-sion": "/stitch/hospital-sion.jpg",
  "lilavati-bandra": "/stitch/hospital-lilavati.jpg",
  "saifee-charni-road": "/stitch/hospital-saifee.jpg",
  "nanavati-max-vile-parle": "/stitch/hospital-nanavati.jpg",
  "rajawadi-ghatkopar": "/stitch/hospital-rajawadi.jpg",
};

export const STITCH_ER_SLOT_IMAGES: Readonly<Record<string, string>> = {
  amb108: "/stitch/er-amb108.jpg",
  amb204: "/stitch/er-amb204.jpg",
  amb089: "/stitch/er-amb089.jpg",
};

const inFlight = new Map<string, Promise<string>>();
const memoryCache = new Map<string, CacheEntry>();

function parseCacheEntry(raw: string): CacheEntry | null {
  const result = CacheEntrySchema.safeParse(JSON.parse(raw));
  if (!result.success || result.data.expiresAt < Date.now()) {
    return null;
  }
  return result.data;
}

function extractFirstThumbnailUrl(payload: unknown): string | null {
  const result = WikipediaPageImagesSchema.safeParse(payload);
  if (!result.success || !result.data.query?.pages) {
    return null;
  }
  const candidates: Array<{ index: number; source: string }> = [];
  for (const page of Object.values(result.data.query.pages)) {
    const source = page.thumbnail?.source;
    if (source) {
      candidates.push({ index: page.index ?? 99, source });
    }
  }
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0]?.source ?? null;
}

function readCache(hospitalId: string): CacheEntry | null {
  const inMemory = memoryCache.get(hospitalId);
  if (inMemory) {
    if (inMemory.expiresAt >= Date.now()) {
      return inMemory;
    }
    memoryCache.delete(hospitalId);
  }
  try {
    const raw = globalThis.localStorage?.getItem(
      `${CACHE_PREFIX}${hospitalId}`,
    );
    if (!raw) {
      return null;
    }
    const entry = parseCacheEntry(raw);
    if (!entry) {
      globalThis.localStorage?.removeItem(`${CACHE_PREFIX}${hospitalId}`);
      return null;
    }
    memoryCache.set(hospitalId, entry);
    return entry;
  } catch {
    return null;
  }
}

function writeCache(hospitalId: string, url: string | null): void {
  const entry: CacheEntry = {
    url,
    expiresAt: Date.now() + (url ? HIT_TTL_MS : MISS_TTL_MS),
  };
  memoryCache.set(hospitalId, entry);
  try {
    globalThis.localStorage?.setItem(
      `${CACHE_PREFIX}${hospitalId}`,
      JSON.stringify(entry),
    );
  } catch {
    // Ignore storage quota or private browsing restrictions.
  }
}

export function getHospitalImage(hospitalId: string): string {
  const local = STITCH_HOSPITAL_IMAGES[hospitalId];
  if (local) {
    return local;
  }
  const cached = readCache(hospitalId);
  if (cached?.url) {
    return cached.url;
  }
  return DEFAULT_FALLBACK_IMAGE;
}

export function getErSlotImage(slotId: string): string {
  return STITCH_ER_SLOT_IMAGES[slotId] ?? DEFAULT_FALLBACK_IMAGE;
}

export async function resolveHospitalImage(
  hospital: HospitalImageTarget,
): Promise<string> {
  const local = STITCH_HOSPITAL_IMAGES[hospital.id];
  if (local) {
    return local;
  }

  const cached = readCache(hospital.id);
  if (cached) {
    return cached.url ?? DEFAULT_FALLBACK_IMAGE;
  }

  const existing = inFlight.get(hospital.id);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    try {
      const query = hospital.city
        ? `${hospital.name} ${hospital.city}`
        : hospital.name;
      const params = new URLSearchParams({
        action: "query",
        generator: "search",
        gsrsearch: query,
        gsrlimit: "3",
        prop: "pageimages",
        piprop: "thumbnail",
        pithumbsize: "1280",
        format: "json",
        origin: "*",
      });
      const res = await fetch(
        `https://en.wikipedia.org/w/api.php?${params.toString()}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (!res.ok) {
        return DEFAULT_FALLBACK_IMAGE;
      }
      const data: unknown = await res.json();
      const url = extractFirstThumbnailUrl(data);
      writeCache(hospital.id, url);
      return url ?? DEFAULT_FALLBACK_IMAGE;
    } catch {
      return DEFAULT_FALLBACK_IMAGE;
    } finally {
      inFlight.delete(hospital.id);
    }
  })();

  inFlight.set(hospital.id, task);
  return task;
}

export function clearHospitalImageCache(): void {
  memoryCache.clear();
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    const keys: Array<string> = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors.
  }
}
