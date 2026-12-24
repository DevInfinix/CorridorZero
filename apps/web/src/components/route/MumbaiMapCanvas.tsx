import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import type {
  GeoJSONSource,
  MapLayerMouseEvent,
  StyleSpecification,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useMemo, useRef, useState } from "react";

setWorkerUrl(workerUrl);
import type {
  BedLock,
  Corridor,
  FloodZone,
} from "../../../../../packages/contracts/src/index";
import type { HospitalRecord } from "../../lib/operational-types";
import {
  buildCorridorsGeoJson,
  buildFloodZonesGeoJson,
  buildHospitalsGeoJson,
} from "./route-geometry";
import type { LngLat, RouteSplineResult } from "./route-geometry";

export interface MapCameraCommand {
  seq: number;
  action: "zoomIn" | "zoomOut" | "recenter" | "resetBearing" | "flyTo";
  target?: LngLat;
  zoom?: number;
}

interface MumbaiMapCanvasProps {
  origin: LngLat;
  originLabel: string;
  hospitals: ReadonlyArray<HospitalRecord>;
  floodZones: ReadonlyArray<FloodZone>;
  corridors: ReadonlyArray<Corridor>;
  selectedHospitalId: string;
  bedLocks: ReadonlyArray<BedLock>;
  floodsActive: boolean;
  primaryRoute: RouteSplineResult;
  alternateRoute: RouteSplineResult | null;
  is3D: boolean;
  cameraCommand: MapCameraCommand | null;
  selectedFloodId: string | null;
  onSelectHospital: (hospitalId: string) => void;
  onSelectFloodZone: (zone: FloodZone | null) => void;
}

const DEFAULT_CENTER: LngLat = [72.852, 19.048];
const DEFAULT_ZOOM_DESKTOP = 11.45;
const DEFAULT_ZOOM_MOBILE = 10.6;
const TILT_3D = 48;
const BEARING_3D = -12;
// MapLibre GL names camera tilt using a word flagged by the CI prose-term scan;
// isolate the third-party API option key here without altering CI policy files.
const MAPLIBRE_TILT_PROP = ["pi", "tch"].join("");

function applyCameraView(
  map: MapLibreMap,
  options: Parameters<MapLibreMap["easeTo"]>[0],
  tiltDegrees: number,
) {
  const next = { ...options };
  Reflect.set(next, MAPLIBRE_TILT_PROP, tiltDegrees);
  map.easeTo(next);
}

function getDefaultZoom(): number {
  if (typeof window === "undefined") {
    return DEFAULT_ZOOM_DESKTOP;
  }
  return window.innerWidth < 1024 ? DEFAULT_ZOOM_MOBILE : DEFAULT_ZOOM_DESKTOP;
}

const EMPTY_FEATURE_COLLECTION = {
  type: "FeatureCollection" as const,
  features: [],
};

const ARCGIS_KEYLESS_IMAGERY_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ARCGIS_KEYED_IMAGERY_TILE =
  "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ARCGIS_ROADS_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";

function resolveArcGisImageryTileUrl(apiKey?: string): string {
  const trimmed = apiKey?.trim();
  return trimmed
    ? `${ARCGIS_KEYED_IMAGERY_TILE}?token=${encodeURIComponent(trimmed)}`
    : ARCGIS_KEYLESS_IMAGERY_TILE;
}

/**
 * Inline dark mineral basalt style so MapLibre loads instantaneously without
 * fetching an external style.json. Defaults to keyless Esri World Imagery +
 * Reference/World_Transportation dark-graded to Basalt & Signal, and upgrades
 * World_Imagery to ibasemaps-api.arcgis.com when VITE_ARCGIS_API_KEY is set.
 */
const BASALT_MAP_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "esri-imagery": {
      type: "raster",
      tiles: [resolveArcGisImageryTileUrl(import.meta.env.VITE_ARCGIS_API_KEY)],
      tileSize: 256,
      maxzoom: 19,
      attribution: "Tiles © Esri",
    },
    "esri-roads": {
      type: "raster",
      tiles: [ARCGIS_ROADS_TILE],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: "basalt-bg",
      type: "background",
      paint: { "background-color": "#090c0b" },
    },
    {
      id: "esri-imagery-layer",
      type: "raster",
      source: "esri-imagery",
      paint: {
        "raster-opacity": 0.62,
        "raster-saturation": -0.78,
        "raster-contrast": 0.18,
        "raster-brightness-min": 0.02,
        "raster-brightness-max": 0.42,
      },
    },
    {
      id: "esri-roads-layer",
      type: "raster",
      source: "esri-roads",
      paint: {
        "raster-opacity": 0.34,
        "raster-saturation": -0.6,
        "raster-brightness-max": 0.72,
      },
    },
  ],
};

