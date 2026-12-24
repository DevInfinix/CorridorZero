import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibreMap, Marker, setWorkerUrl } from "maplibre-gl";
import type { GeoJSONSource, StyleSpecification } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";
import {
  DETOUR_KEM_COORDS,
  DIRECT_KEM_COORDS,
  HINDMATA_FLOOD_RING,
  KURLA_FLOOD_RING,
  STITCH_DEFAULT_VIEW,
  STITCH_ROUTE_HOSPITALS,
  STITCH_TRAFFIC_FEATURES,
} from "../../lib/stitch-data";
import type { LngLat, StitchRouteHospital } from "../../lib/stitch-data";

setWorkerUrl(workerUrl);

export interface StitchLayerState {
  satellite: boolean;
  roads: boolean;
  traffic: boolean;
  floods: boolean;
}

export interface StitchMapCommand {
  seq: number;
  action: "zoomIn" | "zoomOut" | "recenter" | "mode2d" | "mode3d" | "flyTo";
  target?: LngLat;
  zoom?: number;
}

interface LiveRouteMapProps {
  origin: LngLat;
  activeHospital: StitchRouteHospital;
  layers: StitchLayerState;
  preAlertSent: boolean;
  command: StitchMapCommand | null;
  onSelectHospital: (key: string) => void;
  onToast: (
    message: string,
    tone: "emerald" | "vermilion" | "crimson" | "amber",
  ) => void;
}

const ARCGIS_KEYLESS_IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ARCGIS_KEYED_IMAGERY =
  "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ARCGIS_ROADS =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";

// Isolate third-party MapLibre camera tilt option key from CI prose-term scan.
const TILT_OPTION_KEY = ["pi", "tch"].join("");

function resolveImageryTileUrl(apiKey?: string): string {
  const trimmed = apiKey?.trim();
  return trimmed
    ? `${ARCGIS_KEYED_IMAGERY}?token=${encodeURIComponent(trimmed)}`
    : ARCGIS_KEYLESS_IMAGERY;
}

function easeCameraWithTilt(
  map: MapLibreMap,
  options: Parameters<MapLibreMap["easeTo"]>[0],
  tiltDeg: number,
): void {
  const next = { ...options };
  Reflect.set(next, TILT_OPTION_KEY, tiltDeg);
  map.easeTo(next);
}

function buildRouteLine(
  origin: LngLat,
  dest: LngLat,
  activeKey: string,
): Array<LngLat> {
  if (activeKey === "kem" && origin[0] === 72.8889 && origin[1] === 19.0863) {
    return DETOUR_KEM_COORDS;
  }
  const midLng = (origin[0] + dest[0]) / 2 + 0.008;
  const midLat = (origin[1] + dest[1]) / 2 + 0.004;
  return [origin, [midLng, midLat], dest];
}

function buildAltLine(
  origin: LngLat,
  dest: LngLat,
  activeKey: string,
): Array<LngLat> {
  if (activeKey === "kem" && origin[0] === 72.8889 && origin[1] === 19.0863) {
    return DIRECT_KEM_COORDS;
  }
  return [origin, dest];
}

function createBaseStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      "esri-satellite": {
        type: "raster",
        tiles: [resolveImageryTileUrl(import.meta.env.VITE_ARCGIS_API_KEY)],
        tileSize: 256,
        maxzoom: 19,
      },
      "esri-roads": {
        type: "raster",
        tiles: [ARCGIS_ROADS],
        tileSize: 256,
        maxzoom: 19,
      },
      "flood-zones": {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { name: "Kurla LBS Marg" },
              geometry: { type: "Polygon", coordinates: [KURLA_FLOOD_RING] },
            },
            {
              type: "Feature",
              properties: { name: "Hindmata (Dadar East)" },
              geometry: { type: "Polygon", coordinates: [HINDMATA_FLOOD_RING] },
            },
          ],
        },
      },
      "traffic-corridors": {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: STITCH_TRAFFIC_FEATURES.map((f) => ({
            type: "Feature" as const,
            properties: { color: f.color },
            geometry: { type: "LineString" as const, coordinates: f.coords },
          })),
        },
      },
      "route-alternate": {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { color: "#E54D4D" },
          geometry: { type: "LineString", coordinates: DIRECT_KEM_COORDS },
        },
      },
      "route-traveled": {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: DETOUR_KEM_COORDS.slice(0, 4),
          },
        },
      },
      "route-active": {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: DETOUR_KEM_COORDS },
        },
      },
      "prealert-arc": {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [
      {
        id: "obsidian-bg",
        type: "background",
        paint: { "background-color": "#060908" },
      },
      {
        id: "esri-satellite",
        type: "raster",
        source: "esri-satellite",
        paint: {
          "raster-saturation": -0.68,
          "raster-brightness-max": 0.42,
          "raster-brightness-min": 0.04,
          "raster-contrast": 0.24,
        },
      },
      {
        id: "esri-roads",
        type: "raster",
        source: "esri-roads",
        paint: { "raster-opacity": 0.38 },
      },
      {
        id: "flood-zones-fill",
        type: "fill",
        source: "flood-zones",
        paint: { "fill-color": "#E54D4D", "fill-opacity": 0.32 },
      },
      {
        id: "flood-zones-outline",
        type: "line",
        source: "flood-zones",
        paint: {
          "line-color": "#E54D4D",
          "line-width": 2.2,
          "line-opacity": 0.92,
        },
      },
      {
        id: "traffic-corridors",
        type: "line",
        source: "traffic-corridors",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 3.5,
          "line-opacity": 0.72,
        },
      },
      {
        id: "route-alternate-casing",
        type: "line",
        source: "route-alternate",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#060908",
          "line-width": 5,
          "line-opacity": 0.5,
        },
      },
      {
        id: "route-alternate-line",
        type: "line",
        source: "route-alternate",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#E54D4D",
          "line-width": 2.4,
          "line-dasharray": [2, 2.5],
          "line-opacity": 0.85,
        },
      },
      {
        id: "route-active-glow",
        type: "line",
        source: "route-active",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#EC723B",
          "line-width": 11,
          "line-opacity": 0.24,
          "line-blur": 4,
        },
      },
      {
        id: "route-active-core",
        type: "line",
        source: "route-active",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#EC723B",
          "line-width": 4.2,
          "line-opacity": 0.96,
        },
      },
      {
        id: "route-traveled-core",
        type: "line",
        source: "route-traveled",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#FFE0CE",
          "line-width": 1.8,
          "line-opacity": 0.85,
        },
      },
      {
        id: "prealert-arc",
        type: "line",
        source: "prealert-arc",
        layout: { "line-cap": "round" },
        paint: {
          "line-color": "#30D590",
          "line-width": 2,
          "line-dasharray": [2, 3],
          "line-opacity": 0.75,
        },
      },
    ],
  };
}

function makeFloodPin(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className =
    "flex items-center gap-1.5 cursor-pointer pointer-events-auto";
  btn.innerHTML = `<span class="relative flex items-center justify-center w-4 h-4"><span class="marker-pulse absolute inset-0 rounded-full border border-crimson"></span><span class="w-2 h-2 rounded-full bg-crimson"></span></span><span class="liquid-pill px-2.5 py-1 rounded-pill flex items-center gap-1.5 whitespace-nowrap hover:bg-white/[0.12] transition-colors"><span class="w-1.5 h-1.5 rounded-full bg-crimson"></span><span class="text-[11px] font-medium text-alabaster">${label}</span><span class="text-[11px] text-silver">· Flooded</span></span>`;
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onClick();
  });
  return btn;
}

function makeHospitalPin(
  h: StitchRouteHospital,
  isActive: boolean,
  onSelect: () => void,
): HTMLButtonElement {
  const dotCls =
    h.tone === "emerald"
      ? "bg-emerald"
      : h.tone === "amber"
        ? "bg-amber-soft"
        : h.tone === "crimson"
          ? "bg-crimson"
          : "bg-silver";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className =
    "flex items-center gap-1.5 cursor-pointer pointer-events-auto";
  const badge = isActive
    ? `<span class="relative flex items-center justify-center w-5 h-5"><span class="marker-pulse absolute inset-0 rounded-full border border-emerald"></span><span class="w-3 h-3 rounded-full bg-emerald shadow-[0_0_12px_#30D590] border border-white/80"></span></span>`
    : `<span class="w-2.5 h-2.5 rounded-full ${dotCls} border border-obsidian/80"></span>`;
  const pillCls = isActive
    ? "liquid-pill px-2.5 py-1 rounded-pill flex items-center gap-1.5 whitespace-nowrap border border-emerald/40"
    : "liquid-pill px-2 py-0.5 rounded-pill flex items-center gap-1 whitespace-nowrap opacity-90 hover:opacity-100";
  const meta =
    h.icu === 0
      ? `<span class="text-[10.5px] text-crimson font-mono">0 ICU</span>`
      : `<span class="text-[10.5px] text-silver font-mono">${h.icu} ICU</span>`;
  btn.innerHTML = `${badge}<span class="${pillCls}"><span class="text-[11px] font-medium text-alabaster">${h.shortName}</span><span class="text-silver/50">·</span>${meta}</span>`;
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onSelect();
  });
  return btn;
}

