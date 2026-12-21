#!/usr/bin/env node

import { readFileSync } from "node:fs";
import chalk from "chalk";
import { Command } from "commander";
import { createCancelCommand } from "./commands/cancel.js";
import { createCancellationStatusCommand } from "./commands/cancellation-status.js";
import { createJobsCommand } from "./commands/jobs.js";
import { createListCommand } from "./commands/list.js";
import { createStatusCommand } from "./commands/status.js";
import { createWatchCommand } from "./commands/watch.js";
import { displayError } from "./utils/display.js";

const program = new Command();

const resolvedVersion = (() => {
  try {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    return pkg.version || "unknown";
  } catch {
    return "unknown";
  }
})();

program
  .name("inngest")
  .description("CLI for managing Inngest jobs - watch, cancel, filter by status")
  .version(resolvedVersion)
  .option(
    "--env <environment>",
    "Environment to connect to",
    (value) => {
      const validEnvs = ["prod", "dev"];
      if (!validEnvs.includes(value)) {
        throw new Error(`Invalid environment "${value}". Available: ${validEnvs.join(", ")}`);
      }
      return value as "prod" | "dev";
    },
    "prod",
  )
  .option(
    "--env-slug <slug>",
    "Inngest environment slug (e.g. production, branch/my-feature). Overrides INNGEST_ENV environment variable.",
    (value) => value.trim(),
  )
  .option("--dev-port <port>", "Port for dev server (default: 8288)", (value) => {
    const port = parseInt(value, 10);
    if (Number.isNaN(port) || port < 1 || port > 65535) {
      throw new Error("Dev port must be a valid port number (1-65535)");
    }
    return port;
  })
  .configureOutput({
    writeOut: (str) => process.stdout.write(str),
    writeErr: (str) => process.stderr.write(str),
    outputError: (str, write) => {
      // Commander calls this for help "errors" - suppress them
      if (str.includes("(outputHelp)")) {
        return;
      }
      write(chalk.red(str));
    },
  });

program.addCommand(createStatusCommand());
program.addCommand(createListCommand());
program.addCommand(createWatchCommand());
program.addCommand(createCancelCommand());
program.addCommand(createJobsCommand());
program.addCommand(createCancellationStatusCommand());

program.exitOverride((err) => {
  if (err.code === "commander.helpDisplayed" || err.code === "commander.version") {
    process.exit(0);
  }
  displayError(err);
  process.exit(1);
});

if (process.argv.length <= 2) {
  program.outputHelp();
  process.exit(0);
}

program.parse();

process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  process.exit(1);
});

process.on("uncaughtException", (error) => {
  // Don't show error for help output
  if (error.message?.includes("(outputHelp)")) {
    process.exit(0);
  }
  displayError(error);
  process.exit(1);
});
