from __future__ import annotations

import json
from typing import Any

from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.pii import scan_for_pii

_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH"})
_EXCLUDED_PATHS = frozenset({"/v1/auth/login"})


def _is_json_content_type(scope: Scope) -> bool:
    for raw_name, raw_value in scope.get("headers", ()):
        if raw_name.lower() == b"content-type":
            value = str(raw_value.decode("latin-1")).split(";", 1)[0].strip().lower()
            return value == "application/json"
    return False


class PIIScrubberMiddleware:
    """Reject mutating /v1/* JSON requests containing raw PII before route handling."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = str(scope.get("method", "")).upper()
        path = str(scope.get("path", ""))
        if (
            method not in _MUTATING_METHODS
            or not path.startswith("/v1/")
            or path in _EXCLUDED_PATHS
            or not _is_json_content_type(scope)
        ):
            await self.app(scope, receive, send)
            return

        body_parts: list[bytes] = []
        more_body = True
        while more_body:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body_parts.append(message.get("body", b""))
            more_body = bool(message.get("more_body", False))

        raw_body = b"".join(body_parts)
        if raw_body:
            try:
                parsed: Any = json.loads(raw_body)
            except (UnicodeDecodeError, json.JSONDecodeError):
                parsed = None
            if parsed is not None:
                violations = scan_for_pii(parsed)
                if violations:
                    response = JSONResponse(
                        status_code=422,
                        content={
                            "detail": (
                                "Request rejected: potential PII detected under DPDPA 2023 Sec 7(f)"
                            ),
                            "violations": [v.to_dict() for v in violations],
                        },
                    )
                    await response(scope, receive, send)
                    return

        replayed = False

        async def _replay_receive() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": raw_body, "more_body": False}
            return await receive()

        await self.app(scope, _replay_receive, send)
