import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InngestClient } from "../api/client.js";

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_SLACK_MS = 5 * 60 * 1000;

function receivedAfterMs(url: unknown): number {
  const params = new URL(String(url), "http://stand-in.local").searchParams;
  const receivedAfter = params.get("received_after");
  if (!receivedAfter) {
    throw new Error(`missing received_after in ${String(url)}`);
  }
  return new Date(receivedAfter).getTime();
}

vi.mock("axios");
const mockedAxios = vi.mocked(axios);

describe("InngestClient", () => {
  let client: InngestClient;

  beforeEach(() => {
    vi.clearAllMocks();

    const mockAxiosInstance = {
      get: vi.fn(),
      post: vi.fn(),
      delete: vi.fn(),
      interceptors: {
        response: {
          use: vi.fn(),
        },
      },
    };

    mockedAxios.create.mockReturnValue(mockAxiosInstance as ReturnType<typeof axios.create>);

    client = new InngestClient({
      signingKey: "test-signing-key",
      baseUrl: "https://api.test.com",
    });
  });

  describe("constructor", () => {
    it("should create axios instance with correct config", () => {
      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: "https://api.test.com",
        headers: {
          Authorization: "Bearer test-signing-key",
          "Content-Type": "application/json",
        },
        timeout: 30000,
      });
    });

    it("should use default base URL when not provided", () => {
      new InngestClient({
        signingKey: "test-key",
      });

      expect(mockedAxios.create).toHaveBeenCalledWith({
        baseURL: "https://api.inngest.com",
        headers: {
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        },
        timeout: 30000,
      });
    });

    it("should throw error for invalid config", () => {
      expect(() => {
        new InngestClient({
          signingKey: "",
        });
      }).toThrow();
    });

    it("should throw error for invalid base URL", () => {
      expect(() => {
        new InngestClient({
          signingKey: "test-key",
          baseUrl: "not-a-url",
        });
      }).toThrow();
    });
  });

  describe("getRun", () => {
    it("should fetch and validate run data", async () => {
      const mockRun = {
        run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "Completed",
        run_started_at: "2024-04-25T14:46:45.337Z",
        ended_at: "2024-04-25T14:46:46.896Z",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: { data: mockRun } });

      const result = await client.getRun("01HWAVJ8ASQ5C3FXV32JS9DV9Q");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32JS9DV9Q");
      expect(result).toEqual(mockRun);
    });

    it("should throw error for invalid response data", async () => {
      const invalidRun = {
        run_id: "",
        status: "InvalidStatus",
        run_started_at: "invalid-date",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: invalidRun });

      await expect(client.getRun("01HWAVJ8ASQ5C3FXV32JS9DV9Q")).rejects.toThrow(
        /API Response validation failed/,
      );
    });
  });

  describe("findRunByPartialId", () => {
    it("should find run by full ID when provided", async () => {
      const mockRun = {
        run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "Completed",
        run_started_at: "2024-04-25T14:46:45.337Z",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: { data: mockRun } });

      const result = await client.findRunByPartialId("01HWAVJ8ASQ5C3FXV32JS9DV9Q");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32JS9DV9Q");
      expect(result).toEqual(mockRun);
    });

    it("should search events for partial ID match", async () => {
      const mockEventsResponse = {
        data: [
          {
            name: "test.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q" },
          },
          {
            name: "other.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32ABCDEFG" },
          },
        ],
      };

      const mockRunResponse = {
        run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "Completed",
        run_started_at: "2024-04-25T14:46:45.337Z",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get)
        .mockResolvedValueOnce({ data: mockEventsResponse }) // events call
        .mockResolvedValueOnce({ data: { data: mockRunResponse } }); // run call

      const result = await client.findRunByPartialId("JS9DV9Q");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/events?limit=200");
      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32JS9DV9Q");
      expect(result).toEqual(mockRunResponse);
    });

    it("should return null when partial ID not found", async () => {
      const mockEventsResponse = {
        data: [
          {
            name: "test.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q" },
          },
        ],
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: mockEventsResponse });

      const result = await client.findRunByPartialId("NOTFOUND");

      expect(result).toBeNull();
    });

    it("should return null when events fetch fails", async () => {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockRejectedValue(new Error("Network error"));

      const result = await client.findRunByPartialId("JS9DV9Q");

      expect(result).toBeNull();
    });

    it("should return null when full ID lookup fails", async () => {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockRejectedValue(new Error("Not found"));

      const result = await client.findRunByPartialId("01HWAVJ8ASQ5C3FXV32JS9DV9Q");

      expect(result).toBeNull();
    });

    it("should continue searching when run fetch fails for partial match", async () => {
      const mockEventsResponse = {
        data: [
          {
            name: "test.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32TESTME" },
          },
          {
            name: "other.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32MATCHME" },
          },
        ],
      };

      const mockRunResponse = {
        run_id: "01HWAVJ8ASQ5C3FXV32MATCHME",
        status: "Failed",
        run_started_at: "2024-04-25T14:46:45.337Z",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get)
        .mockResolvedValueOnce({ data: mockEventsResponse }) // events call
        .mockRejectedValueOnce(new Error("First run not found")) // first run call fails (TESTME)
        .mockResolvedValueOnce({ data: { data: mockRunResponse } }); // second run call succeeds (MATCHME)

      const result = await client.findRunByPartialId("ME");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/events?limit=200");
      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32TESTME");
      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32MATCHME");
      expect(result).toEqual(mockRunResponse);
    });
  });

  describe("listRuns", () => {
    it("should list runs with default options", async () => {
      const mockEventsResponse = {
        data: [
          {
            name: "test.event",
            data: { run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q" },
          },
        ],
      };

      const mockRunResponse = {
        data: {
          run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
          status: "Completed" as const,
          run_started_at: "2024-04-25T14:46:45.337Z",
        },
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get)
        .mockResolvedValueOnce({ data: mockEventsResponse }) // events call
        .mockResolvedValueOnce({ data: mockRunResponse }); // run call

      const result = await client.listRuns();

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/events?limit=50");
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toEqual(mockRunResponse.data);
    });

    it("should list runs with filters", async () => {
      const mockResponse = {
        data: [],
        has_more: false,
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: mockResponse });

      const result = await client.listRuns({
        status: "Running",
        function_id: "test-function",
        cursor: "test-cursor",
        limit: 50,
      });

      // When status is provided, it now includes event limit (100) and time range
      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        expect.stringMatching(/\/v1\/events\?limit=100&cursor=test-cursor&received_after=/),
      );
      expect(result.data).toHaveLength(0);
    });

    it("should send both after and before bounds on the events query", async () => {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: { data: [] } });

      await client.listRuns({
        after: "2024-01-01T00:00:00.000Z",
        before: "2024-01-02T00:00:00.000Z",
      });

      const requestUrl = String(vi.mocked(mockAxiosInstance.get).mock.calls[0]?.[0]);
      const params = new URLSearchParams(requestUrl.split("?")[1]);
      expect(params.get("received_after")).toBe("2024-01-01T00:00:00.000Z");
      expect(params.get("received_before")).toBe("2024-01-02T00:00:00.000Z");
      expect(vi.mocked(mockAxiosInstance.get)).toHaveBeenCalledTimes(1);
    });

    it("should send the hours lookback together with before", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2024-06-15T12:00:00.000Z"));
      try {
        const hoursAgo = new Date();
        hoursAgo.setHours(hoursAgo.getHours() - 24);

        const mockAxiosInstance = mockedAxios.create();
        vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: { data: [] } });

        await client.listRuns({
          before: "2024-06-15T00:00:00.000Z",
          hours: 24,
        });

        const requestUrl = String(vi.mocked(mockAxiosInstance.get).mock.calls[0]?.[0]);
        const params = new URLSearchParams(requestUrl.split("?")[1]);
        expect(params.get("received_before")).toBe("2024-06-15T00:00:00.000Z");
        expect(params.get("received_after")).toBe(hoursAgo.toISOString());
        expect(vi.mocked(mockAxiosInstance.get)).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    async function listStatusSearch(
      options: { status: string; hours?: number; after?: string; before?: string },
      eventsCalls: { count: number },
    ): Promise<string[]> {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockImplementation(async (url: string) => {
        const target = String(url);
        if (target.startsWith("/v1/runs/")) {
          return {
            data: {
              data: {
                run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
                status: options.status,
                run_started_at: "2024-04-25T14:46:45.337Z",
              },
            },
          };
        }

        eventsCalls.count += 1;
        if (eventsCalls.count === 1) {
          return {
            data: {
              data: [
                {
                  name: "test.event",
                  data: { run_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q" },
                },
              ],
              metadata: { next_cursor: "page-2" },
            },
          };
        }

        return { data: { data: [], metadata: {} } };
      });

      await client.listRuns({
        status: options.status,
        limit: 20,
        ...(options.hours === undefined ? {} : { hours: options.hours }),
        ...(options.after === undefined ? {} : { after: options.after }),
        ...(options.before === undefined ? {} : { before: options.before }),
      });

      return vi
        .mocked(mockAxiosInstance.get)
        .mock.calls.map((call) => String(call[0]))
        .filter((url) => url.startsWith("/v1/events"));
    }

    it("should keep the requested hours window on every status search page", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2024-06-15T12:00:00.000Z"));
      try {
        const hoursAgo = new Date();
        hoursAgo.setHours(hoursAgo.getHours() - 168);

        const eventUrls = await listStatusSearch({ status: "Failed", hours: 168 }, { count: 0 });

        expect(eventUrls.length).toBeGreaterThan(1);
        expect(eventUrls.some((url) => url.includes("cursor=page-2"))).toBe(true);
        for (const url of eventUrls) {
          const params = new URLSearchParams(url.split("?")[1]);
          expect(params.get("received_after")).toBe(hoursAgo.toISOString());
          expect(params.get("received_before")).toBeNull();
        }
      } finally {
        vi.useRealTimers();
      }
    });

    it("should not replace an explicit window with recent status slices", async () => {
      const eventUrls = await listStatusSearch(
        {
          status: "Completed",
          after: "2020-01-01T00:00:00.000Z",
          before: "2020-01-02T00:00:00.000Z",
        },
        { count: 0 },
      );

      expect(eventUrls.length).toBeGreaterThan(1);
      for (const url of eventUrls) {
        const params = new URLSearchParams(url.split("?")[1]);
        expect(params.get("received_after")).toBe("2020-01-01T00:00:00.000Z");
        expect(params.get("received_before")).toBe("2020-01-02T00:00:00.000Z");
      }
    });

    it("should search the last 24 hours for a status filter unless hours is set", async () => {
      const mockResponse = {
        data: [],
        has_more: false,
      };
      const mockAxiosInstance = mockedAxios.create();
      const mockGet = vi.mocked(mockAxiosInstance.get);
      mockGet.mockResolvedValue({ data: mockResponse });

      const defaultStartedAt = Date.now();
      await client.listRuns({ status: "Failed" });
      const defaultAgeMs = defaultStartedAt - receivedAfterMs(mockGet.mock.calls[0]?.[0]);
      expect(Math.abs(defaultAgeMs - 24 * HOUR_MS)).toBeLessThan(WINDOW_SLACK_MS);

      mockGet.mockClear();
      const hoursStartedAt = Date.now();
      await client.listRuns({ status: "Failed", hours: 48 });
      const hoursAgeMs = hoursStartedAt - receivedAfterMs(mockGet.mock.calls[0]?.[0]);
      expect(Math.abs(hoursAgeMs - 48 * HOUR_MS)).toBeLessThan(WINDOW_SLACK_MS);
    });
  });

  describe("bulkCancel", () => {
    it("should validate request and response", async () => {
      const validRequest = {
        app_id: "my-app",
        function_id: "test-function",
        started_after: "2024-01-01T00:00:00Z",
      };

      const mockResponse = {
        cancellation_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "pending",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.post).mockResolvedValue({ data: mockResponse });

      const result = await client.bulkCancel(validRequest);

      expect(mockAxiosInstance.post).toHaveBeenCalledWith("/v1/cancellations", validRequest);
      expect(result).toEqual(mockResponse);
    });

    it("keeps a wrapped cancellation id and rejects a body with no id", async () => {
      const validRequest = {
        app_id: "my-app",
        function_id: "test-function",
        started_after: "2024-01-01T00:00:00Z",
      };
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.post).mockResolvedValueOnce({
        data: { data: { id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q" } },
      });

      const result = await client.bulkCancel(validRequest);
      expect(result).toEqual({
        cancellation_id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "pending",
      });

      vi.mocked(mockAxiosInstance.post).mockResolvedValueOnce({ data: { ok: true } });
      await expect(client.bulkCancel(validRequest)).rejects.toThrow();
    });

    it("should throw error for invalid request", async () => {
      const invalidRequest = {
        started_after: "invalid-date",
      };

      await expect(client.bulkCancel(invalidRequest)).rejects.toThrow();
    });
  });

  describe("cancelRun", () => {
    it("should delete run", async () => {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.delete).mockResolvedValue({ data: {} });

      await client.cancelRun("01HWAVJ8ASQ5C3FXV32JS9DV9Q");

      expect(mockAxiosInstance.delete).toHaveBeenCalledWith("/v1/runs/01HWAVJ8ASQ5C3FXV32JS9DV9Q");
    });
  });

  describe("getEvent", () => {
    it("should fetch and validate event data", async () => {
      const mockEvent = {
        id: "01HWAVEB858VPPX47Z65GR6P6R",
        name: "test.event",
        data: { userId: "123", action: "payment" },
        ts: 1640995200000,
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: { data: mockEvent } });

      const result = await client.getEvent("01HWAVEB858VPPX47Z65GR6P6R");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith("/v1/events/01HWAVEB858VPPX47Z65GR6P6R");
      expect(result).toEqual(mockEvent);
    });

    it("should return null when event not found", async () => {
      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockRejectedValue(new Error("Not found"));

      const result = await client.getEvent("01HWAVEB858VPPX47Z65GR6P6R");

      expect(result).toBeNull();
    });
  });

  describe("getCancellationStatus", () => {
    it("should fetch and validate cancellation status", async () => {
      const mockStatus = {
        id: "01HWAVJ8ASQ5C3FXV32JS9DV9Q",
        status: "completed",
        cancelled_count: 5,
        created_at: "2024-04-25T14:46:45.337Z",
      };

      const mockAxiosInstance = mockedAxios.create();
      vi.mocked(mockAxiosInstance.get).mockResolvedValue({ data: mockStatus });

      const result = await client.getCancellationStatus("01HWAVJ8ASQ5C3FXV32JS9DV9Q");

      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        "/v1/cancellations/01HWAVJ8ASQ5C3FXV32JS9DV9Q",
      );
      expect(result).toEqual(mockStatus);
    });
  });
});
