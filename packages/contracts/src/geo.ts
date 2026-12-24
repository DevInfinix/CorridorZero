import { z } from "zod";

export const DataProvenanceSchema = z.enum([
  "VERIFIED_PUBLIC",
  "PARTNER_LIVE",
  "SIMULATION",
]);
export type DataProvenance = z.infer<typeof DataProvenanceSchema>;

export const OperationalStateSchema = z.enum([
  "unknown_requires_live_feed",
  "static_baseline_requires_live_feed",
  "live_feed",
  "simulation",
]);
export type OperationalState = z.infer<typeof OperationalStateSchema>;

export const LngLatSchema = z
  .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
  .describe("WGS84 position in GeoJSON RFC 7946 [lng, lat] order");
export type LngLat = z.infer<typeof LngLatSchema>;

export const BoundingBoxSchema = z
  .tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ])
  .refine(
    ([minLng, minLat, maxLng, maxLat]) => minLng < maxLng && minLat < maxLat,
    {
      message: "bbox must satisfy minLng < maxLng and minLat < maxLat",
    },
  );
export type BoundingBox = z.infer<typeof BoundingBoxSchema>;

export function signedRingArea(ring: ReadonlyArray<LngLat>): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i];
    const b = ring[i + 1];
    if (a !== undefined && b !== undefined) {
      sum += a[0] * b[1] - b[0] * a[1];
    }
  }
  return 0.5 * sum;
}

export function isClosedRing(ring: ReadonlyArray<LngLat>): boolean {
  const first = ring[0];
  const last = ring.at(-1);
  return (
    ring.length >= 4 &&
    first !== undefined &&
    last !== undefined &&
    first[0] === last[0] &&
    first[1] === last[1]
  );
}

export const GeoJsonPointSchema = z.strictObject({
  type: z.literal("Point"),
  coordinates: LngLatSchema,
});
export type GeoJsonPoint = z.infer<typeof GeoJsonPointSchema>;

const LinearRingSchema = z.array(LngLatSchema).min(4).refine(isClosedRing, {
  message: "GeoJSON LinearRing must contain >= 4 positions and be closed",
});

export const GeoJsonPolygonSchema = z.strictObject({
  type: z.literal("Polygon"),
  coordinates: z
    .array(LinearRingSchema)
    .min(1)
    .superRefine((rings, ctx) => {
      const exterior = rings[0];
      if (exterior !== undefined && signedRingArea(exterior) <= 0) {
        ctx.addIssue({
          code: "custom",
          path: [0],
          message:
            "Exterior ring must follow RFC 7946 right-hand rule (counter-clockwise)",
        });
      }
      for (let i = 1; i < rings.length; i += 1) {
        const hole = rings[i];
        if (hole !== undefined && signedRingArea(hole) >= 0) {
          ctx.addIssue({
            code: "custom",
            path: [i],
            message: "Interior hole ring must be clockwise",
          });
        }
      }
    }),
});
export type GeoJsonPolygon = z.infer<typeof GeoJsonPolygonSchema>;

export const ProvenanceSchema = z.strictObject({
  source_name: z.string().min(1),
  source_url: z
    .url()
    .refine((u) => u.startsWith("https://") || u.startsWith("http://"), {
      message: "source_url must use http or https scheme",
    }),
  verified_at: z.iso.date(),
  osm_ref: z
    .string()
    .regex(/^(node|way|relation)\/\d+$/)
    .optional(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export function isWithinBbox(point: LngLat, bbox: BoundingBox): boolean {
  const [lng, lat] = point;
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat;
}
