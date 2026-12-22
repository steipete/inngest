import { scopeValue } from "../utils/arguments.js";
import { Command } from "commander";
import { commandClient } from "../utils/command-client.js";
import {
  displayError,
  displayJobsTable,
  outputJSON,
  prepareJobsForJSON,
} from "../utils/display.js";
import { ensureRun } from "../utils/run-helpers.js";

export function createJobsCommand(): Command {
  return new Command("jobs")
    .description("Get job details for a run")
    .argument("<runId>", "Run ID to get jobs for", scopeValue)
    .option("--format <format>", "Output format: table or json (default: table)", "table")
    .action(async (runIdInput, options, command) => {
      try {
        const client = commandClient(command);
        const { run_id: runId } = await ensureRun(client, runIdInput);
        const jobs = await client.getJobs(runId);
        if (options.format === "json") {
          outputJSON({
            run_id: runId,
            jobs: prepareJobsForJSON(jobs),
            total: jobs.length,
          });
        } else {
          displayJobsTable(jobs);
        }
      } catch (error) {
        displayError(error as Error);
        process.exit(1);
      }
    });
}
