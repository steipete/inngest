import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InngestJob, InngestRun } from "../api/types.js";
import { createCancelCommand } from "../commands/cancel.js";
import { createCancellationStatusCommand } from "../commands/cancellation-status.js";
import { createJobsCommand } from "../commands/jobs.js";
import { createListCommand } from "../commands/list.js";
import { createStatusCommand } from "../commands/status.js";
import { createWatchCommand } from "../commands/watch.js";
import { RunWatcher as mockRunWatcher } from "../utils/polling.js";
import {
  displayRunDetails as mockDisplayRunDetails,
  displayRunsTable as mockDisplayRunsTable,
  displayError as mockDisplayError,
  displayInfo as mockDisplayInfo,
  outputJSON as mockOutputJSON,
} from "../utils/display.js";

const mockClientInstance = vi.hoisted(() => ({
  getRun: vi.fn(),
  findRunByPartialId: vi.fn(),
  getEventRuns: vi.fn(),
  getJobs: vi.fn(),
  listRuns: vi.fn(),
  getInputDataForRun: vi.fn(),
  cancelRun: vi.fn(),
  bulkCancel: vi.fn(),
  getCancellationStatus: vi.fn(),
}));
const mockRunWatcherInstance = vi.hoisted(() => ({
  watchRun: vi.fn(),
  watchEventRuns: vi.fn(),
}));

vi.mock("../api/client.js", () => ({
  InngestClient: vi.fn(function () {
    return mockClientInstance;
  }),
}));
vi.mock("../utils/polling.js", () => ({
  RunWatcher: vi.fn(function () {
    return mockRunWatcherInstance;
  }),
}));
vi.mock(import("../utils/display.js"), async (importOriginal) => ({
  ...(await importOriginal()),
  displayRunDetails: vi.fn(),
  displayRunsTable: vi.fn(),
  displayError: vi.fn(),
  displayInfo: vi.fn(),
  outputJSON: vi.fn(),
}));

