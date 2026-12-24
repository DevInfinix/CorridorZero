from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

# Verhoeff checksum tables for Aadhaar validation.
_VERHOEFF_D: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)

_EMAIL_RE = re.compile(
    r"(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9.-])"
)
_PAN_RE = re.compile(r"(?<![A-Za-z0-9])[A-Za-z]{5}\d{4}[A-Za-z](?![A-Za-z0-9])")
_AADHAAR_RE = re.compile(
    r"(?<![A-Za-z0-9_.:+-])(?:\d{4}[\s-]\d{4}[\s-]\d{4}|\d{12})(?![A-Za-z0-9_.:+-])"
)
_INDIAN_PHONE_RE = re.compile(
    r"(?<![A-Za-z0-9_.:-])(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?![A-Za-z0-9_.:-])"
)
_E164_PHONE_RE = re.compile(r"(?<![A-Za-z0-9_.:-])\+[1-9](?:[\s-]?\d){6,14}(?![A-Za-z0-9_.:-])")
_LABELED_NAME_RE = re.compile(
    r"\b(?:patient|pt)\s*\.?\s*name\s*[:=-]\s*[A-Za-z][A-Za-z .'-]{1,}"
    r"|\bfull\s+name\s*[:=]\s*[A-Za-z][A-Za-z .'-]{1,}",
    re.IGNORECASE,
)
_HONORIFIC_NAME_RE = re.compile(
    r"\b(?:Mr|Mrs|Ms|Shri|Smt|Kum)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b"
)

_ALWAYS_FORBIDDEN_NAME_KEYS = frozenset(
    {
        "patient_name",
        "patientname",
        "full_name",
        "fullname",
        "first_name",
        "last_name",
        "given_name",
        "family_name",
        "surname",
        "father_name",
        "mother_name",
        "spouse_name",
        "guardian_name",
        "attendant_name",
        "next_of_kin",
        "kin_name",
        "contact_name",
    }
)
_NON_PATIENT_NAME_PARENTS = frozenset(
    {
        "hospital",
        "hospitals",
        "facility",
        "city",
        "city_pack",
        "corridor",
        "corridors",
        "zone",
        "zones",
        "flood_zone",
        "pack",
        "provider",
        "service",
    }
)
_DIGITS_ONLY_RE = re.compile(r"\D+")


@dataclass(frozen=True, slots=True)
class PIIViolation:
    """Category and field path only; never stores the raw PII value."""

    category: str
    field_path: str

    def to_dict(self) -> dict[str, str]:
        return {"category": self.category, "field_path": self.field_path}


class PIIDetectedError(ValueError):
    def __init__(self, violations: list[PIIViolation]) -> None:
        self.violations = violations
        summary = ", ".join(f"{v.category} at {v.field_path}" for v in violations)
        super().__init__(f"Potential PII detected ({summary})")


def verhoeff_checksum(digits: str) -> bool:
    """Return True if a 12-digit numeric string passes the Verhoeff checksum."""
    if len(digits) != 12 or not digits.isdigit():
        return False
    checksum = 0
    for idx, ch in enumerate(reversed(digits)):
        checksum = _VERHOEFF_D[checksum][_VERHOEFF_P[idx % 8][int(ch)]]
    return checksum == 0


def _is_forbidden_name_key(key: str, parent_key: str | None) -> bool:
    normalized = key.strip().lower()
    if normalized in _ALWAYS_FORBIDDEN_NAME_KEYS:
        return True
    if normalized == "name":
        if parent_key is None:
            return True
        return parent_key.strip().lower() not in _NON_PATIENT_NAME_PARENTS
    return False


def _match_aadhaar(text: str, *, strict_checksum: bool) -> bool:
    for match in _AADHAAR_RE.finditer(text):
        digits = _DIGITS_ONLY_RE.sub("", match.group(0))
        if not strict_checksum or verhoeff_checksum(digits):
            return True
    return False


def _scan_string(
    text: str,
    field_path: str,
    violations: list[PIIViolation],
    *,
    strict_aadhaar_checksum: bool,
) -> None:
    if _EMAIL_RE.search(text):
        violations.append(PIIViolation(category="email", field_path=field_path))
    if _match_aadhaar(text, strict_checksum=strict_aadhaar_checksum):
        violations.append(PIIViolation(category="aadhaar", field_path=field_path))
    if _PAN_RE.search(text):
        violations.append(PIIViolation(category="pan", field_path=field_path))
    if _INDIAN_PHONE_RE.search(text) or _E164_PHONE_RE.search(text):
        violations.append(PIIViolation(category="phone_number", field_path=field_path))
    if _LABELED_NAME_RE.search(text) or _HONORIFIC_NAME_RE.search(text):
        violations.append(PIIViolation(category="patient_name", field_path=field_path))


def _walk_payload(
    value: Any,
    field_path: str,
    parent_key: str | None,
    violations: list[PIIViolation],
    *,
    strict_aadhaar_checksum: bool,
) -> None:
    if isinstance(value, str):
        _scan_string(
            value,
            field_path,
            violations,
            strict_aadhaar_checksum=strict_aadhaar_checksum,
        )
        return
    if isinstance(value, dict):
        for raw_key, item in value.items():
            key = str(raw_key)
            child_path = f"{field_path}.{key}"
            if _is_forbidden_name_key(key, parent_key) and isinstance(item, str) and item.strip():
                violations.append(PIIViolation(category="patient_name", field_path=child_path))
                continue
            _walk_payload(
                item,
                child_path,
                key,
                violations,
                strict_aadhaar_checksum=strict_aadhaar_checksum,
            )
        return
    if isinstance(value, list):
        for idx, item in enumerate(value):
            _walk_payload(
                item,
                f"{field_path}[{idx}]",
                parent_key,
                violations,
                strict_aadhaar_checksum=strict_aadhaar_checksum,
            )


def scan_for_pii(
    payload: Any,
    *,
    field_path: str = "$",
    strict_aadhaar_checksum: bool = False,
) -> list[PIIViolation]:
    """Scan nested JSON-like data and return violations without raw matched values."""
    violations: list[PIIViolation] = []
    _walk_payload(
        payload,
        field_path,
        None,
        violations,
        strict_aadhaar_checksum=strict_aadhaar_checksum,
    )
    return violations


def assert_no_pii(payload: Any, *, strict_aadhaar_checksum: bool = False) -> None:
    """Raise PIIDetectedError if any PII violations exist in payload."""
    violations = scan_for_pii(payload, strict_aadhaar_checksum=strict_aadhaar_checksum)
    if violations:
        raise PIIDetectedError(violations)


def scrub_pii(text: str) -> str:
    """Redact emails, Aadhaar IDs, PANs, phone numbers, and labeled names from free text."""
    scrubbed = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    scrubbed = _AADHAAR_RE.sub("[REDACTED_AADHAAR]", scrubbed)
    scrubbed = _PAN_RE.sub("[REDACTED_PAN]", scrubbed)
    scrubbed = _INDIAN_PHONE_RE.sub("[REDACTED_PHONE]", scrubbed)
    scrubbed = _E164_PHONE_RE.sub("[REDACTED_PHONE]", scrubbed)
    scrubbed = _LABELED_NAME_RE.sub("[REDACTED_NAME]", scrubbed)
    scrubbed = _HONORIFIC_NAME_RE.sub("[REDACTED_NAME]", scrubbed)
    return scrubbed
