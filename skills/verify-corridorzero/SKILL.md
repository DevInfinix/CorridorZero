# Verify CorridorZero

Run from the repository root before a web PR:

1. `bun run check` — lint, format, typecheck, unit/integration tests, API tests, and production build.
2. Start the built web output with a static server configured to serve `apps/web/dist` and honor `apps/web/public/_redirects` for SPA routes.
3. In headless Chrome, exercise `/` → `/route`, floods and traffic controls, voice text fallback, bed hold/redirect, `/hospitals`, `/er` tabs, and valid/invalid `/track/:token`.
4. At 1440×900 and 390×844, check console/page errors and horizontal overflow. Save screenshots outside the repository.
5. Confirm `apps/web/dist/_redirects` and `_headers` exist and that direct requests to client routes return the app shell.

Use only explicitly labeled simulation and verified City Pack data; never interpret simulation as live provider output. Record commands and observed failures in the review report; do not claim browser coverage unless Chrome actually ran the flow.
