import { afterEach, describe, expect, it, vi } from "vitest";
import type { InngestJob, InngestRun } from "../api/types.js";
import {
  outputJSON,
  prepareJobsForJSON,
  prepareRunDetailsForJSON,
  prepareRunsForJSON,
} from "../utils/display.js";

const started = "2024-01-01T00:00:00Z";
const run: InngestRun = {
  run_id: "run-1",
  status: "Completed",
  function_id: "func-1",
  function_name: "test-function",
  function_version: 1,
  event_id: "event-1",
  run_started_at: started,
  ended_at: "2024-01-01T00:05:00Z",
  output: { result: "success" },
};

describe("JSON output", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.for([null, undefined, [1, 2, 3], { nested: { value: 123 } }])(
    "prints indented JSON for %j",
    (data) => {
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      outputJSON(data);
      expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify(data, null, 2));
    },
  );

  it("includes only selected run fields and adds input for details", () => {
    const input = { user_id: "123" };
    const withEvent = { ...run, event_data: { internal: true } };
    expect(prepareRunsForJSON([withEvent])).toStrictEqual([run]);
    expect(prepareRunDetailsForJSON(withEvent, input)).toStrictEqual({ ...run, input_data: input });
  });

  it("keeps absent fields undefined and missing input null", () => {
    const running: InngestRun = { run_id: "run-2", status: "Running", run_started_at: started };
    const expected = {
      ...running,
      function_id: undefined,
      function_name: undefined,
      function_version: undefined,
      event_id: undefined,
      ended_at: undefined,
      output: undefined,
    };
    expect(prepareRunsForJSON([running])).toStrictEqual([expected]);
    expect(prepareRunDetailsForJSON(running)).toStrictEqual({ ...expected, input_data: null });
  });

  it("omits job run IDs and errors while preserving nested output", () => {
    const visible = {
      id: "job-1",
      step: "process",
      status: "Failed" as const,
      started_at: started,
      ended_at: run.ended_at,
      output: { error: "failed", metadata: { retry_count: 3 } },
    };
    const job: InngestJob = { ...visible, run_id: run.run_id, error: "internal" };
    expect(prepareJobsForJSON([job])).toStrictEqual([visible]);
  });

  it("returns empty lists without placeholders", () => {
    expect(prepareRunsForJSON([])).toEqual([]);
    expect(prepareJobsForJSON([])).toEqual([]);
  });
});
