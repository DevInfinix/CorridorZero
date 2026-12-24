import { z } from "zod";
import { getErSlotImage, getHospitalImage } from "./hospital-images";

export type LngLat = [number, number];
export type Tone = "emerald" | "amber" | "crimson" | "silver" | "vermilion";
export type HospitalTag =
  "all" | "icu" | "heart" | "trauma" | "stroke" | "public" | "private";
export type CaseKey = "cardiac" | "trauma" | "stroke" | "multitrauma";

export interface StitchRouteHospital {
  key: string;
  cityPackId: string;
  name: string;
  shortName: string;
  area: string;
  type: string;
  coords: LngLat;
  icu: number;
  specialties: Array<string>;
  verified: string;
  tone: "emerald" | "amber" | "crimson" | "silver";
  prepMin: number;
  bay: string;
  holdBadge: string;
  etaMin: number;
  distKm: number;
  phone: string;
  address: string;
}

export interface StitchCase {
  key: CaseKey;
  title: string;
  severity: "Critical" | "Urgent";
  severityTone: "crimson" | "amber";
  needSpec: string;
  origin: LngLat;
  bypassed: string;
  bypassReason: string;
  bypassDist: string;
  saves: string;
  defaultHospital: string;
  hr: string;
  spo2: string;
  unitId: string;
  speed: string;
  etaClock: string;
  instruction: string;
  stepDist: string;
}

export interface StitchCinemaHospital {
  id: string;
  cityPackId: string;
  code: string;
  shortName: string;
  title: string;
  statusColor: "emerald" | "amber" | "crimson";
  matchText: string;
  areaText: string;
  holdPill: string;
  freshText: string;
  freshColor: "emerald" | "amber";
  icuFree: number;
  icuTotal: number;
  vent: string;
  beds: string;
  capabilities: Array<string>;
  routePill: string;
  eta: string;
  distance: string;
  compare: string;
  address: string;
  phone: string;
  bay: string;
  photo: string;
  tags: Array<HospitalTag>;
}

export interface StitchErPrepItem {
  label: string;
  ready: boolean;
}

export interface StitchErCase {
  id: string;
  code: string;
  dockLabel: string;
  dotColor: "vermilion" | "amber" | "emerald";
  secondsLeft: number;
  caseLabel: string;
  unitRoute: string;
  bayPill: string;
  unitId: string;
  distance: string;
  patientSummary: string;
  complaint: string;
  given: Array<string>;
  transcript: string;
  hr: string;
  spo2: string;
  spo2Warn: boolean;
  bp: string;
  bayTitle: string;
  prep: Array<StitchErPrepItem>;
  redirectLabel: string;
  redirectTarget: string;
  photo: string;
}

export interface StitchErBay {
  id: string;
  name: string;
  unit: string;
  status: "Preparing" | "Ready" | "Standby";
  team: string;
  tone: "vermilion" | "emerald" | "amber";
}

export interface StitchCapacityItem {
  key: "cardiacIcu" | "generalIcu" | "ventilators" | "bloodO";
  label: string;
  count: number;
}

export interface StitchBedLogItem {
  time: string;
  text: string;
}

export const STITCH_DEFAULT_VIEW = {
  center: [72.846, 19.04] as LngLat,
  zoom: 12.5,
  tilt: 54,
  bearing: -12,
};

export const KURLA_FLOOD_RING: Array<LngLat> = [
  [72.8755, 19.0745],
  [72.8865, 19.0752],
  [72.8885, 19.0668],
  [72.878, 19.0655],
  [72.8738, 19.0702],
  [72.8755, 19.0745],
];

export const HINDMATA_FLOOD_RING: Array<LngLat> = [
  [72.8375, 19.0142],
  [72.8468, 19.0138],
  [72.8482, 19.0068],
  [72.8402, 19.0058],
  [72.8362, 19.0098],
  [72.8375, 19.0142],
];

export const DETOUR_KEM_COORDS: Array<LngLat> = [
  [72.8889, 19.0863],
  [72.8902, 19.0745],
  [72.885, 19.062],
  [72.8788, 19.051],
  [72.8748, 19.0405],
  [72.868, 19.0305],
  [72.8605, 19.0205],
  [72.8548, 19.0108],
  [72.8482, 19.0046],
  [72.8419, 19.0024],
];

