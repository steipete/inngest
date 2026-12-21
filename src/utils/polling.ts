import type { InngestClient } from "../api/client.js";
import type { InngestRun } from "../api/types.js";
import { displayError, displayInfo, displayRunDetails } from "./display.js";

export interface WatchOptions {
  pollInterval: number; // milliseconds
  maxDuration?: number | undefined; // milliseconds
}

function isActive(run: InngestRun): boolean {
  return run.status === "Running" || run.status === "Queued";
}

export class RunWatcher {
  private active: { timer?: NodeJS.Timeout } | undefined;
  private readonly onSigint = (): void => {
    this.stopWatching();
    displayInfo("Stopping watch...");
    process.exit(130);
  };

  constructor(private readonly client: InngestClient) {}

  async watchRun(runId: string, options: WatchOptions): Promise<void> {
    if (this.active) throw new Error("Already watching a run");
    let lastStatus: InngestRun["status"] | undefined;
    displayInfo(`Watching run ${runId}... (Press Ctrl+C to stop)`);
    await this.poll(
      options,
      () => this.client.getRun(runId),
      async (run) => {
        if (run.status !== lastStatus) {
          console.clear();
          await displayRunDetails(run);
          lastStatus = run.status;
        }
        return isActive(run) ? undefined : `Run ${run.status.toLowerCase()}`;
      },
    );
  }

  async watchEventRuns(eventId: string, options: WatchOptions): Promise<void> {
    if (this.active) throw new Error("Already watching runs");
    let previous: InngestRun[] = [];
    displayInfo(`Watching runs for event ${eventId}... (Press Ctrl+C to stop)`);
    await this.poll(
      options,
      () => this.client.getEventRuns(eventId),
      async (runs) => {
        if (
          runs.length !== previous.length ||
          runs.some(
            (run, i) => run.run_id !== previous[i].run_id || run.status !== previous[i].status,
          )
        ) {
          console.clear();
          displayInfo(`Found ${runs.length} run(s) for event ${eventId}`);
          for (const run of runs) {
            console.log(`\n📋 Run ${run.run_id.slice(-12)}`);
            await displayRunDetails(run);
          }
          previous = runs;
        }
        return runs.length && !runs.some(isActive) ? "All runs completed" : undefined;
      },
    );
  }

  private async poll<T>(
    options: WatchOptions,
    lookup: () => Promise<T>,
    render: (value: T) => Promise<string | undefined>,
  ): Promise<void> {
    // A stopped request may settle after a new watch starts on this instance.
    const watch: { timer?: NodeJS.Timeout } = {};
    this.active = watch;
    process.on("SIGINT", this.onSigint);
    const start = Date.now();
    let busy = false;
    const check = async () => {
      if (busy || this.active !== watch) return;
      busy = true;
      try {
        const value = await lookup();
        if (this.active !== watch) return;
        const done = await render(value);
        if (this.active !== watch) return;
        if (done || (options.maxDuration && Date.now() - start > options.maxDuration)) {
          this.stopWatching();
          displayInfo(done ?? "Watch timeout reached");
        }
      } catch (error) {
        if (this.active !== watch) return;
        this.stopWatching();
        displayError(error instanceof Error ? error : new Error(String(error)));
        process.exitCode = 1;
      } finally {
        busy = false;
      }
    };

    await check();
    if (this.active === watch) watch.timer = setInterval(check, options.pollInterval);
  }

  stopWatching(): void {
    clearInterval(this.active?.timer);
    this.active = undefined;
    process.removeListener("SIGINT", this.onSigint);
  }
}