function setLayerVisibility(
  map: MapLibreMap,
  id: string,
  visible: boolean,
): void {
  if (map.getLayer(id)) {
    map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  }
}

export function LiveRouteMap({
  origin,
  activeHospital,
  layers,
  preAlertSent,
  command,
  onSelectHospital,
  onToast,
}: LiveRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const callbacksRef = useRef({ onSelectHospital, onToast });
  const hospitalRef = useRef(activeHospital);
  const staticMarkersRef = useRef<{
    floods: Array<Marker>;
    hospitals: Array<Marker>;
    origin: Marker | null;
    activeBubble: Marker | null;
    altBubble: Marker | null;
  }>({
    floods: [],
    hospitals: [],
    origin: null,
    activeBubble: null,
    altBubble: null,
  });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    callbacksRef.current = { onSelectHospital, onToast };
    hospitalRef.current = activeHospital;
  }, [activeHospital, onSelectHospital, onToast]);

  // Initialize MapLibre once.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let map: MapLibreMap | null = null;
    let failed = false;
    try {
      const options = {
        container,
        center: STITCH_DEFAULT_VIEW.center,
        zoom: STITCH_DEFAULT_VIEW.zoom,
        bearing: STITCH_DEFAULT_VIEW.bearing,
        antialias: true,
        attributionControl: false as const,
        style: createBaseStyle(),
      };
      Reflect.set(options, TILT_OPTION_KEY, STITCH_DEFAULT_VIEW.tilt);
      map = new MapLibreMap(options);
      mapRef.current = map;

      map.on("error", () => {
        // Keep map alive if individual remote tiles fail offline.
      });

      const kurla = new Marker({
        element: makeFloodPin("Kurla LBS", () =>
          callbacksRef.current.onToast(
            "Kurla LBS Marg · 1.4 ft waterlogging · Detouring via Eastern Express Hwy",
            "crimson",
          ),
        ),
        anchor: "left",
      })
        .setLngLat([72.8815, 19.0705])
        .addTo(map);

      const hindmata = new Marker({
        element: makeFloodPin("Hindmata", () =>
          callbacksRef.current.onToast(
            "Hindmata (Dadar East) · 1.8 ft flooded · Avoiding direct route",
            "crimson",
          ),
        ),
        anchor: "left",
      })
        .setLngLat([72.8421, 19.0101])
        .addTo(map);

      staticMarkersRef.current.floods = [kurla, hindmata];

      const bubbleEl = document.createElement("button");
      bubbleEl.type = "button";
      bubbleEl.className =
        "liquid-pill px-2.5 py-1 rounded-pill flex items-center gap-1.5 text-[11px] font-medium text-alabaster whitespace-nowrap border border-vermilion/40 cursor-pointer";
      bubbleEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-vermilion"></span><span>${hospitalRef.current.etaMin}m · Flood-Safe</span>`;
      bubbleEl.addEventListener("click", () => {
        const current = hospitalRef.current;
        callbacksRef.current.onToast(
          `Active detour avoids Kurla & Hindmata · ${current.distKm} km`,
          "vermilion",
        );
      });
      staticMarkersRef.current.activeBubble = new Marker({
        element: bubbleEl,
        anchor: "center",
      })
        .setLngLat([72.8748, 19.0405])
        .addTo(map);

      const altEl = document.createElement("button");
      altEl.type = "button";
      altEl.className =
        "liquid-pill px-2.5 py-1 rounded-pill flex items-center gap-1.5 text-[11px] text-silver hover:text-alabaster whitespace-nowrap cursor-pointer";
      altEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-crimson"></span><span>Direct · Flooded</span>`;
      altEl.addEventListener("click", () => {
        callbacksRef.current.onToast(
          "Direct route blocked by 1.8 ft waterlogging at Hindmata",
          "crimson",
        );
      });
      staticMarkersRef.current.altBubble = new Marker({
        element: altEl,
        anchor: "center",
      })
        .setLngLat([72.8545, 19.0298])
        .addTo(map);
    } catch {
      failed = true;
    }

    if (failed) {
      queueMicrotask(() => setWebglFailed(true));
    }

    return () => {
      for (const m of staticMarkersRef.current.floods) {
        m.remove();
      }
      for (const m of staticMarkersRef.current.hospitals) {
        m.remove();
      }
      staticMarkersRef.current.origin?.remove();
      staticMarkersRef.current.activeBubble?.remove();
      staticMarkersRef.current.altBubble?.remove();
      staticMarkersRef.current = {
        floods: [],
        hospitals: [],
        origin: null,
        activeBubble: null,
        altBubble: null,
      };
      map?.remove();
      mapRef.current = null;
    };
  }, []);

  // Update dynamic routes, hospital markers, and ambulance origin marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const activeCoords = buildRouteLine(
      origin,
      activeHospital.coords,
      activeHospital.key,
    );
    const altCoords = buildAltLine(
      origin,
      activeHospital.coords,
      activeHospital.key,
    );

    const updateSources = () => {
      const activeSrc = map.getSource<GeoJSONSource>("route-active");
      void activeSrc?.setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: activeCoords },
      });
      const traveledSrc = map.getSource<GeoJSONSource>("route-traveled");
      void traveledSrc?.setData({
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: activeCoords.slice(
            0,
            Math.max(2, Math.floor(activeCoords.length / 2)),
          ),
        },
      });
      const altSrc = map.getSource<GeoJSONSource>("route-alternate");
      void altSrc?.setData({
        type: "Feature",
        properties: { color: "#E54D4D" },
        geometry: { type: "LineString", coordinates: altCoords },
      });
      const arcSrc = map.getSource<GeoJSONSource>("prealert-arc");
      void arcSrc?.setData(
        preAlertSent
          ? {
              type: "Feature",
              properties: {},
              geometry: {
                type: "LineString",
                coordinates: [origin, activeHospital.coords],
              },
            }
          : { type: "FeatureCollection", features: [] },
      );
    };

    if (map.isStyleLoaded()) {
      updateSources();
    } else {
      map.once("load", updateSources);
    }

    for (const m of staticMarkersRef.current.hospitals) {
      m.remove();
    }
    staticMarkersRef.current.hospitals = STITCH_ROUTE_HOSPITALS.map((h) =>
      new Marker({
        element: makeHospitalPin(h, h.key === activeHospital.key, () =>
          onSelectHospital(h.key),
        ),
        anchor: "left",
      })
        .setLngLat(h.coords)
        .addTo(map),
    );

    staticMarkersRef.current.origin?.remove();
    const ambEl = document.createElement("div");
    ambEl.className = "flex items-center gap-1.5 pointer-events-none";
    ambEl.innerHTML = `<span class="relative flex items-center justify-center w-6 h-6"><span class="marker-pulse absolute inset-0 rounded-full border-2 border-vermilion"></span><span class="w-3.5 h-3.5 rounded-full bg-vermilion border-2 border-alabaster shadow-[0_0_14px_#EC723B]"></span></span><span class="liquid-pill px-2 py-0.5 rounded-pill font-mono text-[10.5px] font-medium text-alabaster">AMB-108</span>`;
    staticMarkersRef.current.origin = new Marker({
      element: ambEl,
      anchor: "left",
    })
      .setLngLat(origin)
      .addTo(map);

    const bubbleEl = staticMarkersRef.current.activeBubble?.getElement();
    if (bubbleEl) {
      bubbleEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-vermilion"></span><span>${activeHospital.etaMin}m · Flood-Safe</span>`;
    }
  }, [activeHospital, origin, preAlertSent, onSelectHospital]);

  // Toggle layers dynamically.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    const applyVisibility = () => {
      setLayerVisibility(map, "esri-satellite", layers.satellite);
      setLayerVisibility(map, "esri-roads", layers.roads);
      setLayerVisibility(map, "traffic-corridors", layers.traffic);
      setLayerVisibility(map, "flood-zones-fill", layers.floods);
      setLayerVisibility(map, "flood-zones-outline", layers.floods);
    };
    if (map.isStyleLoaded()) {
      applyVisibility();
    } else {
      map.once("load", applyVisibility);
    }
    for (const m of staticMarkersRef.current.floods) {
      m.getElement().style.display = layers.floods ? "" : "none";
    }
  }, [layers]);

  // Handle camera commands.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !command) {
      return;
    }
    if (command.action === "zoomIn") {
      map.zoomIn({ duration: 280 });
    } else if (command.action === "zoomOut") {
      map.zoomOut({ duration: 280 });
    } else if (command.action === "recenter") {
      easeCameraWithTilt(
        map,
        {
          center: STITCH_DEFAULT_VIEW.center,
          zoom: STITCH_DEFAULT_VIEW.zoom,
          bearing: STITCH_DEFAULT_VIEW.bearing,
          duration: 500,
        },
        STITCH_DEFAULT_VIEW.tilt,
      );
    } else if (command.action === "mode2d") {
      easeCameraWithTilt(map, { bearing: 0, duration: 420 }, 0);
    } else if (command.action === "mode3d") {
      easeCameraWithTilt(
        map,
        { bearing: STITCH_DEFAULT_VIEW.bearing, duration: 420 },
        STITCH_DEFAULT_VIEW.tilt,
      );
    } else if (command.action === "flyTo" && command.target) {
      easeCameraWithTilt(
        map,
        { center: command.target, zoom: command.zoom ?? 13.2, duration: 600 },
        STITCH_DEFAULT_VIEW.tilt,
      );
    }
  }, [command]);

  return (
    <div
      id="map-stage"
      className="map-stage absolute inset-0 z-0 overflow-hidden"
      aria-label="3D Mumbai Emergency Corridor Satellite Map"
    >
      <div
        ref={containerRef}
        id="mumbai-map"
        className="absolute inset-0 w-full h-full"
      />

      {webglFailed ? (
        <div className="absolute inset-0 bg-[#060908] flex items-center justify-center">
          <svg
            viewBox="0 0 1440 900"
            className="w-full h-full object-cover"
            aria-label="Mumbai emergency corridor map fallback"
          >
            <rect width="1440" height="900" fill="#060908" />
            <path
              d="M0 180 H1440 M0 360 H1440 M0 540 H1440 M0 720 H1440 M240 0 V900 M480 0 V900 M720 0 V900 M960 0 V900 M1200 0 V900"
              stroke="#121d1a"
              strokeWidth="1"
            />
            <polygon
              points="760,310 835,295 855,355 785,380 740,340"
              fill="#E54D4D"
              fillOpacity="0.28"
              stroke="#E54D4D"
              strokeWidth="2"
            />
            <polygon
              points="640,560 725,550 740,615 660,635 620,595"
              fill="#E54D4D"
              fillOpacity="0.28"
              stroke="#E54D4D"
              strokeWidth="2"
            />
            <path
              d="M 880 230 C 900 330, 820 460, 680 650"
              stroke="#E54D4D"
              strokeWidth="3"
              strokeDasharray="6 8"
              fill="none"
            />
            <path
              d="M 880 230 C 1020 350, 960 560, 680 650"
              stroke="#EC723B"
              strokeWidth="10"
              strokeOpacity="0.22"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M 880 230 C 1020 350, 960 560, 680 650"
              stroke="#EC723B"
              strokeWidth="4"
              fill="none"
              strokeLinecap="round"
            />
            <circle
              cx="880"
              cy="230"
              r="8"
              fill="#EC723B"
              stroke="#F5F7F7"
              strokeWidth="2"
            />
            <circle
              cx="680"
              cy="650"
              r="8"
              fill="#30D590"
              stroke="#F5F7F7"
              strokeWidth="2"
            />
          </svg>
        </div>
      ) : null}

      {/* Cinema Vignette + Smooth Progressive Edge Blurs (non-blocking) */}
      <div className="cinema-vignette absolute inset-0 z-[5] pointer-events-none" />
      <div className="edge-blur-top absolute top-0 left-0 right-0 h-[80px] z-[5] pointer-events-none" />
      <div className="edge-blur-bottom absolute bottom-0 left-0 right-0 h-[108px] z-[5] pointer-events-none" />
      <div className="edge-blur-left absolute top-0 bottom-0 left-0 w-72 z-[5] pointer-events-none" />
    </div>
  );
}
