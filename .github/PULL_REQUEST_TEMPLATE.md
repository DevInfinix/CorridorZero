## Summary

Describe what changed and why.

## Linked Issue

Closes #

## Verification

- [ ] `bun run check` passed (Oxlint, Biome, Ruff, TypeScript, Mypy, Vitest, pytest, and Vite build)
- [ ] Targeted tests added or updated for new logic and fallback paths
- [ ] Runtime or browser check completed (required for UI or routing changes)

## Living Docs and Environment

- [ ] Updated affected files in `docs/` (`docs/architecture.md`, `docs/design.md`, `docs/ops-and-roadmap.md`) or N/A
- [ ] Updated `.env.example` for any added or renamed environment variables or N/A

## Privacy, Safety, and Repository Hygiene

- [ ] No raw patient names, phone numbers, or Aadhaar numbers are persisted (DPDPA 2023 Sec 7(f))
- [ ] Free-text inputs pass through PII scrubbing before storage or external model calls (or N/A)
- [ ] Simulated or static City Pack data is labeled explicitly (or N/A)
- [ ] No files under `/assets/`, credentials, or `.env` files are included
- [ ] Commits follow Conventional Commits and contain zero prohibited attribution trailers

## UI and Accessibility (Web PRs)

- [ ] Token-compliant colors, typography, and spacing from `docs/design.md` (or N/A)
- [ ] WCAG AA contrast, visible `focus-visible` states, and keyboard navigation verified
- [ ] Touch targets meet `44x44px` minimum and layouts respect `prefers-reduced-motion`
- [ ] Empty, loading, and error states present; mobile viewport reflows without horizontal overflow
- [ ] 1-tap `Choose another hospital` override remains reachable where a facility is recommended
