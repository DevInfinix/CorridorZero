import { z } from "zod";
import {
  BoundingBoxSchema,
  DataProvenanceSchema,
  GeoJsonPointSchema,
  GeoJsonPolygonSchema,
  isWithinBbox,
  OperationalStateSchema,
  ProvenanceSchema,
} from "./geo";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INDIAN_PHONE_PATTERN = /^\+91-\d{2}-\d{7,8}$/;
const EMERGENCY_SHORT_NUMBER_PATTERN = /^\d{3,4}$/;
const POSTAL_CODE_PATTERN = /^\d{6}$/;

export const EmergencyNumberSchema = z.strictObject({
  number: z.string().regex(EMERGENCY_SHORT_NUMBER_PATTERN),
  label: z.string().min(1),
  scope: z.string().min(1),
  sources: z.array(ProvenanceSchema).min(1),
});
export type EmergencyNumber = z.infer<typeof EmergencyNumberSchema>;

export const HospitalOwnershipSchema = z.enum(["public", "private", "trust"]);
export type HospitalOwnership = z.infer<typeof HospitalOwnershipSchema>;

export const HospitalTierSchema = z.enum([
  "secondary",
  "tertiary",
  "quaternary",
]);
export type HospitalTier = z.infer<typeof HospitalTierSchema>;

export const CorridorRegionSchema = z.enum([
  "south",
  "central",
  "western_suburbs",
  "eastern_suburbs",
  "thane",
  "navi_mumbai",
]);
export type CorridorRegion = z.infer<typeof CorridorRegionSchema>;

export const HospitalSpecialtySchema = z.enum([
  "emergency",
  "icu",
  "trauma",
  "cardiac",
  "cath_lab",
  "neuro",
  "stroke",
  "burns",
  "pediatric",
  "obstetrics",
  "orthopedics",
  "oncology",
  "nephrology",
  "transplant",
  "gastroenterology",
  "pulmonology",
]);
export type HospitalSpecialty = z.infer<typeof HospitalSpecialtySchema>;

export const HospitalSchema = z.strictObject({
  id: z.string().regex(SLUG_PATTERN),
  name: z.string().min(1),
  short_name: z.string().min(1),
  ownership: HospitalOwnershipSchema,
  tier: HospitalTierSchema,
  ward_or_zone: z.string().min(1),
  corridor_region: CorridorRegionSchema,
  address: z.string().min(1),
  postal_code: z.string().regex(POSTAL_CODE_PATTERN).nullable(),
  location: GeoJsonPointSchema,
  phone_boardline: z.string().regex(INDIAN_PHONE_PATTERN).nullable(),
  phone_emergency: z.string().regex(INDIAN_PHONE_PATTERN).nullable(),
  phone_note: z.string().min(1).optional(),
  website: z
    .url()
    .refine((u) => u.startsWith("https://") || u.startsWith("http://"), {
      message: "website must use http or https scheme",
    })
    .nullable(),
  has_emergency_dept: z.boolean().nullable(),
  specialties: z.array(HospitalSpecialtySchema),
  excluded_services: z.array(z.string().min(1)).optional(),
  published_bed_capacity: z.number().int().positive().nullable(),
  published_bed_capacity_note: z.string().min(1),
  operational_state: OperationalStateSchema,
  data_provenance: DataProvenanceSchema,
  sources: z.array(ProvenanceSchema).min(1),
});
export type Hospital = z.infer<typeof HospitalSchema>;

export const FloodSeverityTierSchema = z.enum(["moderate", "high", "critical"]);
export type FloodSeverityTier = z.infer<typeof FloodSeverityTierSchema>;

export const FloodZoneSchema = z.strictObject({
  id: z.string().regex(SLUG_PATTERN),
  name: z.string().min(1),
  hazard_type: z.enum(["waterlogging", "coastal_surge", "underpass_closure"]),
  severity_tier: FloodSeverityTierSchema,
  default_penalty_seconds: z.number().int().min(60).max(7200),
  centroid: GeoJsonPointSchema,
  geometry: GeoJsonPolygonSchema,
  historical_note: z.string().min(1),
  operational_state: OperationalStateSchema,
  data_provenance: DataProvenanceSchema,
  sources: z.array(ProvenanceSchema).min(1),
});
export type FloodZone = z.infer<typeof FloodZoneSchema>;

export const CorridorSchema = z.strictObject({
  id: z.string().regex(SLUG_PATTERN),
  name: z.string().min(1),
  road_class: z.enum([
    "arterial_highway",
    "bridge_expressway",
    "coastal_expressway",
  ]),
  connects: z.string().min(1),
  reference_point: GeoJsonPointSchema,
  sources: z.array(ProvenanceSchema).min(1),
});
export type Corridor = z.infer<typeof CorridorSchema>;

export const CityPackSchema = z
  .strictObject({
    schema_version: z.string().regex(/^\d+\.\d+\.\d+$/),
    city_id: z.string().regex(SLUG_PATTERN),
    city_name: z.string().min(1),
    country: z.string().regex(/^[A-Z]{2}$/),
    timezone: z.string().min(1),
    bbox: BoundingBoxSchema,
    coordinate_order: z.literal("lng_lat"),
    data_provenance: DataProvenanceSchema,
    operational_status: OperationalStateSchema,
    verified_at: z.iso.date(),
    disclaimer: z.string().min(1),
    emergency_numbers: z.array(EmergencyNumberSchema).min(1),
    hospitals: z.array(HospitalSchema).min(1),
    flood_zones: z.array(FloodZoneSchema).min(1),
    corridors: z.array(CorridorSchema).min(1),
  })
  .superRefine((pack, ctx) => {
    const checkUnique = (ids: ReadonlyArray<string>, field: string) => {
      const seen = new Set<string>();
      for (let i = 0; i < ids.length; i += 1) {
        const id = ids[i];
        if (id !== undefined && seen.has(id)) {
          ctx.addIssue({
            code: "custom",
            path: [field, i],
            message: `Duplicate identifier "${id}" in ${field}`,
          });
        }
        if (id !== undefined) {
          seen.add(id);
        }
      }
    };

    checkUnique(
      pack.emergency_numbers.map((e) => e.number),
      "emergency_numbers",
    );
    checkUnique(
      pack.hospitals.map((h) => h.id),
      "hospitals",
    );
    checkUnique(
      pack.flood_zones.map((f) => f.id),
      "flood_zones",
    );
    checkUnique(
      pack.corridors.map((c) => c.id),
      "corridors",
    );

    pack.hospitals.forEach((h, i) => {
      if (!isWithinBbox(h.location.coordinates, pack.bbox)) {
        ctx.addIssue({
          code: "custom",
          path: ["hospitals", i, "location", "coordinates"],
          message: `Hospital "${h.id}" lies outside city pack bbox`,
        });
      }
    });

    pack.flood_zones.forEach((f, i) => {
      if (!isWithinBbox(f.centroid.coordinates, pack.bbox)) {
        ctx.addIssue({
          code: "custom",
          path: ["flood_zones", i, "centroid", "coordinates"],
          message: `Flood zone "${f.id}" centroid lies outside city pack bbox`,
        });
      }
    });
  });
export type CityPack = z.infer<typeof CityPackSchema>;