describe("Command Logic Integration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("INNGEST_SIGNING_KEY", "fixture");
    vi.stubEnv("INNGEST_API_URL", "https://api.example.com");
    vi.stubEnv("INNGEST_DEV_SERVER_URL", undefined);
    vi.stubEnv("INNGEST_ENV", undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("scope arguments", () => {
    for (const [create, flags] of [
      [createListCommand, ["--function", "--function-name", "--after", "--before", "--cursor"]],
      [createStatusCommand, ["--run", "--event"]],
      [createWatchCommand, ["--run", "--event"]],
      [createCancelCommand, ["--run", "--function", "--app-id", "--before", "--after", "--if"]],
      [createJobsCommand, [""]],
      [createCancellationStatusCommand, [""]],
    ] as const) {
      it.each(flags.map((flag) => [flag]))(
        `${create().name()} rejects missing or blank %s`,
        async (flag) => {
          for (const value of [[], [""], ["  \t"], ...(flag ? [["--help"], ["-y"]] : [])]) {
            const command = create()
              .exitOverride()
              .configureOutput({ writeErr: () => {} });
            const args = flag ? [flag, ...value] : value;
            await expect(command.parseAsync(args, { from: "user" })).rejects.toThrow(
              /missing|non-blank/i,
            );
          }
        },
      );
    }

    it.each(["--after", "--if", "--run"])(
      "keeps blank %s from widening a confirmed cancellation",
      async (flag) => {
        const command = createCancelCommand()
          .exitOverride()
          .configureOutput({ writeErr: () => {} });
        await expect(
          command.parseAsync(
            [
              "--app-id",
              "demo",
              "--function",
              "email",
              "--before",
              "2024-01-02T00:00:00Z",
              "--yes",
              flag,
              "",
            ],
            { from: "user" },
          ),
        ).rejects.toThrow(flag);
        expect(mockClientInstance.bulkCancel).not.toHaveBeenCalled();
      },
    );
  });

  describe("List command", () => {
    const run: InngestRun = {
      run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
      status: "Running",
      run_started_at: "2024-04-25T14:46:45.337Z",
    };

    it("suggests a cursor for a single page and renders a table", async () => {
      mockClientInstance.listRuns.mockResolvedValue({
        data: [run],
        has_more: true,
        cursor: "NEXT",
      });
      await createListCommand().parseAsync([], { from: "user" });
      expect(mockClientInstance.listRuns).toHaveBeenCalledWith({ limit: 20 });
      expect(mockDisplayRunsTable).toHaveBeenCalledWith([run]);
      expect(mockDisplayInfo).toHaveBeenCalledWith("Use --cursor NEXT to get next page");
      expect(mockDisplayInfo).toHaveBeenCalledWith("Total: 1 run(s)");
    });

    it("forwards filters across pages and keeps progress out of detailed JSON", async () => {
      const other = { ...run, run_id: "other" };
      mockClientInstance.listRuns
        .mockResolvedValueOnce({ data: [run], has_more: true, cursor: "NEXT" })
        .mockResolvedValueOnce({ data: [other] });
      mockClientInstance.getInputDataForRun.mockReturnValueOnce({ value: 1 });
      await createListCommand().parseAsync(
        [
          "--status",
          "running",
          "--function-name",
          "email",
          "--hours",
          "3",
          "--cursor",
          "START",
          "--limit",
          "2",
          "--all",
          "--details",
          "--format",
          "json",
        ],
        { from: "user" },
      );
      const filters = { status: "Running", function_id: "email", hours: 3, limit: 100 };
      expect(mockClientInstance.listRuns.mock.calls).toEqual([
        [{ ...filters, cursor: "START" }],
        [{ ...filters, cursor: "NEXT" }],
      ]);
      expect(mockDisplayInfo).not.toHaveBeenCalled();
      expect(mockOutputJSON).toHaveBeenCalledWith({
        runs: [
          { ...run, input_data: { value: 1 } },
          { ...other, input_data: null },
        ],
        total: 2,
        has_more: false,
        next_cursor: null,
      });
    });

    it("limits --all to ten full pages and retains a continuation cursor", async () => {
      mockClientInstance.listRuns.mockImplementation(async ({ cursor }) => {
        const page = Number(cursor ?? 0);
        if (page >= 10) throw new Error("unexpected extra page");
        return { data: Array(100).fill(run), has_more: true, cursor: String(page + 1) };
      });
      await createListCommand().parseAsync(["--all", "--format", "json"], { from: "user" });
      expect(mockClientInstance.listRuns).toHaveBeenCalledTimes(10);
      expect(mockOutputJSON).toHaveBeenCalledWith(
        expect.objectContaining({ total: 1000, has_more: true, next_cursor: "10" }),
      );
    });

    it("renders each run with the active client in details mode", async () => {
      mockClientInstance.listRuns.mockResolvedValue({ data: [run] });
      await createListCommand().parseAsync(["--details", "--function", "demo", "--limit", "10"], {
        from: "user",
      });
      expect(mockClientInstance.listRuns).toHaveBeenCalledWith({ function_id: "demo", limit: 10 });
      expect(mockDisplayRunDetails).toHaveBeenCalledWith(run, mockClientInstance);
      expect(mockDisplayRunsTable).not.toHaveBeenCalled();
    });
  });

  describe("Status command", () => {
    it("displays run details for a full run ID", async () => {
      const statusCommand = createStatusCommand();
      const runId = "01HWAVEB858VPPX47Z65GR6P6R";
      const run: InngestRun = {
        run_id: runId,
        status: "Completed",
        run_started_at: "2024-04-25T14:46:45.337Z",
        ended_at: "2024-04-25T14:47:45.337Z",
      };

      mockClientInstance.getRun.mockResolvedValue(run);

      await statusCommand.parseAsync(["--run", runId], { from: "user" });

      expect(mockClientInstance.getRun).toHaveBeenCalledWith(runId);
      expect(mockClientInstance.findRunByPartialId).not.toHaveBeenCalled();
      expect(mockDisplayRunDetails).toHaveBeenCalledWith(run, mockClientInstance);
    });

    it("outputs event runs as JSON", async () => {
      const statusCommand = createStatusCommand();
      const eventId = "01HWAVEB858VPPX47Z65GR6P6R";
      const runs: InngestRun[] = [
        {
          run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
          status: "Running",
          run_started_at: "2024-04-25T14:46:45.337Z",
        },
      ];

      mockClientInstance.getEventRuns.mockResolvedValue(runs);

      await statusCommand.parseAsync(["--event", eventId, "--format", "json"], { from: "user" });

      expect(mockClientInstance.getEventRuns).toHaveBeenCalledWith(eventId);
      expect(mockOutputJSON).toHaveBeenCalledWith({
        event_id: eventId,
        runs,
        total: runs.length,
      });
    });

    it("reports error when partial run ID is not found", async () => {
      const statusCommand = createStatusCommand();
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

      mockClientInstance.findRunByPartialId.mockResolvedValue(null);

      await statusCommand.parseAsync(["--run", "NOTFOUND"], { from: "user" });

      expect(mockDisplayError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining(
            'Run not found with ID "NOTFOUND". Please provide either:',
          ),
        }),
      );
      expect(exitSpy).toHaveBeenCalledWith(1);

      exitSpy.mockRestore();
    });
  });

  describe("Jobs command", () => {
    it("fetches jobs for a partial run ID and outputs JSON", async () => {
      const jobsCommand = createJobsCommand();
      const partialId = "RUNPARTIAL1234";
      const fullRunId = "01HWAVJ8ASQ5C3FXV32JS9DV9Q";
      const run: InngestRun = {
        run_id: fullRunId,
        status: "Completed",
        run_started_at: "2024-04-25T14:46:45.337Z",
        ended_at: "2024-04-25T14:47:45.337Z",
      };
      const jobs: InngestJob[] = [
        {
          id: "job1",
          run_id: fullRunId,
          step: "Fetch data",
          status: "Completed",
          started_at: "2024-04-25T14:46:45.337Z",
          ended_at: "2024-04-25T14:46:50.337Z",
        },
      ];

      mockClientInstance.findRunByPartialId.mockResolvedValue(run);
      mockClientInstance.getJobs.mockResolvedValue(jobs);

      await jobsCommand.parseAsync([partialId, "--format", "json"], { from: "user" });

      expect(mockClientInstance.findRunByPartialId).toHaveBeenCalledWith(partialId);
      expect(mockClientInstance.getRun).not.toHaveBeenCalled();
      expect(mockClientInstance.getJobs).toHaveBeenCalledWith(fullRunId);
      expect(mockOutputJSON).toHaveBeenCalledWith({
        run_id: fullRunId,
        jobs: [
          {
            id: "job1",
            step: "Fetch data",
            status: "Completed",
            started_at: run.run_started_at,
            ended_at: "2024-04-25T14:46:50.337Z",
          },
        ],
        total: jobs.length,
      });
    });

    it("reports error when run cannot be resolved", async () => {
      const jobsCommand = createJobsCommand();
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

      mockClientInstance.findRunByPartialId.mockResolvedValue(null);

      await jobsCommand.parseAsync(["UNKNOWN"], { from: "user" });

      expect(mockDisplayError).toHaveBeenCalled();
      expect(exitSpy).toHaveBeenCalledWith(1);

      exitSpy.mockRestore();
    });
  });

  describe("Cancel command", () => {
    it("cancels a single run and outputs JSON", async () => {
      const cancelCommand = createCancelCommand();
      const runId = "01HWAVEB858VPPX47Z65GR6P6R";
      mockClientInstance.cancelRun.mockResolvedValue(undefined);

      await cancelCommand.parseAsync(["--run", runId, "--yes", "--format", "json"], {
        from: "user",
      });

      expect(mockClientInstance.cancelRun).toHaveBeenCalledWith(runId);
      expect(mockOutputJSON).toHaveBeenCalledWith({ action: "cancelled", run_id: runId });
    });

    it("performs dry-run for a single run without confirmation", async () => {
      const cancelCommand = createCancelCommand();
      const runId = "01HWAVEB858VPPX47Z65GR6P6R";

      await cancelCommand.parseAsync(["--run", runId, "--dry-run"], { from: "user" });

      expect(mockDisplayInfo).toHaveBeenCalledWith(`Would cancel run: ${runId}`);
      expect(mockClientInstance.cancelRun).not.toHaveBeenCalled();
    });

    it("executes bulk cancellation and outputs JSON", async () => {
      const cancelCommand = createCancelCommand();
      mockClientInstance.bulkCancel.mockResolvedValue({
        cancellation_id: "123",
        status: "pending",
      });

      await cancelCommand.parseAsync(
        [
          "--function",
          "fn-id",
          "--app-id",
          "app-123",
          "--before",
          "2020-01-02T00:00:00Z",
          "--yes",
          "--format",
          "json",
        ],
        { from: "user" },
      );

      expect(mockClientInstance.bulkCancel).toHaveBeenCalledWith({
        app_id: "app-123",
        function_id: "fn-id",
        started_before: "2020-01-02T00:00:00Z",
      });
      expect(mockOutputJSON).toHaveBeenCalledWith({
        action: "bulk_cancelled",
        cancellation_id: "123",
        status: "pending",
      });
    });

    const before = ["--before", "2020-01-02T00:00:00Z"];
    describe.each(["--yes", "--dry-run"])("bulk validation with %s", (mode) => {
      it.each([
        [[], "--before is required"],
        [["--before", "2099-01-01T00:00:00Z"], "--before must be in the past"],
        [[...before, "--after", "2020-01-03T00:00:00Z"], "--after must be earlier than --before"],
        [[...before, "--after", "2020-01-02T00:00:00Z"], "--after must be earlier than --before"],
        [["--before", "2020-01-02"], "Invalid --before timestamp format"],
        [[...before, "--after", "2020-01-01"], "Invalid --after timestamp format"],
      ] as const)("rejects %j before any HTTP call", async (args, message) => {
        const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
        await createCancelCommand().parseAsync(
          ["--function", "fn-id", "--app-id", "app-123", ...args, mode, "--format", "json"],
          { from: "user" },
        );
        expect(mockDisplayError).toHaveBeenCalledWith(
          expect.objectContaining({ message: expect.stringContaining(message) }),
        );
        expect(mockClientInstance.bulkCancel).not.toHaveBeenCalled();
        expect(mockOutputJSON).not.toHaveBeenCalled();
        expect(exitSpy).toHaveBeenCalledWith(1);
      });
    });

    it("builds a bulk cancellation request when --before is in the past", async () => {
      const cancelCommand = createCancelCommand();
      mockClientInstance.bulkCancel.mockResolvedValue({
        cancellation_id: "123",
        status: "pending",
      });

      await cancelCommand.parseAsync(
        [
          "--function",
          "fn-id",
          "--app-id",
          "app-123",
          "--after",
          "2020-01-01T00:00:00Z",
          "--before",
          "2020-01-02T00:00:00Z",
          "--yes",
          "--format",
          "json",
        ],
        { from: "user" },
      );

      expect(mockClientInstance.bulkCancel).toHaveBeenCalledWith({
        app_id: "app-123",
        function_id: "fn-id",
        started_after: "2020-01-01T00:00:00Z",
        started_before: "2020-01-02T00:00:00Z",
      });
      expect(mockOutputJSON).toHaveBeenCalledWith({
        action: "bulk_cancelled",
        cancellation_id: "123",
        status: "pending",
      });
    });

    it("prints a dry-run request when --before is in the past", async () => {
      const cancelCommand = createCancelCommand();

      await cancelCommand.parseAsync(
        [
          "--function",
          "fn-id",
          "--app-id",
          "app-123",
          "--before",
          "2020-01-02T00:00:00Z",
          "--dry-run",
          "--format",
          "json",
        ],
        { from: "user" },
      );

      expect(mockOutputJSON).toHaveBeenCalledWith({
        action: "would_bulk_cancel",
        request: {
          app_id: "app-123",
          function_id: "fn-id",
          started_before: "2020-01-02T00:00:00Z",
        },
      });
      expect(mockClientInstance.bulkCancel).not.toHaveBeenCalled();
      expect(mockDisplayError).not.toHaveBeenCalled();
    });
  });

  describe("Watch command", () => {
    it("watches a run with custom interval and timeout", async () => {
      const watchCommand = createWatchCommand();
      const runId = "01HWAVEB858VPPX47Z65GR6P6R";

      await watchCommand.parseAsync(["--run", runId, "--interval", "10", "--timeout", "2"], {
        from: "user",
      });

      expect(mockRunWatcher).toHaveBeenCalledWith(mockClientInstance);
      expect(mockRunWatcherInstance.watchRun).toHaveBeenCalledWith(runId, {
        pollInterval: 10_000,
        maxDuration: 120_000,
      });
    });

    it("reports validation errors via displayError", async () => {
      const watchCommand = createWatchCommand();
      const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);

      await watchCommand.parseAsync(["--run", "bad-id"], { from: "user" });

      expect(mockDisplayError).toHaveBeenCalled();
      expect(exitSpy).toHaveBeenCalledWith(1);

      exitSpy.mockRestore();
    });
  });

  describe("Cancellation status command", () => {
    it("outputs status information as JSON", async () => {
      const cancellationCommand = createCancellationStatusCommand();
      mockClientInstance.getCancellationStatus.mockResolvedValue({
        status: "pending",
        cancelled_count: 5,
        created_at: "2024-04-25T14:45:45.337Z",
        updated_at: "2024-04-25T14:46:45.337Z",
      });

      await cancellationCommand.parseAsync(["abc123", "--format", "json"], { from: "user" });

      expect(mockClientInstance.getCancellationStatus).toHaveBeenCalledWith("abc123");
      expect(mockOutputJSON).toHaveBeenCalledWith({
        cancellation_id: "abc123",
        status: "pending",
        cancelled_count: 5,
        created_at: "2024-04-25T14:45:45.337Z",
        updated_at: "2024-04-25T14:46:45.337Z",
      });
    });
  });
});
