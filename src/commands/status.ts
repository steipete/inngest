import { scopeValue } from "../utils/arguments.js";
import { Command } from "commander";
import { commandClient } from "../utils/command-client.js";
import { validateEventId } from "../utils/config.js";
import {
  displayError,
  displayRunDetails,
  displayRunsTable,
  outputJSON,
  prepareRunDetailsForJSON,
  prepareRunsForJSON,
} from "../utils/display.js";
import { ensureRun } from "../utils/run-helpers.js";

export function createStatusCommand(): Command {
  return new Command("status")
    .description("Get the status of runs")
    .option(
      "-r, --run <runId>",
      "Get status for a specific run ID (full or partial ID supported)",
      scopeValue,
    )
    .option("-e, --event <eventId>", "Get status for all runs of a specific event", scopeValue)
    .option("--format <format>", "Output format: table or json (default: table)", "table")
    .action(async (options, command) => {
      try {
        const client = commandClient(command);

        if (!options.run && !options.event) {
          throw new Error("Either --run or --event must be specified");
        }

        if (options.run && options.event) {
          throw new Error("Cannot specify both --run and --event");
        }

        if (options.run) {
          const run = await ensureRun(client, options.run);

          if (options.format === "json") {
            const inputData = client.getInputDataForRun(run.run_id);
            outputJSON(prepareRunDetailsForJSON(run, inputData));
          } else {
            await displayRunDetails(run, client);
          }
        }

        if (options.event) {
          if (!validateEventId(options.event)) {
            throw new Error("Invalid event ID format");
          }

          const runs = await client.getEventRuns(options.event);
          if (options.format === "json") {
            outputJSON({
              event_id: options.event,
              runs: prepareRunsForJSON(runs),
              total: runs.length,
            });
          } else {
            displayRunsTable(runs);
          }
        }
      } catch (error) {
        displayError(error as Error);
        process.exit(1);
      }
    });
}
