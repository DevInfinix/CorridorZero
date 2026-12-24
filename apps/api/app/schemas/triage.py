from __future__ import annotations

import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, Field

from app.schemas.city_pack import HospitalSpecialty
from app.schemas.geo import GeoJsonPoint, StrictModel

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
_INDIAN_MOBILE_RE = re.compile(r"(?:\+91[\s-]?)?[6-9]\d{9}\b")


def contains_disallowed_pii(value: str) -> bool:
    return bool(
        _EMAIL_RE.search(value) or _AADHAAR_RE.search(value) or _INDIAN_MOBILE_RE.search(value)
    )


def _reject_raw_pii(value: str) -> str:
    if contains_disallowed_pii(value):
        raise ValueError(
            "Text must not contain raw PII (email, phone number, or Aadhaar-like 12-digit sequence)"
        )
    return value


AcuityLevel = Literal["ESI_1", "ESI_2", "ESI_3", "ESI_4"]
AgeBand = Literal["NEONATE", "PEDIATRIC", "ADULT", "GERIATRIC", "UNKNOWN"]
ScrubbedText = Annotated[str, Field(min_length=1, max_length=500), AfterValidator(_reject_raw_pii)]


class TriageRequest(StrictModel):
    """DPDPA 2023 Sec 7(f)-compliant triage request. Extra PII fields are rejected."""

    transfer_id: str = Field(min_length=1, max_length=64)
    city_id: str = Field(min_length=1, max_length=64)
    acuity: AcuityLevel
    age_band: AgeBand = "UNKNOWN"
    required_capabilities: list[HospitalSpecialty] = Field(min_length=1)
    chief_complaint: ScrubbedText
    origin: GeoJsonPoint
    ambulance_unit_id: str | None = Field(default=None, min_length=1, max_length=64)
    requested_at: datetime
