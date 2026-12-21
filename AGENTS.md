# Working on Inngest CLI

Read [usage](README.md), [API and watch behavior](docs/spec.md) and [release instructions](RELEASING.md). The package is `@steipete/inngest`. The binary runs `dist/cli.js`.

## Build and verify

- Use the pinned pnpm and a current Node.js 20, 22, 24 or 26 patch. Keep support for Node 20.
- Run `pnpm install --frozen-lockfile`, then `pnpm check` (Oxfmt, Oxlint, TypeScript, Vitest) and `pnpm test:smoke` (built CLI against a synthetic loopback API).
- Use `pnpm build` before exercising the binary or running focused CLI tests. `pnpm dev` watches TypeScript changes. `pnpm test:coverage` runs Vitest with V8 coverage.
- Keep npm updates at least three days old. Match Dependabot's cooldown and pnpm's `minimumReleaseAge: 4320` in both manifest and lockfile. Preserve Vite and esbuild overrides and the security floor tests.

## Changes

- Keep Commander flags, README examples and CLI tests aligned. Test commands through their parsers in `src/__tests__/commands.test.ts`.
- For API changes, check Zod validation, table and JSON output, and error paths. Keep `src/index.ts` exports compatible.
- Document user-visible changes under Unreleased in `CHANGELOG.md`. Publication uses the signed-tag workflow and npm trusted publishing.
