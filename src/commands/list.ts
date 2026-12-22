import { scopeValue } from "../utils/arguments.js";
import { Command, InvalidArgumentError } from "commander";
import { commandClient } from "../utils/command-client.js";
import {
  displayError,
  displayInfo,
  displayRunDetails,
  displayRunsTable,
  outputJSON,
  prepareRunDetailsForJSON,
  prepareRunsForJSON,
} from "../utils/display.js";
import { collectRuns } from "../utils/run-collection.js";

export function createListCommand(): Command {
  return new Command("list")
    .aliases(["runs"])
    .description("List runs with optional filtering")
    .option(
      "-s, --status <status>",
      "Filter by status. Available: Queued, Running, Completed, Failed, Cancelled",
      (value) => {
        if (!value || value.trim() === "") {
          throw new InvalidArgumentError(
            "Status value is required. Available statuses: Queued, Running, Completed, Failed, Cancelled",
          );
        }

        const validStatuses = ["Running", "Queued", "Completed", "Failed", "Cancelled"];
        const normalizedStatus = value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();

        if (!validStatuses.includes(normalizedStatus)) {
          throw new InvalidArgumentError(
            `Invalid status "${value}". Available statuses: ${validStatuses.join(", ")}`,
          );
        }

        return normalizedStatus;
      },
    )
    .option(
      "-f, --function <functionId>",
      "Filter by function ID or function name (supports partial matches)",
      scopeValue,
    )
    .option(
      "-n, --function-name <name>",
      'Filter by function name (partial match, e.g., "embeddings/reconcile")',
      scopeValue,
    )
    .option(
      "--after <timestamp>",
      "Show runs started after this timestamp (ISO 8601 format)",
      scopeValue,
    )
    .option(
      "--before <timestamp>",
      "Show runs started before this timestamp (ISO 8601 format)",
      scopeValue,
    )
    .option(
      "--hours <hours>",
      "Show runs from the last N hours (default: 24 when filtering by status)",
      (value) => {
        const num = parseInt(value, 10);
        if (Number.isNaN(num) || num <= 0) {
          throw new InvalidArgumentError("Hours must be a positive number");
        }
        return num;
      },
    )
    .option(
      "-l, --limit <number>",
      "Limit number of results (default: 20)",
      (value) => {
        const num = parseInt(value, 10);
        if (Number.isNaN(num) || num <= 0 || num > 100) {
          throw new InvalidArgumentError("Limit must be a number between 1 and 100");
        }
        return num;
      },
      20,
    )
    .option("--cursor <cursor>", "Pagination cursor for next page", scopeValue)
    .option("--all", "Fetch all results (ignores limit, may take time)")
    .option("--details", "Show full details for each run instead of table format")
    .option("-v, --verbose", "Show detailed debug information during execution")
    .option("--format <format>", "Output format: table or json (default: table)", "table")
    .action(async (options, command) => {
      try {
        const client = commandClient(command, options.verbose);
        const functionFilter = options.function || options.functionName;
        const json = options.format === "json";
        if (!json) {
          const envIndicator = command.parent?.opts().env === "dev" ? " [DEV]" : "";
          displayInfo(
            `Fetching runs${options.status ? ` with status: ${options.status}` : ""}${functionFilter ? ` for function: ${functionFilter}` : ""}${envIndicator}...`,
          );
        }

        const { runs, nextCursor } = await collectRuns(
          client,
          {
            limit: options.limit,
            ...(options.status && { status: options.status }),
            ...(functionFilter && { function_id: functionFilter }),
            ...(options.cursor && { cursor: options.cursor }),
            ...(options.after && { after: options.after }),
            ...(options.before && { before: options.before }),
            ...(options.hours && { hours: options.hours }),
          },
          Boolean(options.all),
          json ? undefined : displayInfo,
        );

        if (json) {
          outputJSON({
            runs: options.details
              ? runs.map((run) =>
                  prepareRunDetailsForJSON(run, client.getInputDataForRun(run.run_id)),
                )
              : prepareRunsForJSON(runs),
            total: runs.length,
            has_more: nextCursor !== null,
            next_cursor: nextCursor,
          });
          return;
        }

        if (options.details) {
          for (const [i, run] of runs.entries()) {
            if (i > 0) console.log("\n");
            await displayRunDetails(run, client);
          }
        } else {
          displayRunsTable(runs);
        }

        if (!options.all && nextCursor) {
          console.log("");
          displayInfo(`Use --cursor ${nextCursor} to get next page`);
        }
        displayInfo(`Total: ${runs.length} run(s)`);
      } catch (error) {
        displayError(error as Error);
        process.exit(1);
      }
    });
}
