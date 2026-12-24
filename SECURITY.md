# Security Policy

CorridorZero handles time-critical emergency transfer workflows. We treat security reports, privacy safeguards, and data integrity as release blockers.

## Supported Versions

Only the latest code on `main` and the active production deployments (`corridorzero.thesamstudios.in` and `api.corridorzero.thesamstudios.in`) receive security fixes.

## Reporting a Vulnerability

Do **not** open a public GitHub issue for suspected security or privacy vulnerabilities.

Report issues privately through GitHub Security Advisories on [`DevInfinix/CorridorZero`](https://github.com/DevInfinix/CorridorZero/security/advisories/new). Include:

- Affected component, endpoint, or file path
- Steps or minimal payload to reproduce the issue
- Potential impact (data exposure, lock bypass, auth escalation, denial of service)
- Any suggested fix or mitigation

We aim to acknowledge reports within 48 hours and share a remediation plan once the issue is reproduced.

## Privacy Posture (DPDPA 2023 Section 7(f))

CorridorZero minimizes personal data under India's Digital Personal Data Protection Act, 2023, Section 7(f) (medical emergencies):

- **No raw direct identifiers:** The platform does not persist raw patient names, phone numbers, home addresses, or Aadhaar numbers.
- **Regex PII scrubbing:** Free-text transfer notes run through a deterministic server-side regex scrubber before database persistence, SSE fan-out, or optional Gemini structuring calls.
- **15-minute post-handover expiry:** Transient transfer records are scheduled for purge 15 minutes after the receiving ER marks handover complete (`handover_at + 15 minutes`).
- **Append-only audit logs:** Bed lock transitions (`bed_lock_events`) and privileged API actions (`audit_logs`) write to append-only tables with scrubbed metadata and no `UPDATE` or `DELETE` grants for the application role.

## Operational Controls

- **Secrets management:** Never commit `.env` files, API keys, private keys, or Neon connection strings. Document variable names only in `.env.example`.
- **Edge telemetry integrity:** Planned ESP32-S3 ambulance telemetry payloads require per-device HMAC-SHA256 signatures and monotonic sequence numbers to reject replay attacks.
- **Quota and abuse protection:** All third-party routing, weather, and AI requests pass through centralized rate limits, caching, and circuit breakers (`apps/api/app/core/cache.py` and `apps/api/app/core/quota.py`).
- **Concurrency safety:** ICU bed reservations use transactional `SELECT ... FOR UPDATE` row locks so concurrent requests cannot double-book capacity.