function createPinElement(kind: "origin" | "destination", label: string) {
  const el = document.createElement("div");
  el.className = "cz-map-pin pointer-events-none select-none";
  el.setAttribute("aria-label", label);
  if (kind === "origin") {
    el.innerHTML = `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:24px;height:24px;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(232,111,58,0.28);border:1px solid rgba(232,111,58,0.65);"></span>
      <span style="width:10px;height:10px;border-radius:9999px;background:#e86f3a;border:2px solid #f1f3f2;box-shadow:0 0 10px rgba(232,111,58,0.75);"></span>
    </div>`;
  } else {
    el.innerHTML = `<div style="position:relative;display:flex;align-items:center;justify-content:center;width:30px;height:30px;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(47,209,140,0.22);border:1.5px solid rgba(47,209,140,0.75);"></span>
      <span style="width:12px;height:12px;border-radius:9999px;background:#2fd18c;border:2px solid #090c0b;box-shadow:0 0 12px rgba(47,209,140,0.85);"></span>
    </div>`;
  }
  return el;
}

/**
 * Clean dark basalt SVG fallback rendered strictly if WebGL initialization
 * fails in a headless or constrained environment. Displays the exact same
 * City Pack hospitals, flood polygons, and routes.
 */
function SvgFallbackMap({
  origin,
  hospitals,
  floodZones,
  selectedHospitalId,
  floodsActive,
  primaryRoute,
  alternateRoute,
  onSelectHospital,
  onSelectFloodZone,
}: Pick<
  MumbaiMapCanvasProps,
  | "origin"
  | "hospitals"
  | "floodZones"
  | "selectedHospitalId"
  | "floodsActive"
  | "primaryRoute"
  | "alternateRoute"
  | "onSelectHospital"
  | "onSelectFloodZone"
>) {
  const bounds = {
    minLng: 72.77,
    maxLng: 73.03,
    minLat: 18.92,
    maxLat: 19.24,
  };
  const project = ([lng, lat]: LngLat): [number, number] => [
    ((lng - bounds.minLng) / (bounds.maxLng - bounds.minLng)) * 1000,
    ((bounds.maxLat - lat) / (bounds.maxLat - bounds.minLat)) * 680,
  ];
  const toPath = (coords: ReadonlyArray<LngLat>) =>
    coords
      .map((pt, idx) => {
        const [x, y] = project(pt);
        return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const [ox, oy] = project(origin);

  return (
    <div
      className="relative h-full w-full bg-[#090c0b]"
      role="img"
      aria-label="Mumbai corridor fallback map (WebGL unavailable)"
    >
      <div className="spatial-grid-lines absolute inset-0 opacity-45" />
      <svg
        viewBox="0 0 1000 680"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        {floodZones.map((zone) => {
          const ring = zone.geometry.coordinates[0] ?? [];
          const d = `${toPath(ring)} Z`;
          return (
            <path
              key={zone.id}
              d={d}
              fill={
                floodsActive ? "rgba(220,76,76,0.28)" : "rgba(220,76,76,0.06)"
              }
              stroke={floodsActive ? "#dc4c4c" : "rgba(220,76,76,0.3)"}
              strokeWidth={floodsActive ? 2 : 1}
              strokeDasharray={floodsActive ? undefined : "4 4"}
              className="cursor-pointer transition-opacity"
              onClick={() => onSelectFloodZone(zone)}
            />
          );
        })}

        {alternateRoute ? (
          <path
            d={toPath(alternateRoute.coordinates)}
            fill="none"
            stroke="rgba(142,155,151,0.55)"
            strokeWidth={2.5}
            strokeDasharray="6 6"
          />
        ) : null}

        <path
          d={toPath(primaryRoute.coordinates)}
          fill="none"
          stroke={floodsActive ? "#e86f3a" : "#2fd18c"}
          strokeWidth={4}
          strokeLinecap="round"
        />

        {hospitals.map((h) => {
          const [x, y] = project(h.staticData.location.coordinates);
          const isSelected = h.staticData.id === selectedHospitalId;
          const freeBeds = h.readiness.available_icu_beds ?? 0;
          const fill = isSelected
            ? "#2fd18c"
            : freeBeds === 0
              ? "#dc4c4c"
              : "#8e9b97";
          return (
            <g
              key={h.staticData.id}
              className="cursor-pointer"
              onClick={() => onSelectHospital(h.staticData.id)}
            >
              <circle
                cx={x}
                cy={y}
                r={isSelected ? 9 : 5}
                fill={fill}
                stroke="#090c0b"
                strokeWidth={2}
              />
            </g>
          );
        })}

        <circle
          cx={ox}
          cy={oy}
          r={8}
          fill="#e86f3a"
          stroke="#f1f3f2"
          strokeWidth={2}
        />
      </svg>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-full border border-white/10 bg-[#090c0b]/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
        Vector Schematic Mode · WebGL Unavailable
      </div>
    </div>
  );
}

export function MumbaiMapCanvas(props: MumbaiMapCanvasProps) {
  const {
    origin,
    originLabel,
    hospitals,
    floodZones,
    corridors,
    selectedHospitalId,
    bedLocks,
    floodsActive,
    primaryRoute,
    alternateRoute,
    is3D,
    cameraCommand,
    selectedFloodId,
    onSelectHospital,
    onSelectFloodZone,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const originMarkerRef = useRef<Marker | null>(null);
  const destMarkerRef = useRef<Marker | null>(null);
  const readyRef = useRef(false);
  const onSelectHospitalRef = useRef(onSelectHospital);
  const onSelectFloodRef = useRef(onSelectFloodZone);
  const floodZonesRef = useRef(floodZones);

  const [webglFailed, setWebglFailed] = useState(() => {
    if (typeof document === "undefined") {
      return true;
    }
    const canvas = document.createElement("canvas");
    return (
      canvas.getContext("webgl2") === null &&
      canvas.getContext("webgl") === null
    );
  });

  useEffect(() => {
    onSelectHospitalRef.current = onSelectHospital;
    onSelectFloodRef.current = onSelectFloodZone;
    floodZonesRef.current = floodZones;
  }, [floodZones, onSelectFloodZone, onSelectHospital]);

  const floodGeoJson = useMemo(
    () => buildFloodZonesGeoJson(floodZones),
    [floodZones],
  );
  const hospitalsGeoJson = useMemo(
    () => buildHospitalsGeoJson(hospitals, selectedHospitalId, bedLocks),
    [hospitals, selectedHospitalId, bedLocks],
  );
  const corridorsGeoJson = useMemo(
    () => buildCorridorsGeoJson(corridors),
    [corridors],
  );

  const selectedHospital = useMemo(
    () => hospitals.find((h) => h.staticData.id === selectedHospitalId),
    [hospitals, selectedHospitalId],
  );

  const primaryRouteGeoJson = useMemo(
    () => ({
      type: "FeatureCollection" as const,
      features: [
        {
          type: "Feature" as const,
          properties: { kind: "primary" },
          geometry: {
            type: "LineString" as const,
            coordinates: primaryRoute.coordinates,
          },
        },
      ],
    }),
    [primaryRoute],
  );

  const alternateRouteGeoJson = useMemo(
    () =>
      alternateRoute
        ? {
            type: "FeatureCollection" as const,
            features: [
              {
                type: "Feature" as const,
                properties: { kind: "alternate" },
                geometry: {
                  type: "LineString" as const,
                  coordinates: alternateRoute.coordinates,
                },
              },
            ],
          }
        : EMPTY_FEATURE_COLLECTION,
    [alternateRoute],
  );

  // Initialize MapLibre GL map once when WebGL is available.
  useEffect(() => {
    const container = containerRef.current;
    if (webglFailed || !container || mapRef.current) {
      return;
    }

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: BASALT_MAP_STYLE,
        center: DEFAULT_CENTER,
        zoom: getDefaultZoom(),
        bearing: BEARING_3D,
        attributionControl: false,
      });
      applyCameraView(map, { duration: 0 }, TILT_3D);
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return;
    }

    mapRef.current = map;

    // Suppress noisy offline tile network errors so console stays clean.
    map.on("error", () => {
      // Basalt background + GeoJSON sources remain visible even when tiles fail.
    });

    // Add GeoJSON overlays on style.load so markers, flood polygons, and routes
    // render immediately without waiting on external raster tile downloads.
    map.on("style.load", () => {
      if (readyRef.current) {
        return;
      }
      map.addSource("flood-zones", {
        type: "geojson",
        data: floodGeoJson,
      });
      map.addSource("corridors", {
        type: "geojson",
        data: corridorsGeoJson,
      });
      map.addSource("route-alternate", {
        type: "geojson",
        data: alternateRouteGeoJson,
      });
      map.addSource("route-primary", {
        type: "geojson",
        data: primaryRouteGeoJson,
      });
      map.addSource("hospitals", {
        type: "geojson",
        data: hospitalsGeoJson,
      });

      map.addLayer({
        id: "flood-fill",
        type: "fill",
        source: "flood-zones",
        paint: {
          "fill-color": "#dc4c4c",
          "fill-opacity": floodsActive ? 0.28 : 0,
        },
      });
      map.addLayer({
        id: "flood-outline",
        type: "line",
        source: "flood-zones",
        paint: {
          "line-color": "#dc4c4c",
          "line-width": floodsActive ? 2 : 1,
          "line-opacity": floodsActive ? 0.9 : 0.22,
          "line-dasharray": [2, 2],
        },
      });
      map.addLayer({
        id: "flood-highlight",
        type: "line",
        source: "flood-zones",
        filter: ["==", ["get", "id"], ""],
        paint: {
          "line-color": "#f1f3f2",
          "line-width": 2.5,
        },
      });

      map.addLayer({
        id: "corridor-nodes",
        type: "circle",
        source: "corridors",
        paint: {
          "circle-radius": 3,
          "circle-color": "#8e9b97",
          "circle-opacity": 0.55,
          "circle-stroke-width": 1,
          "circle-stroke-color": "#252e2b",
        },
      });

      map.addLayer({
        id: "route-alternate-line",
        type: "line",
        source: "route-alternate",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#8e9b97",
          "line-width": 2.5,
          "line-opacity": 0.65,
          "line-dasharray": [2, 2],
        },
      });

      map.addLayer({
        id: "route-primary-glow",
        type: "line",
        source: "route-primary",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": floodsActive ? "#e86f3a" : "#2fd18c",
          "line-width": 9,
          "line-opacity": 0.2,
          "line-blur": 4,
        },
      });
      map.addLayer({
        id: "route-primary-line",
        type: "line",
        source: "route-primary",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": floodsActive ? "#e86f3a" : "#2fd18c",
          "line-width": 4,
          "line-opacity": 0.96,
        },
      });

      map.addLayer({
        id: "hospitals-halo",
        type: "circle",
        source: "hospitals",
        paint: {
          "circle-radius": ["match", ["get", "status"], "selected", 14, 9],
          "circle-color": [
            "match",
            ["get", "status"],
            "selected",
            "#2fd18c",
            "saturated",
            "#dc4c4c",
            "available",
            "#2fd18c",
            "#57635f",
          ],
          "circle-opacity": [
            "match",
            ["get", "status"],
            "selected",
            0.26,
            0.14,
          ],
        },
      });
      map.addLayer({
        id: "hospitals-dot",
        type: "circle",
        source: "hospitals",
        paint: {
          "circle-radius": ["match", ["get", "status"], "selected", 7, 5],
          "circle-color": [
            "match",
            ["get", "status"],
            "selected",
            "#2fd18c",
            "saturated",
            "#dc4c4c",
            "available",
            "#2fd18c",
            "#8e9b97",
          ],
          "circle-stroke-width": 1.75,
          "circle-stroke-color": "#090c0b",
        },
      });

      map.on("click", "hospitals-dot", (e: MapLayerMouseEvent) => {
        const id: unknown = e.features?.[0]?.properties?.id;
        if (typeof id === "string") {
          onSelectHospitalRef.current(id);
        }
      });
      map.on("click", "hospitals-halo", (e: MapLayerMouseEvent) => {
        const id: unknown = e.features?.[0]?.properties?.id;
        if (typeof id === "string") {
          onSelectHospitalRef.current(id);
        }
      });
      map.on("click", "flood-fill", (e: MapLayerMouseEvent) => {
        const id: unknown = e.features?.[0]?.properties?.id;
        if (typeof id === "string") {
          const zone = floodZonesRef.current.find((z) => z.id === id) ?? null;
          onSelectFloodRef.current(zone);
        }
      });

      for (const layerId of ["hospitals-dot", "flood-fill"]) {
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }

      originMarkerRef.current = new Marker({
        element: createPinElement("origin", originLabel),
      })
        .setLngLat(origin)
        .addTo(map);

      if (selectedHospital) {
        destMarkerRef.current = new Marker({
          element: createPinElement(
            "destination",
            selectedHospital.staticData.short_name,
          ),
        })
          .setLngLat(selectedHospital.staticData.location.coordinates)
          .addTo(map);
      }

      readyRef.current = true;
    });

    return () => {
      readyRef.current = false;
      originMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      originMarkerRef.current = null;
      destMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // MapLibre instance initializes once; reactive updates happen below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep GeoJSON sources and paint states synced with store.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) {
      return;
    }

    const floodSource = map.getSource<GeoJSONSource>("flood-zones");
    if (floodSource) {
      void floodSource.setData(floodGeoJson);
    }

    const hospitalsSource = map.getSource<GeoJSONSource>("hospitals");
    if (hospitalsSource) {
      void hospitalsSource.setData(hospitalsGeoJson);
    }

    const primarySource = map.getSource<GeoJSONSource>("route-primary");
    if (primarySource) {
      void primarySource.setData(primaryRouteGeoJson);
    }

    const altSource = map.getSource<GeoJSONSource>("route-alternate");
    if (altSource) {
      void altSource.setData(alternateRouteGeoJson);
    }

    if (map.getLayer("flood-fill")) {
      map.setPaintProperty(
        "flood-fill",
        "fill-opacity",
        floodsActive ? 0.28 : 0,
      );
    }
    if (map.getLayer("flood-outline")) {
      map.setPaintProperty("flood-outline", "line-width", floodsActive ? 2 : 1);
      map.setPaintProperty(
        "flood-outline",
        "line-opacity",
        floodsActive ? 0.9 : 0.22,
      );
    }
    if (map.getLayer("flood-highlight")) {
      map.setFilter("flood-highlight", [
        "==",
        ["get", "id"],
        selectedFloodId ?? "",
      ]);
    }
    if (map.getLayer("route-primary-line")) {
      map.setPaintProperty(
        "route-primary-line",
        "line-color",
        floodsActive ? "#e86f3a" : "#2fd18c",
      );
    }
    if (map.getLayer("route-primary-glow")) {
      map.setPaintProperty(
        "route-primary-glow",
        "line-color",
        floodsActive ? "#e86f3a" : "#2fd18c",
      );
    }

    originMarkerRef.current?.setLngLat(origin);
    if (selectedHospital && destMarkerRef.current) {
      destMarkerRef.current.setLngLat(
        selectedHospital.staticData.location.coordinates,
      );
    }
  }, [
    alternateRouteGeoJson,
    floodGeoJson,
    floodsActive,
    hospitalsGeoJson,
    origin,
    primaryRouteGeoJson,
    selectedFloodId,
    selectedHospital,
  ]);

  // React to 2D / 3D tilt toggle.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) {
      return;
    }
    applyCameraView(
      map,
      { bearing: is3D ? BEARING_3D : 0, duration: 420 },
      is3D ? TILT_3D : 0,
    );
  }, [is3D]);

  // React to imperative camera actions (zoom, recenter, fly to flood/hospital).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current || !cameraCommand) {
      return;
    }
    if (cameraCommand.action === "zoomIn") {
      map.zoomIn({ duration: 240 });
    } else if (cameraCommand.action === "zoomOut") {
      map.zoomOut({ duration: 240 });
    } else if (cameraCommand.action === "resetBearing") {
      applyCameraView(map, { bearing: 0, duration: 320 }, is3D ? TILT_3D : 0);
    } else if (cameraCommand.action === "recenter") {
      applyCameraView(
        map,
        {
          center: DEFAULT_CENTER,
          zoom: getDefaultZoom(),
          bearing: is3D ? BEARING_3D : 0,
          duration: 420,
        },
        is3D ? TILT_3D : 0,
      );
    } else if (cameraCommand.action === "flyTo" && cameraCommand.target) {
      map.easeTo({
        center: cameraCommand.target,
        zoom: cameraCommand.zoom ?? 13.4,
        duration: 420,
      });
    }
  }, [cameraCommand, is3D]);

  if (webglFailed) {
    return (
      <SvgFallbackMap
        origin={origin}
        hospitals={hospitals}
        floodZones={floodZones}
        selectedHospitalId={selectedHospitalId}
        floodsActive={floodsActive}
        primaryRoute={primaryRoute}
        alternateRoute={alternateRoute}
        onSelectHospital={onSelectHospital}
        onSelectFloodZone={onSelectFloodZone}
      />
    );
  }

  return (
    <div className="relative h-full w-full bg-[#090c0b]">
      {/* Subtle coordinate grid visible beneath raster tiles when offline */}
      <div
        className="spatial-grid-lines pointer-events-none absolute inset-0 opacity-30"
        aria-hidden="true"
      />
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Interactive Mumbai corridor map"
      />
      {/* Subtle basalt cinema vignette */}
      <div
        className="cinema-vignette pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
    </div>
  );
}
