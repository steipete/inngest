# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Update Oxfmt and Oxlint while keeping the Node.js 20 minimum and the Vite and esbuild overrides. Thanks @dependabot (#51).

## [0.10.9] - 2026-12-22

**Highlights:** An empty `--run` could select bulk cancellation, and an empty `--after` or `--if` could drop the intended restriction. The CLI now rejects these values before sending a request (#49).

### Fixed

- Reject missing and blank selectors before lookups or cancellations, including empty run IDs, time bounds, conditions and environment slugs.
- Exit successfully without error output for `inngest help` and `inngest help --help`.

### Verification

[npm 0.10.9](https://www.npmjs.com/package/@steipete/inngest/v/0.10.9) · [Registry tarball](https://registry.npmjs.org/@steipete/inngest/-/inngest-0.10.9.tgz) · [Integrity and provenance metadata](https://registry.npmjs.org/@steipete/inngest/0.10.9) · [Release checksums](https://github.com/steipete/inngest/releases/download/v0.10.9/SHA256SUMS) · [Source CI](https://github.com/steipete/inngest/actions/runs/51168406437) · [Publication workflow](https://github.com/steipete/inngest/actions/workflows/release.yml)

## [0.10.8] - 2026-12-21

**Highlights:** Event watches now show status changes even when the run count stays the same. Failed lookups exit with status 1, bulk cancellations require a real ID, and the coverage tools include a security fix for semver.

### Fixed

- Skip overlapping watch requests, ignore late responses after stopping, and refresh event details when a run changes status.
- Exit watches with status 1 when an initial or later lookup fails, printing the error once. Thanks @SebTardif (#41).
- Reject successful bulk-cancellation responses that omit the cancellation ID instead of reporting a fabricated ID. Thanks @SebTardif (#40).

### Changed

- Remove the unused Ora dependency, update the build and test tools, and patch semver in the coverage toolchain. Thanks @dependabot (#44).
- Refresh Axios, Vite, Oxfmt, Oxlint and setup-node after the three-day cooldown, retaining Node.js 20 support. Thanks @dependabot (#42, #43).
- Refresh Node.js type definitions, Oxfmt, and Oxlint after the three-day cooldown while retaining Node.js 20 support and patched dependency overrides. Thanks @dependabot.
- Refresh Axios, dotenv, Oxfmt, Oxlint, and compatible development-tool dependencies after the three-day cooldown while preserving Node.js 20 support and security overrides. Thanks @dependabot. (#37)

### Verification

[npm 0.10.8](https://www.npmjs.com/package/@steipete/inngest/v/0.10.8) · [Registry tarball](https://registry.npmjs.org/@steipete/inngest/-/inngest-0.10.8.tgz) · [Integrity and provenance metadata](https://registry.npmjs.org/@steipete/inngest/0.10.8) · [Release checksums](https://github.com/steipete/inngest/releases/download/v0.10.8/SHA256SUMS) · [Source CI](https://github.com/steipete/inngest/actions/runs/50784517393) · [Publication workflow](https://github.com/steipete/inngest/actions/workflows/release.yml)

## [0.10.7] - 2026-11-15

**Highlights:** Keep status searches within the requested time window, validate bulk-cancellation bounds, and exit active watches cleanly on Ctrl+C.

### Fixed

- Preserve both list time bounds and the requested window across status-search pages; default unbounded status searches to 24 hours. Thanks @SebTardif.
- Require valid past bulk-cancellation bounds before requests or dry-run output. Thanks @SebTardif.
- Scope Ctrl+C handling to active watches and exit with status 130. Thanks @SebTardif.

### Changed

- Refresh mature HTTP, dotenv, formatting, lint, and CI dependencies while retaining Node.js 20 support. Thanks @dependabot.

### Verification

[npm 0.10.7](https://www.npmjs.com/package/@steipete/inngest/v/0.10.7) · [Registry tarball](https://registry.npmjs.org/@steipete/inngest/-/inngest-0.10.7.tgz) · [Integrity and provenance metadata](https://registry.npmjs.org/@steipete/inngest/0.10.7) · [Release checksums](https://github.com/steipete/inngest/releases/download/v0.10.7/SHA256SUMS) · [Source CI](https://github.com/steipete/inngest/actions/runs/43576491418) · [Publication workflow](https://github.com/steipete/inngest/actions/workflows/release.yml)

## [0.10.6] - 2026-11-05

**Highlights:** Fix custom credential leakage across HTTP redirects with updated Axios and follow-redirects, while retaining Node.js 20 support.

### Changed

- Update Axios and follow-redirects to fix custom credential leakage across redirects, and refresh compatible lint tooling after the three-day cooldown while preserving Node.js 20 support. Thanks @dependabot. (#23)
- Refresh dotenv to 18.0.9 and Vite to 8.3.5 after the three-day release-age gate, retaining Node.js 20 support.

- Update Vitest, coverage, Oxfmt, and Oxlint after the three-day release-age gate, preserving Node.js 20 support and patched dependency floors.

### Verification

[npm 0.10.6](https://www.npmjs.com/package/@steipete/inngest/v/0.10.6) · [Registry tarball](https://registry.npmjs.org/@steipete/inngest/-/inngest-0.10.6.tgz) · [Integrity and provenance metadata](https://registry.npmjs.org/@steipete/inngest/0.10.6) · [Release checksums](https://github.com/steipete/inngest/releases/download/v0.10.6/SHA256SUMS) · [Publication CI](https://github.com/steipete/inngest/actions/runs/42081221326)

## [0.10.5] - 2026-10-20

**Highlights:** Keep CLI output free of dotenv startup messages and update dependencies to address the tinypool security vulnerability while retaining Node.js 20 support.

### Fixed

- Keep `--version` and other CLI output free of dotenv startup messages when no signing key is configured.
- Unblock dependency security updates by replacing Oxfmt's vulnerable tinypool pin and refreshing source-map-js; add weekly grouped dependency updates while preserving Node.js 20 support.
- Update dotenv to 18.0.8 for upstream parsing and type fixes while retaining quiet environment loading and Node.js 20 support.
- Align local dependency resolution with Dependabot's three-day release-age gate so recently published minimum versions cannot block unrelated updates.
- Update dotenv while preserving quiet `.env` loading and existing environment-variable precedence.

### Verification

[npm 0.10.5](https://www.npmjs.com/package/@steipete/inngest/v/0.10.5) · [Registry tarball](https://registry.npmjs.org/@steipete/inngest/-/inngest-0.10.5.tgz) · [Integrity and provenance metadata](https://registry.npmjs.org/@steipete/inngest/0.10.5) · [Release checksums](https://github.com/steipete/inngest/releases/download/v0.10.5/SHA256SUMS) · [Publication CI](https://github.com/steipete/inngest/actions/runs/39477775097)

## [0.10.4] - 2026-09-13

**Highlights:** Event watches stay active while runs are queued (thanks @devYRPauli), and the CLI now requires Node.js 20 or newer.

### Fixed

- Kept event watches active while runs are queued instead of reporting them complete before execution starts. Thanks @devYRPauli.

### Changed

- Updated the supported runtime to Node.js 20 or newer to match the CLI's runtime dependencies.
- Updated HTTP and validation dependencies, including upstream proxy-bypass and error-reporting fixes.
- Updated Node.js type definitions, Oxlint, and Oxfmt while retaining Node.js 20 support.
- Added a tag-triggered GitHub Release workflow that verifies the published npm archive and attaches it with a SHA-256 checksum.

## [0.10.3] - 2025-09-24

### Fixed

- Derived the CLI version from package metadata so `--version` reports the installed package version.

## [0.10.2] - 2025-09-24

### Changed

- Refactored run lookup and collection helpers, refined run collection typings, and expanded test coverage.

## [0.10.1] - 2025-09-24

### Added

- Support for `Queued` run statuses across validation, filtering, and display.

### Changed

- `list` command now accepts `Queued` in `--status` and colors queued runs cyan in table output.

## [0.10.0] - 2025-09-24

### Added

- Unit tests covering `RunWatcher` behaviour, including completion, timeout, error propagation, and event-run flows.
- Commander-level integration test to ensure the `list` command surfaces next-cursor hints when more runs are available.

### Changed

- `list` command pagination now preserves API cursors, reports availability consistently in both table and JSON output, and replaces the broken cursor hint.
