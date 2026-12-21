# How the CLI reads Inngest data

[CLI usage and configuration](../README.md) covers the flags and supported environments. [src/cli.ts](../src/cli.ts) registers the commands. [src/index.ts](../src/index.ts) is the package's public entry point.

## HTTP requests

[InngestClient](../src/api/client.ts) uses Axios with a 30-second timeout, bearer authentication, and an optional `X-Inngest-Env` header. [Zod schemas](../src/api/types.ts) define the validated fields. The event listing returns raw records that the client inspects for run metadata.

| Operation                | Method and path              |
| ------------------------ | ---------------------------- |
| Find recent events       | `GET /v1/events`             |
| Look up a run            | `GET /v1/runs/{id}`          |
| Read event input         | `GET /v1/events/{id}`        |
| Read runs for an event   | `GET /v1/events/{id}/runs`   |
| Read jobs                | `GET /v1/runs/{id}/jobs`     |
| Cancel one run           | `DELETE /v1/runs/{id}`       |
| Submit bulk cancellation | `POST /v1/cancellations`     |
| Check cancellation       | `GET /v1/cancellations/{id}` |

## Run selection

The CLI recognizes full IDs as 26 uppercase Crockford Base32 characters. For a suffix lookup it requests up to 200 recent events and tries matching `data.run_id` values until a run resolves.

Listing also relies on `data.run_id`. Events without this field contribute no runs. The client deduplicates IDs, looks up each run and filters locally. A failed individual lookup is skipped. A status search requests 100 events per page and follows up to 20 additional metadata cursors with the original time bounds. The result is limited after filtering. The client currently returns no continuation metadata to the command.

For detailed output, list caches input from the nested event payload. Table output can also look up an event by ID when input is missing. JSON includes cached input or `null`. [Display helpers](../src/utils/display.ts) select the output fields explicitly.

## Watch lifecycle

[RunWatcher](../src/utils/polling.ts) performs the first lookup immediately, then schedules interval checks while active. Queued and running states keep a watch open, as does an empty event result. Timeouts are checked after a lookup. Stopping clears the timer and removes the SIGINT listener. Late responses from a stopped watch are ignored.
