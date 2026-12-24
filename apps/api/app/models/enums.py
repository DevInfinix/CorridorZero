from __future__ import annotations

from enum import StrEnum


class DataProvenanceEnum(StrEnum):
    VERIFIED_PUBLIC = "VERIFIED_PUBLIC"
    PARTNER_LIVE = "PARTNER_LIVE"
    SIMULATION = "SIMULATION"


class OperationalStateEnum(StrEnum):
    UNKNOWN_REQUIRES_LIVE_FEED = "unknown_requires_live_feed"
    STATIC_BASELINE_REQUIRES_LIVE_FEED = "static_baseline_requires_live_feed"
    LIVE_FEED = "live_feed"
    SIMULATION = "simulation"


class HospitalOwnershipEnum(StrEnum):
    PUBLIC = "public"
    PRIVATE = "private"
    TRUST = "trust"


class HospitalTierEnum(StrEnum):
    SECONDARY = "secondary"
    TERTIARY = "tertiary"
    QUATERNARY = "quaternary"


class HazardTypeEnum(StrEnum):
    WATERLOGGING = "waterlogging"
    COASTAL_SURGE = "coastal_surge"
    UNDERPASS_CLOSURE = "underpass_closure"


class FloodSeverityEnum(StrEnum):
    MODERATE = "moderate"
    HIGH = "high"
    CRITICAL = "critical"
    CLOSED = "closed"


class CorridorRoadClassEnum(StrEnum):
    ARTERIAL_HIGHWAY = "arterial_highway"
    BRIDGE_EXPRESSWAY = "bridge_expressway"
    COASTAL_EXPRESSWAY = "coastal_expressway"


class BedClassEnum(StrEnum):
    ICU_GENERAL = "ICU_GENERAL"
    ICU_CARDIAC = "ICU_CARDIAC"
    ICU_NEURO = "ICU_NEURO"
    ICU_PEDIATRIC = "ICU_PEDIATRIC"
    ICU_TRAUMA = "ICU_TRAUMA"
    BURNS_UNIT = "BURNS_UNIT"


class BedLockStateEnum(StrEnum):
    AVAILABLE = "AVAILABLE"
    SOFT_LOCKED = "SOFT_LOCKED"
    CONFIRMED = "CONFIRMED"
    RELEASED = "RELEASED"
    EXPIRED = "EXPIRED"


class ActorRoleEnum(StrEnum):
    PARAMEDIC = "PARAMEDIC"
    DISPATCHER = "DISPATCHER"
    REFERRING_DOCTOR = "REFERRING_DOCTOR"
    ER_DOCTOR = "ER_DOCTOR"
    SYSTEM = "SYSTEM"


class AcuityLevelEnum(StrEnum):
    ESI_1 = "ESI_1"
    ESI_2 = "ESI_2"
    ESI_3 = "ESI_3"
    ESI_4 = "ESI_4"


class AgeBandEnum(StrEnum):
    NEONATE = "NEONATE"
    PEDIATRIC = "PEDIATRIC"
    ADULT = "ADULT"
    GERIATRIC = "GERIATRIC"
    UNKNOWN = "UNKNOWN"


class TransferStatusEnum(StrEnum):
    TRIAGED = "TRIAGED"
    SOFT_LOCKED = "SOFT_LOCKED"
    EN_ROUTE = "EN_ROUTE"
    CONFIRMED = "CONFIRMED"
    HANDOVER_COMPLETE = "HANDOVER_COMPLETE"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class BayPrepStatusEnum(StrEnum):
    PENDING = "PENDING"
    PREPARING = "PREPARING"
    READY = "READY"


class ConfidenceTierEnum(StrEnum):
    LIVE = "LIVE"
    CACHED = "CACHED"
    FALLBACK = "FALLBACK"
    DEGRADED = "DEGRADED"
