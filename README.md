# Inngest CLI

Inspect, watch, and cancel [Inngest](https://inngest.com) function runs from the terminal. Requires Node.js 20 or later.

## Install and connect

```sh
npm install -g @steipete/inngest
inngest --version
inngest --help
```

Set `INNGEST_SIGNING_KEY` to the [signing key](https://app.inngest.com/env/production/manage/signing-key) for the environment. If the variable is missing, the CLI looks for a local `.env` file. Keep keys out of scripts and source control.

| Variable                  | Default                             |
| ------------------------- | ----------------------------------- |
| `INNGEST_API_URL`         | `https://api.inngest.com`           |
| `INNGEST_DEV_SERVER_URL`  | `http://localhost:8288`             |
| `INNGEST_DEV_SERVER_PORT` | `8288`, used when no dev URL is set |
| `INNGEST_ENV`             | No environment slug header          |

`list`, `status`, and `jobs` accept `--env prod` (default) or `--env dev`, `--dev-port`, and `--env-slug`. An explicit dev URL takes precedence over the port. **Watch and cancellation commands use the production URL and environment variables even when global environment flags are present.** Check your URL, signing key, and slug before cancelling.

```sh
inngest list --env dev --dev-port 8080
inngest list --env-slug branch/demo --limit 2 --format json
```

Omit optional filters to leave them unset. Empty or whitespace-only selectors, including `--env-slug` and `INNGEST_ENV`, are errors. For example, `cancel --after "$START" --if "$CONDITION"` stops before submitting a request if either value is blank.

## Find runs

`runs` is an alias for `list`. The default limit is 20. Use `--limit` for 1–100 results or `--all` to request pages of 100 while the client supplies a continuation cursor, with a safety limit of 1,000. The current event-based lookup can return a partial list. It does not expose a next cursor.

```sh
inngest list
inngest runs --limit 3 --format json | jq '.runs[].run_id'
inngest list --status Completed --details --format json
inngest list --hours 6 --function-name email --details
inngest list --function fixture --after 2024-01-01T00:00:00Z --before 2025-01-02T00:00:00Z --all
```

- `--status` accepts Queued, Running, Completed, Failed, or Cancelled. A status search without time bounds searches the last 24 hours.
- `--after` takes precedence over `--hours`. Both can be paired with `--before`. Bounds apply to event receipt times.
- `--function-name` matches part of the function name. `--function` accepts a function ID or partial name.
- `--cursor` starts from an event cursor. `--verbose` prints request and pagination diagnostics to standard output. Omit it when piping JSON.
- `--details` includes available input and output. Treat those values as sensitive.

## Inspect and watch

`status --run` and `jobs` accept full run IDs or suffixes from recent events. Prefer a full ID to avoid ambiguous matches. Use a full event ID with `--event`. The examples use synthetic IDs.

```sh
inngest status --run 01HWAVJ8ASQ5C3FXV32JS9DV9Q
inngest status --event 01HWAVEB858VPPX47Z65GR6P6R --format json
inngest jobs 01HWAVJ8ASQ5C3FXV32JS9DV9Q --format json | jq '.jobs[].step'
inngest watch --run 01HWAVJ8ASQ5C3FXV32JS9DV9Q
inngest watch --event 01HWAVEB858VPPX47Z65GR6P6R --interval 1 --timeout 1
```

Watch takes a full ID and prints terminal output. It polls every five seconds by default. Set `--interval` to 1–300 seconds and `--timeout` to 1–60 minutes. A slow lookup skips overlapping polls. Event watches refresh when run IDs or statuses change. A failed lookup prints one error and exits with status 1. Ctrl+C exits with 130.

## Cancel runs

Preview with `--dry-run`. The preview validates the request locally without counting matching runs. Without `--yes` the command prints a warning and exits. To submit a cancellation, replace `--dry-run` with `--yes`.

```sh
inngest cancel --run 01HWAVJ8ASQ5C3FXV32JS9DV9Q --dry-run
inngest cancel --app-id demo --function email --before 2024-01-02T00:00:00Z --dry-run --format json
inngest cancellation-status abc --format json
```

Single cancellation requires a full run ID. Bulk cancellation requires `--app-id`, `--function`, and a past UTC `--before` timestamp. Optional `--after` must precede it. Use `--if` to pass a CEL condition such as `'event.data.userId == "user_123"'`. A successful bulk response must include a cancellation ID. Use it in place of `abc` to check progress.

## Development

Use the pnpm version pinned in `package.json`. The smoke test starts a loopback HTTP server and needs no account.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test:smoke
```

See the [client and CLI notes](docs/spec.md) and [release process](RELEASING.md).

## License

MIT © Peter Steinberger