export const DIRECT_KEM_COORDS: Array<LngLat> = [
  [72.8889, 19.0863],
  [72.8815, 19.0705],
  [72.8712, 19.054],
  [72.8618, 19.0422],
  [72.8545, 19.0298],
  [72.8475, 19.0185],
  [72.8421, 19.0101],
  [72.8419, 19.0024],
];

export const STITCH_TRAFFIC_FEATURES = [
  {
    color: "#E54D4D",
    coords: [
      [72.854, 19.105],
      [72.8505, 19.088],
      [72.8465, 19.072],
      [72.8442, 19.0585],
      [72.842, 19.048],
      [72.8405, 19.036],
      [72.8415, 19.024],
    ] as Array<LngLat>,
  },
  {
    color: "#E54D4D",
    coords: [
      [72.8889, 19.0863],
      [72.8815, 19.0705],
      [72.8712, 19.054],
      [72.8618, 19.0422],
      [72.8545, 19.0298],
      [72.8475, 19.0185],
      [72.8421, 19.0101],
    ] as Array<LngLat>,
  },
  {
    color: "#D9A13B",
    coords: [
      [72.842, 19.048],
      [72.834, 19.0505],
      [72.8292, 19.051],
    ] as Array<LngLat>,
  },
  {
    color: "#30D590",
    coords: [
      [72.8902, 19.0745],
      [72.885, 19.062],
      [72.8788, 19.051],
      [72.8748, 19.0405],
      [72.868, 19.0305],
      [72.8605, 19.0205],
      [72.8548, 19.0108],
      [72.8482, 19.0046],
      [72.8419, 19.0024],
    ] as Array<LngLat>,
  },
];

