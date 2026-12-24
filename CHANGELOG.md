# Changelog

All notable changes to CorridorZero are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases use Semantic Versioning once production tagging begins.

## [Unreleased]

### Added

- Root [`AGENTS.md`](AGENTS.md) with repository rules, 22-skill registry, 8-phase execution order, OmniRoute model-selection permission gate, and core invariants.
- Architecture specification in [`docs/architecture.md`](docs/architecture.md) covering the 4-zone system design, PostGIS schema outline, TTDC scoring, ACID ICU bed soft-lock FSM, SSE contract, caching/singleflight/quota guard, offline tunnel FSM, ESP32-S3 telemetry contract, and DPDPA 2023 Sec 7(f) privacy controls.
- Design system guide in [`docs/design.md`](docs/design.md) defining `:root` visual tokens, typography, minimal split-screen `/` spec, Milestone M1 Stitch reference pointer, UI skill pipeline, and accessibility floor rules.
- Operations and roadmap guide in [`docs/ops-and-roadmap.md`](docs/ops-and-roadmap.md) covering Milestones M0 through M4, Orca worktree topology, GitHub Projects v2 workflow, MCP conventions, and approved OmniRoute model matrix.
- Repository governance files: [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), and [`README.md`](README.md).
- Baseline `.editorconfig`, `.gitignore`, and PolyForm Noncommercial 1.0.0 [`LICENSE`](LICENSE).