export const STITCH_ROUTE_HOSPITALS: Array<StitchRouteHospital> = [
  {
    key: "kem",
    cityPackId: "kem-parel",
    name: "KEM Hospital, Parel",
    shortName: "KEM",
    area: "Parel",
    type: "BMC Public",
    coords: [72.8419, 19.0024],
    icu: 3,
    specialties: ["Heart Lab", "Trauma", "Neuro"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 3,
    bay: "Cath Bay 2",
    holdBadge: "Bed Held · 14:38",
    etaMin: 14,
    distKm: 6.8,
    phone: "022-2410-7000",
    address: "Acharya Donde Marg, Parel, Mumbai 400012 · BMC Ward F/South",
  },
  {
    key: "sion",
    cityPackId: "ltmg-sion",
    name: "LTMG Sion Hospital",
    shortName: "Sion",
    area: "Sion",
    type: "BMC Public",
    coords: [72.8604, 19.0365],
    icu: 2,
    specialties: ["Trauma", "Neuro", "Blood Bank"],
    verified: "12m ago",
    tone: "amber",
    prepMin: 4,
    bay: "Trauma Bay 1",
    holdBadge: "Bed Held · 14:43",
    etaMin: 19,
    distKm: 5.4,
    phone: "022-2407-6381",
    address:
      "Dr. Babasaheb Ambedkar Road, Sion, Mumbai 400022 · BMC Ward F/North",
  },
  {
    key: "lilavati",
    cityPackId: "lilavati-bandra",
    name: "Lilavati Hospital, Bandra West",
    shortName: "Lilavati",
    area: "Bandra West",
    type: "Private",
    coords: [72.8292, 19.051],
    icu: 4,
    specialties: ["Heart Lab", "Stroke Unit"],
    verified: "Estimated",
    tone: "silver",
    prepMin: 3,
    bay: "Stroke CT Bay",
    holdBadge: "ER Alert · 14:48",
    etaMin: 24,
    distKm: 9.2,
    phone: "022-6931-8063",
    address:
      "A-791 Bandra Reclamation, Bandra West, Mumbai 400050 · Ward H/West",
  },
  {
    key: "rajawadi",
    cityPackId: "rajawadi-ghatkopar",
    name: "Rajawadi Hospital, Ghatkopar",
    shortName: "Rajawadi",
    area: "Ghatkopar",
    type: "BMC Public",
    coords: [72.9013, 19.0795],
    icu: 0,
    specialties: ["General ER"],
    verified: "Live Verified",
    tone: "crimson",
    prepMin: 6,
    bay: "No ICU",
    holdBadge: "0 ICU · Full",
    etaMin: 6,
    distKm: 1.8,
    phone: "022-2102-4150",
    address: "Rajawadi Road, Ghatkopar East, Mumbai 400077 · Ward N",
  },
  {
    key: "hinduja",
    cityPackId: "hinduja-mahim",
    name: "P. D. Hinduja Hospital, Mahim",
    shortName: "Hinduja",
    area: "Mahim",
    type: "Private Trust",
    coords: [72.8384, 19.0334],
    icu: 5,
    specialties: ["Heart Lab", "Trauma", "Neuro"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 3,
    bay: "ICU Bay 4",
    holdBadge: "5 ICU Ready",
    etaMin: 21,
    distKm: 8.1,
    phone: "022-2444-9199",
    address: "8-12 SVS Marg, Mahim West, Mumbai 400016 · Ward G/North",
  },
  {
    key: "saifee",
    cityPackId: "saifee-charni-road",
    name: "Saifee Hospital, Charni Road",
    shortName: "Saifee",
    area: "Charni Road",
    type: "Private",
    coords: [72.8181, 18.9524],
    icu: 5,
    specialties: ["Heart Lab", "Neuro"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 4,
    bay: "Cath Suite 1",
    holdBadge: "5 ICU Ready",
    etaMin: 22,
    distKm: 10.6,
    phone: "022-6757-0111",
    address:
      "15/17 Maharshi Karve Marg, Opp. Charni Road Station, Mumbai 400004",
  },
  {
    key: "nair",
    cityPackId: "nair-mumbai-central",
    name: "BYL Nair Hospital, Mumbai Central",
    shortName: "BYL Nair",
    area: "Mumbai Central",
    type: "BMC Public",
    coords: [72.8224, 18.9746],
    icu: 3,
    specialties: ["Trauma", "Cardiology", "ICU"],
    verified: "Updated 9m ago",
    tone: "amber",
    prepMin: 4,
    bay: "ER Bay 3",
    holdBadge: "3 ICU Ready",
    etaMin: 23,
    distKm: 9.8,
    phone: "022-2302-7000",
    address: "Dr. A. L. Nair Road, Mumbai Central, Mumbai 400008 · Ward E",
  },
  {
    key: "nanavati",
    cityPackId: "nanavati-max-vile-parle",
    name: "Nanavati Max Hospital, Vile Parle",
    shortName: "Nanavati",
    area: "Vile Parle West",
    type: "Private",
    coords: [72.8404, 19.0959],
    icu: 7,
    specialties: ["Heart Lab", "Trauma", "Stroke Unit"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 3,
    bay: "Heart Bay 1",
    holdBadge: "7 ICU Ready",
    etaMin: 27,
    distKm: 11.4,
    phone: "022-6134-7777",
    address: "S.V. Road, Vile Parle West, Mumbai 400056 · Ward K/West",
  },
  {
    key: "kokilaben",
    cityPackId: "kokilaben-andheri-w",
    name: "Kokilaben Dhirubhai Ambani Hospital",
    shortName: "Kokilaben",
    area: "Andheri West",
    type: "Private",
    coords: [72.8251, 19.1312],
    icu: 6,
    specialties: ["Heart Lab", "Stroke Unit", "Trauma"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 4,
    bay: "Neuro Bay 2",
    holdBadge: "6 ICU Ready",
    etaMin: 31,
    distKm: 13.8,
    phone: "022-4269-6969",
    address: "Rao Saheb Achutrao Patwardhan Marg, Andheri West, Mumbai 400053",
  },
  {
    key: "jupiter",
    cityPackId: "jupiter-thane",
    name: "Jupiter Hospital, Thane",
    shortName: "Jupiter",
    area: "Thane West",
    type: "Private",
    coords: [72.9718, 19.2096],
    icu: 8,
    specialties: ["Trauma", "Heart Lab", "Neuro"],
    verified: "Live Verified",
    tone: "emerald",
    prepMin: 4,
    bay: "Trauma Suite 2",
    holdBadge: "8 ICU Ready",
    etaMin: 28,
    distKm: 14.5,
    phone: "022-2172-5555",
    address: "Eastern Express Highway, Thane West, Maharashtra 400601",
  },
];

export const STITCH_CASES: Record<CaseKey, StitchCase> = {
  cardiac: {
    key: "cardiac",
    title: "Cardiac Emergency",
    severity: "Critical",
    severityTone: "crimson",
    needSpec: "Heart Lab",
    origin: [72.8889, 19.0863],
    bypassed: "Rajawadi",
    bypassReason: "No ICU beds or cardiologist available.",
    bypassDist: "1.8 km",
    saves: "19 min",
    defaultHospital: "kem",
    hr: "118",
    spo2: "91%",
    unitId: "AMB-108",
    speed: "54 km/h",
    etaClock: "14:36",
    instruction: "Keep left onto Eastern Express Hwy",
    stepDist: "In 1.2 km",
  },
  trauma: {
    key: "trauma",
    title: "Road Trauma",
    severity: "Urgent",
    severityTone: "amber",
    needSpec: "Trauma",
    origin: [72.8997, 19.0623],
    bypassed: "Rajawadi",
    bypassReason: "Zero open trauma ICU bays right now.",
    bypassDist: "2.1 km",
    saves: "14 min",
    defaultHospital: "sion",
    hr: "104",
    spo2: "96%",
    unitId: "AMB-204",
    speed: "58 km/h",
    etaClock: "14:41",
    instruction: "Merge onto Sion-Panvel Corridor",
    stepDist: "In 0.9 km",
  },
  stroke: {
    key: "stroke",
    title: "Suspected Stroke",
    severity: "Critical",
    severityTone: "crimson",
    needSpec: "Stroke Unit",
    origin: [72.8415, 19.081],
    bypassed: "Cooper ER",
    bypassReason: "CT scanner offline for maintenance.",
    bypassDist: "1.9 km",
    saves: "16 min",
    defaultHospital: "nanavati",
    hr: "88",
    spo2: "97%",
    unitId: "AMB-089",
    speed: "49 km/h",
    etaClock: "14:46",
    instruction: "Continue straight on S.V. Road",
    stepDist: "In 1.5 km",
  },
  multitrauma: {
    key: "multitrauma",
    title: "Multi-Trauma",
    severity: "Critical",
    severityTone: "crimson",
    needSpec: "Trauma",
    origin: [72.956, 19.1726],
    bypassed: "Mulund General",
    bypassReason: "No neuro-trauma surgeon on call.",
    bypassDist: "1.5 km",
    saves: "17 min",
    defaultHospital: "jupiter",
    hr: "126",
    spo2: "89%",
    unitId: "AMB-312",
    speed: "61 km/h",
    etaClock: "14:52",
    instruction: "Keep right onto Eastern Express Hwy",
    stepDist: "In 2.0 km",
  },
};

export const STITCH_CINEMA_HOSPITALS: Array<StitchCinemaHospital> = [
  {
    id: "kem",
    cityPackId: "kem-parel",
    code: "01",
    shortName: "KEM",
    title: "KEM HOSPITAL",
    statusColor: "emerald",
    matchText: "Best Ready Match · 14 min away",
    areaText: "Parel, Mumbai · BMC Public",
    holdPill: "3 ICU Open · Bed Held",
    freshText: "Verified 2m ago",
    freshColor: "emerald",
    icuFree: 3,
    icuTotal: 25,
    vent: "4",
    beds: "1,800+",
    capabilities: [
      "24/7 Heart Lab",
      "Cardiologist On Duty",
      "Blood Bank (O−, A+)",
      "Trauma CT Ready",
    ],
    routePill: "Avoiding Hindmata Flood",
    eta: "14 min",
    distance: "6.8 km · Flood-safe",
    compare: "Saves ~19 min vs. closest hospital Rajawadi · 0 ICU",
    address: "Acharya Donde Marg, Parel, Mumbai 400012 · BMC Ward F/South",
    phone: "022-2410-7000",
    bay: "Cath Bay 2 · Ready",
    photo: getHospitalImage("kem-parel"),
    tags: ["icu", "heart", "trauma", "public"],
  },
  {
    id: "sion",
    cityPackId: "ltmg-sion",
    code: "02",
    shortName: "Sion",
    title: "SION HOSPITAL",
    statusColor: "amber",
    matchText: "Backup #2 · 19 min away",
    areaText: "Sion, Mumbai · BMC Public",
    holdPill: "2 ICU Open · Standby",
    freshText: "Updated 12m ago",
    freshColor: "amber",
    icuFree: 2,
    icuTotal: 18,
    vent: "3",
    beds: "1,416",
    capabilities: [
      "Level-1 Trauma Center",
      "Neurosurgery Ready",
      "24/7 Blood Bank",
      "CT Scanner Ready",
    ],
    routePill: "Clear via EEH",
    eta: "19 min",
    distance: "5.4 km · Eastern Express Hwy",
    compare: "Reliable backup if Parel approaches capacity",
    address:
      "Dr. Babasaheb Ambedkar Road, Sion, Mumbai 400022 · BMC Ward F/North",
    phone: "022-2407-6381",
    bay: "Trauma Bay 1 · Ready",
    photo: getHospitalImage("ltmg-sion"),
    tags: ["icu", "trauma", "public"],
  },
  {
    id: "lilavati",
    cityPackId: "lilavati-bandra",
    code: "03",
    shortName: "Lilavati",
    title: "LILAVATI HOSPITAL",
    statusColor: "emerald",
    matchText: "Backup #3 · 24 min away",
    areaText: "Bandra West, Mumbai · Private",
    holdPill: "4 ICU Open · Ready",
    freshText: "Verified 4m ago",
    freshColor: "emerald",
    icuFree: 4,
    icuTotal: 22,
    vent: "5",
    beds: "323",
    capabilities: [
      "24/7 Heart Lab",
      "Stroke Unit Ready",
      "Neurosurgery Team",
      "Blood Bank (O−, AB+)",
    ],
    routePill: "Bandra Link",
    eta: "24 min",
    distance: "9.2 km · Bandra Link",
    compare: "Strong stroke & cardiac option despite Western Express traffic",
    address:
      "A-791 Bandra Reclamation, Bandra West, Mumbai 400050 · Ward H/West",
    phone: "022-6931-8063",
    bay: "Cardiac ER · Standby",
    photo: getHospitalImage("lilavati-bandra"),
    tags: ["icu", "heart", "stroke", "private"],
  },
  {
    id: "saifee",
    cityPackId: "saifee-charni-road",
    code: "04",
    shortName: "Saifee",
    title: "SAIFEE HOSPITAL",
    statusColor: "emerald",
    matchText: "Ready · 22 min away",
    areaText: "Charni Road, Mumbai · Private",
    holdPill: "5 ICU Open · Ready",
    freshText: "Verified 5m ago",
    freshColor: "emerald",
    icuFree: 5,
    icuTotal: 20,
    vent: "6",
    beds: "250+",
    capabilities: [
      "24/7 Heart Lab",
      "Cardiac ICU Ready",
      "Neurology On Call",
      "Blood Bank Ready",
    ],
    routePill: "Coastal Clear",
    eta: "22 min",
    distance: "10.6 km · Coastal Road",
    compare: "Fast coastal access with 5 open cardiac ICU beds",
    address:
      "15/17 Maharshi Karve Marg, Opp. Charni Road Station, Mumbai 400004",
    phone: "022-6757-0111",
    bay: "ER Bay 3 · Ready",
    photo: getHospitalImage("saifee-charni-road"),
    tags: ["icu", "heart", "private"],
  },
  {
    id: "nanavati",
    cityPackId: "nanavati-max-vile-parle",
    code: "05",
    shortName: "Nanavati",
    title: "NANAVATI MAX",
    statusColor: "emerald",
    matchText: "Ready · 27 min away",
    areaText: "Vile Parle West, Mumbai · Private",
    holdPill: "7 ICU Open · Ready",
    freshText: "Verified 3m ago",
    freshColor: "emerald",
    icuFree: 7,
    icuTotal: 24,
    vent: "8",
    beds: "350+",
    capabilities: [
      "Heart & Vascular",
      "Stroke Center",
      "Trauma Bay Open",
      "Blood Bank Ready",
    ],
    routePill: "Western Suburbs",
    eta: "27 min",
    distance: "11.4 km · S.V. Road",
    compare: "Highest open ICU headroom for multi-trauma cases",
    address: "S.V. Road, Vile Parle West, Mumbai 400056 · Ward K/West",
    phone: "022-6134-7777",
    bay: "Heart Bay 1 · Ready",
    photo: getHospitalImage("nanavati-max-vile-parle"),
    tags: ["icu", "heart", "trauma", "stroke", "private"],
  },
  {
    id: "rajawadi",
    cityPackId: "rajawadi-ghatkopar",
    code: "06",
    shortName: "Rajawadi · 0 ICU",
    title: "RAJAWADI HOSPITAL",
    statusColor: "crimson",
    matchText: "Nearest Bypassed · 6 min drive (1.8 km)",
    areaText: "Ghatkopar East, Mumbai · BMC Public",
    holdPill: "0 ICU · Full — Skipped",
    freshText: "Verified 1m ago",
    freshColor: "emerald",
    icuFree: 0,
    icuTotal: 12,
    vent: "0",
    beds: "596",
    capabilities: [
      "Trauma Ward Open",
      "No Cardiologist",
      "0 Open ICU Beds",
      "General ER Only",
    ],
    routePill: "Bypassed for Cardiac",
    eta: "6 min",
    distance: "1.8 km · Ghatkopar",
    compare: "Skipping saves ~19 min vs. secondary transfer later",
    address: "Rajawadi Road, Ghatkopar East, Mumbai 400077 · Ward N",
    phone: "022-2102-4150",
    bay: "No Cardiac ICU",
    photo: getHospitalImage("rajawadi-ghatkopar"),
    tags: ["trauma", "public"],
  },
];

export const STITCH_ER_HOSPITALS: Record<
  string,
  { name: string; short: string; icu: number }
> = {
  kem: { name: "KEM Hospital, Parel", short: "KEM", icu: 3 },
  sion: { name: "LTMG Sion Hospital", short: "Sion", icu: 2 },
  lilavati: { name: "Lilavati Hospital", short: "Lilavati", icu: 4 },
};

export const STITCH_ER_CASES: Array<StitchErCase> = [
  {
    id: "amb108",
    code: "01",
    dockLabel: "AMB-108 · Cardiac · 14m",
    dotColor: "vermilion",
    secondsLeft: 14 * 60 + 8,
    caseLabel: "Cardiac Emergency · Critical",
    unitRoute: "Ambulance 108 via Eastern Express Hwy",
    bayPill: "Cath Bay 2 · ICU Held",
    unitId: "AMB-108",
    distance: "6.8 km away · Avoiding Hindmata Flood",
    patientSummary: "Male, ~58 yrs",
    complaint: "Severe Chest Pain · Started 28m ago",
    given: [
      "Aspirin 300mg given",
      "Oxygen 4L / min",
      "IV Line Open",
      "No Known Allergies",
    ],
    transcript:
      '"Conscious, oxygen dipping, clear of Hindmata flood — approaching Cath Bay 2."',
    hr: "118",
    spo2: "91%",
    spo2Warn: true,
    bp: "92/60",
    bayTitle: "Cath Bay 2 · Team Prep",
    prep: [
      { label: "Cardiologist On Standby", ready: true },
      { label: "Cath Team Scrubbing", ready: true },
      { label: "O− Blood Cross-Match", ready: false },
      { label: "Ventilator at Bedside", ready: false },
    ],
    redirectLabel: "Redirect to Sion (19m)",
    redirectTarget: "LTMG Sion",
    photo: getErSlotImage("amb108"),
  },
  {
    id: "amb204",
    code: "02",
    dockLabel: "AMB-204 · Road Trauma · 21m",
    dotColor: "amber",
    secondsLeft: 21 * 60 + 34,
    caseLabel: "Road Trauma · Urgent",
    unitRoute: "Ambulance 204 via Sion-Panvel Corridor",
    bayPill: "Trauma Bay 1 · Bed Held",
    unitId: "AMB-204",
    distance: "9.1 km away · Clear corridor",
    patientSummary: "Male, ~31 yrs",
    complaint: "Two-Wheeler Collision · Started 19m ago",
    given: ["Neck Collar", "Bleeding Controlled", "IV Fluids", "Leg Splint"],
    transcript:
      '"Alert and oriented, right leg stabilized, approaching Sion flyover."',
    hr: "104",
    spo2: "96%",
    spo2Warn: false,
    bp: "108/70",
    bayTitle: "Trauma Bay 1 · Team Prep",
    prep: [
      { label: "Trauma Surgeon Ready", ready: true },
      { label: "Portable X-Ray Ready", ready: true },
      { label: "Ortho Team Paged", ready: true },
      { label: "Blood Bank Notified", ready: false },
    ],
    redirectLabel: "Redirect to Sion (15m)",
    redirectTarget: "LTMG Sion",
    photo: getErSlotImage("amb204"),
  },
  {
    id: "amb089",
    code: "03",
    dockLabel: "AMB-089 · Stroke · 28m",
    dotColor: "emerald",
    secondsLeft: 28 * 60 + 12,
    caseLabel: "Suspected Stroke · Critical",
    unitRoute: "Ambulance 089 via Western Express Hwy",
    bayPill: "Stroke CT Bay · Reserved",
    unitId: "AMB-089",
    distance: "11.4 km away · Clear corridor",
    patientSummary: "Female, ~64 yrs",
    complaint: "Slurred Speech & Weakness · Started 24m ago",
    given: [
      "Glucose Checked",
      "Head Elevated 30°",
      "IV Line Open",
      "BP Monitored",
    ],
    transcript:
      '"Onset under 30 minutes, candidate for urgent CT scan on arrival."',
    hr: "88",
    spo2: "97%",
    spo2Warn: false,
    bp: "162/94",
    bayTitle: "Stroke CT Bay · Team Prep",
    prep: [
      { label: "Neurologist On Standby", ready: true },
      { label: "CT Scanner Warm", ready: true },
      { label: "Thrombolysis Kit Ready", ready: true },
      { label: "Stroke Nurse Assigned", ready: false },
    ],
    redirectLabel: "Redirect to Lilavati (16m)",
    redirectTarget: "Lilavati Stroke Unit",
    photo: getErSlotImage("amb089"),
  },
];

export const STITCH_ER_BAYS: Array<StitchErBay> = [
  {
    id: "cath2",
    name: "Cath Bay 2",
    unit: "AMB-108 (Cardiac)",
    status: "Preparing",
    team: "Dr. Deshmukh · Nurse Priya",
    tone: "vermilion",
  },
  {
    id: "trauma1",
    name: "Trauma Bay 1",
    unit: "AMB-204 (Standby)",
    status: "Ready",
    team: "Dr. Kulkarni · Nurse Rohan",
    tone: "emerald",
  },
  {
    id: "stroke1",
    name: "Stroke CT Bay",
    unit: "AMB-089 (Reserved)",
    status: "Ready",
    team: "Dr. Nair · Nurse Meera",
    tone: "emerald",
  },
];

export const STITCH_CAPACITY: Array<StitchCapacityItem> = [
  { key: "cardiacIcu", label: "Cardiac ICU", count: 3 },
  { key: "generalIcu", label: "General ICU", count: 5 },
  { key: "ventilators", label: "Ventilators", count: 4 },
  { key: "bloodO", label: "Blood O− Units", count: 9 },
];

export const STITCH_INITIAL_BED_LOG: Array<StitchBedLogItem> = [
  { time: "14:22", text: "ICU bed held for AMB-108 (Cath Bay 2)" },
  { time: "14:18", text: "Cardiac ICU verified at 3 open by Nurse Priya" },
  { time: "14:11", text: "Pre-alert acknowledged for AMB-204 (Trauma Bay 1)" },
  { time: "13:58", text: "Blood bank O− inventory confirmed (9 units)" },
];

const SharedStateSchema = z.object({
  activeHospitalKey: z.string().optional(),
  activeHospitalId: z.string().optional(),
  preAlertSent: z.boolean().optional(),
  bedHeldHospital: z.string().optional(),
  icuFree: z.number().optional(),
  bedLog: z.array(z.object({ time: z.string(), text: z.string() })).optional(),
  updatedAt: z.number().optional(),
});
export type StitchSharedState = z.infer<typeof SharedStateSchema>;

const CZ_STATE_KEY = "corridorzero_state_v1";

export function loadStitchState(): StitchSharedState {
  try {
    const raw = globalThis.localStorage?.getItem(CZ_STATE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = SharedStateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

export function saveStitchState(patch: StitchSharedState): StitchSharedState {
  const next: StitchSharedState = {
    ...loadStitchState(),
    ...patch,
    updatedAt: Date.now(),
  };
  try {
    globalThis.localStorage?.setItem(CZ_STATE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors in private browsing or constrained environments.
  }
  return next;
}

export function formatMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = String(Math.floor(safe / 60)).padStart(2, "0");
  const s = String(safe % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function nowHhMm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes(),
  ).padStart(2, "0")}`;
}
