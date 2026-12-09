import axios, { type AxiosError, type AxiosInstance } from "axios";
import { ZodError, type z } from "zod";
import {
  type ApiConfig,
  ApiConfigSchema,
  ApiErrorSchema,
  type CancellationRequest,
  CancellationRequestSchema,
  type CancellationResponse,
  CancellationResponseSchema,
  type CancellationStatus,
  CancellationStatusSchema,
  type EventRunsResponse,
  EventRunsResponseSchema,
  type InngestEvent,
  InngestEventSchema,
  type InngestJob,
  type InngestRun,
  InngestRunSchema,
  type JobsResponse,
  JobsResponseSchema,
  type ListRunsResponse,
  ListRunsResponseSchema,
} from "./types.js";

export class InngestClient {
  private client: AxiosInstance;
  private inputDataCache: Map<string, unknown> = new Map(); // runId -> input data
  private verbose: boolean = false;

  constructor(config: ApiConfig, options: { verbose?: boolean } = {}) {
    this.verbose = options.verbose || false;

    // Validate config using Zod
    const validatedConfig = ApiConfigSchema.parse(config);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${validatedConfig.signingKey}`,
      "Content-Type": "application/json",
    };

    if (validatedConfig.environmentSlug) {
      headers["X-Inngest-Env"] = validatedConfig.environmentSlug;
    }

    this.client = axios.create({
      baseURL: validatedConfig.baseUrl || "https://api.inngest.com",
      headers,
      timeout: 30000,
    });

    // Add response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        if (error.response) {
          // Handle specific HTTP errors with helpful guidance first
          if (error.response.status === 404) {
            throw new Error(
              `🚫 API endpoint not found (404)\n\n` +
                `📍 Endpoint: ${error.config?.url}\n\n` +
                `🔍 This could mean:\n` +
                `   • The API endpoint structure has changed\n` +
                `   • Your signing key doesn't have access to this resource\n` +
                `   • The API version (v1) might be incorrect\n\n` +
                `💡 Troubleshooting:\n` +
                `   1. Verify your signing key has the right permissions\n` +
                `   2. Check the latest Inngest API documentation\n` +
                `   3. Try a different API version or endpoint structure\n\n` +
                `🔗 API Documentation: https://api-docs.inngest.com/`,
            );
          } else if (error.response.status === 401) {
            throw new Error(
              `🔐 Authentication failed (401)\n\n` +
                `❌ Your INNGEST_SIGNING_KEY appears to be invalid or expired.\n\n` +
                `💡 To fix this:\n` +
                `   1. Get a new signing key from: https://app.inngest.com/env/production/manage/signing-key\n` +
                `   2. Update your environment variable:\n` +
                `      export INNGEST_SIGNING_KEY="signkey-prod-..."`,
            );
          } else if (error.response.status === 403) {
            throw new Error(
              `🚷 Access forbidden (403)\n\n` +
                `❌ Your signing key doesn't have permission to access this resource.\n\n` +
                `💡 Check that your key has the required scopes for this operation.`,
            );
          }

          // Try to parse structured error response for other status codes
          if (error.response.data) {
            try {
              const apiError = ApiErrorSchema.parse(error.response.data);
              throw new Error(`API Error: ${apiError.message || apiError.error}`);
            } catch {
              // If error response doesn't match schema, use raw error
              const rawError = error.response.data as Record<string, unknown>;
              const message =
                typeof rawError?.message === "string"
                  ? rawError.message
                  : typeof rawError?.error === "string"
                    ? rawError.error
                    : `HTTP ${error.response.status}: ${error.response.statusText}`;
              throw new Error(`API Error: ${message}`);
            }
          }

          throw new Error(
            `🌐 HTTP Error: ${error.response.status} ${error.response.statusText}\n` +
              `📍 URL: ${error.config?.url}`,
          );
        }
        throw new Error(
          `🌐 Network Error: ${error.message}\n\n` +
            `💡 This could be due to:\n` +
            `   • No internet connection\n` +
            `   • DNS resolution issues\n` +
            `   • Firewall blocking the request\n` +
            `   • api.inngest.com is unreachable`,
        );
      },
    );
  }

  private debug(message: string): void {
    if (this.verbose) {
      console.log(`Debug: ${message}`);
    }
  }

  private validateResponse<T>(data: unknown, schema: z.ZodType<T>): T {
    try {
      return schema.parse(data);
    } catch (error) {
      if (error instanceof ZodError) {
        const issues = error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join(", ");
        throw new Error(`API Response validation failed: ${issues}`);
      }
      throw error;
    }
  }

  async getRun(runId: string): Promise<InngestRun> {
    const response = await this.client.get(`/v1/runs/${runId}`);
    return this.validateResponse<InngestRun>(response.data.data, InngestRunSchema);
  }

  async findRunByPartialId(partialId: string): Promise<InngestRun | null> {
    // If it looks like a full ULID (26 characters), use it directly
    if (partialId.length === 26 && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(partialId)) {
      try {
        return await this.getRun(partialId);
      } catch {
        return null;
      }
    }

    // Search recent events for runs with matching partial ID
    try {
      const events = await this.listEvents({ limit: 200 });

      for (const event of events.data) {
        const eventRecord = event as Record<string, unknown>;
        if (eventRecord.data && typeof eventRecord.data === "object" && eventRecord.data !== null) {
          const eventData = eventRecord.data as Record<string, unknown>;
          if (typeof eventData.run_id === "string" && eventData.run_id.endsWith(partialId)) {
            try {
              return await this.getRun(eventData.run_id);
            } catch {}
          }
        }
      }

      return null;
    } catch {
      return null;
    }
  }

  async listEvents(
    options: { limit?: number; cursor?: string; name?: string } = {},
  ): Promise<{ data: unknown[]; metadata: unknown }> {
    const params = new URLSearchParams();
    if (options.limit) params.append("limit", options.limit.toString());
    if (options.cursor) params.append("cursor", options.cursor);
    if (options.name) params.append("name", options.name);

    const response = await this.client.get(`/v1/events?${params}`);
    return response.data;
  }

  async getEvent(eventId: string): Promise<InngestEvent | null> {
    try {
      const response = await this.client.get(`/v1/events/${eventId}`);
      return this.validateResponse<InngestEvent>(response.data.data, InngestEventSchema);
    } catch {
      return null;
    }
  }

  async getEventRuns(eventId: string): Promise<InngestRun[]> {
    const response = await this.client.get(`/v1/events/${eventId}/runs`);
    const validatedResponse = this.validateResponse<EventRunsResponse>(
      response.data,
      EventRunsResponseSchema,
    );
    return validatedResponse.data;
  }

  async listRuns(
    options: {
      status?: string;
      function_id?: string;
      cursor?: string;
      limit?: number;
      after?: string;
      before?: string;
      hours?: number;
    } = {},
  ): Promise<ListRunsResponse> {
    const sanitizedOptions = this.sanitizeListRunsOptions(options);
    const eventsParams = this.buildEventsParams(sanitizedOptions);
    const { events: initialEvents, response: initialResponse } =
      await this.fetchInitialEvents(eventsParams);
    const events = await this.expandEvents(
      initialEvents,
      eventsParams,
      initialResponse,
      sanitizedOptions,
    );
    const runs = await this.enrichRunsFromEvents(events, sanitizedOptions);

    return this.buildRunsResponse(runs, sanitizedOptions.limit);
  }

  async getJobs(runId: string): Promise<InngestJob[]> {
    const response = await this.client.get(`/v1/runs/${runId}/jobs`);
    const validatedResponse = this.validateResponse<JobsResponse>(
      response.data,
      JobsResponseSchema,
    );
    return validatedResponse.data;
  }

  async cancelRun(runId: string): Promise<void> {
    await this.client.delete(`/v1/runs/${runId}`);
  }

  async bulkCancel(request: CancellationRequest): Promise<CancellationResponse> {
    // Validate request before sending
    const validatedRequest = CancellationRequestSchema.parse(request);
    const response = await this.client.post("/v1/cancellations", validatedRequest);
    const payload = response.data as unknown;

    const normalized: unknown = (() => {
      if (payload && typeof payload === "object") {
        const direct = payload as Record<string, unknown>;

        // Newer API responses already expose cancellation_id + status at the top level.
        if (typeof direct.cancellation_id === "string" && typeof direct.status === "string") {
          return direct;
        }

        // Legacy responses wrap values under a `data` object (e.g. { data: { id, status } }).
        if (direct.data && typeof direct.data === "object") {
          const data = direct.data as Record<string, unknown>;
          const cancellationId = typeof data.id === "string" ? data.id : undefined;
          const status = typeof data.status === "string" ? data.status : "pending";

          if (cancellationId) {
            return {
              cancellation_id: cancellationId,
              status,
            } satisfies CancellationResponse;
          }
        }

        // Documented bulk-cancel success is a top-level { id } with no status.
        if (typeof direct.id === "string" && direct.id.length > 0) {
          const status = typeof direct.status === "string" ? direct.status : "pending";
          return {
            cancellation_id: direct.id,
            status,
          } satisfies CancellationResponse;
        }
      }

      return payload;
    })();

    return this.validateResponse<CancellationResponse>(normalized, CancellationResponseSchema);
  }

  async getCancellationStatus(cancellationId: string): Promise<CancellationStatus> {
    const response = await this.client.get(`/v1/cancellations/${cancellationId}`);
    return this.validateResponse<CancellationStatus>(response.data, CancellationStatusSchema);
  }

  getInputDataForRun(runId: string): unknown {
    return this.inputDataCache.get(runId) || null;
  }

  private async fetchAdditionalPages(
    baseParams: URLSearchParams,
    initialResponse: EventsApiResponse,
  ): Promise<unknown[]> {
    const additionalEvents: unknown[] = [];
    let currentCursor = initialResponse.data.metadata?.next_cursor;
    let pagesLoaded = 0;
    const maxAdditionalPages = 20; // Fetch up to 20 additional pages

    while (currentCursor && pagesLoaded < maxAdditionalPages) {
      const pageParams = new URLSearchParams(baseParams);
      pageParams.set("cursor", currentCursor);

      this.debug(`Fetching additional page ${pagesLoaded + 2}...`);

      try {
        const eventsResponse = await this.client.get(`/v1/events?${pageParams}`);
        const pageEvents = eventsResponse.data.data;

        if (!pageEvents || pageEvents.length === 0) {
          this.debug(`No more events in page ${pagesLoaded + 2}`);
          break;
        }

        additionalEvents.push(...pageEvents);
        pagesLoaded++;
        this.debug(
          `Page ${pagesLoaded + 1} loaded: ${pageEvents.length} events (${additionalEvents.length} total additional)`,
        );

        // Check for next cursor
        const nextCursor = eventsResponse.data.metadata?.next_cursor;
        if (nextCursor && nextCursor !== currentCursor) {
          currentCursor = nextCursor;
        } else {
          this.debug(`Reached end of pagination after ${pagesLoaded + 1} pages`);
          break;
        }
      } catch {
        this.debug(`Error fetching page ${pagesLoaded + 2}, stopping pagination`);
        break;
      }
    }

    return additionalEvents;
  }

  private buildEventsParams(options: ListRunsQueryOptions): URLSearchParams {
    const eventsParams = new URLSearchParams();
    const eventLimit = options.status ? 100 : options.limit || 50;
    eventsParams.append("limit", eventLimit.toString());
    if (options.cursor) eventsParams.append("cursor", options.cursor);

    // --before is independent; --after takes precedence over --hours.
    if (options.after) {
      eventsParams.append("received_after", options.after);
    } else if (options.hours) {
      const hoursAgo = new Date();
      hoursAgo.setHours(hoursAgo.getHours() - options.hours);
      eventsParams.append("received_after", hoursAgo.toISOString());
    } else if (!options.before && options.status) {
      const hoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      eventsParams.append("received_after", hoursAgo.toISOString());
      this.debug(`Status search going back to: ${hoursAgo.toISOString()}`);
    }

    if (options.before) {
      eventsParams.append("received_before", options.before);
    }

    return eventsParams;
  }

  private async fetchInitialEvents(eventsParams: URLSearchParams): Promise<{
    events: unknown[];
    response: EventsApiResponse;
  }> {
    const response: EventsApiResponse = await this.client.get(`/v1/events?${eventsParams}`);
    const events = response.data.data || [];
    this.debug(`Initial page loaded: ${events.length} events`);
    this.debug(`Response metadata: ${JSON.stringify(response.data.metadata, null, 2)}`);
    return { events, response };
  }

  private async expandEvents(
    initialEvents: unknown[],
    eventsParams: URLSearchParams,
    initialResponse: EventsApiResponse,
    options: ListRunsQueryOptions,
  ): Promise<unknown[]> {
    const combinedEvents = [...initialEvents];

    if (!options.status) {
      return combinedEvents;
    }

    // Keep the caller's received_after and received_before on every page.
    // Do not replace that window with recent 12-hour slices.
    if (combinedEvents.length > 0) {
      const additionalEvents = await this.fetchAdditionalPages(eventsParams, initialResponse);
      combinedEvents.push(...additionalEvents);
      this.debug(`Total events after all pagination: ${combinedEvents.length}`);
    }

    return combinedEvents;
  }

  private async enrichRunsFromEvents(
    events: unknown[],
    options: {
      status?: string;
      function_id?: string;
    },
  ): Promise<InngestRun[]> {
    const runs: InngestRun[] = [];
    const seenRunIds = new Set<string>();
    const { functionNames, eventDataMap } = this.collectFunctionMetadata(events);

    for (const event of events) {
      const runId = this.extractRunId(event);
      if (!runId || seenRunIds.has(runId)) continue;
      seenRunIds.add(runId);

      try {
        const run = await this.getRun(runId);
        const functionName = functionNames.get(runId);
        const eventData = eventDataMap.get(runId);
        const inputData = this.extractInputData(eventData);

        if (inputData) {
          this.inputDataCache.set(runId, inputData);
        }

        const enrichedRun: InngestRun = {
          ...run,
          function_name: functionName,
        };

        if (!this.runMatchesFilters(enrichedRun, options)) continue;

        runs.push(enrichedRun);
      } catch {
        // Ignore errors for individual runs and continue processing others
      }
    }

    return runs;
  }

  private collectFunctionMetadata(events: unknown[]): {
    functionNames: Map<string, string>;
    eventDataMap: Map<string, unknown>;
  } {
    const functionNames = new Map<string, string>();
    const eventDataMap = new Map<string, unknown>();

    for (const event of events) {
      const eventRecord = event as Record<string, unknown>;
      if (!eventRecord?.data || typeof eventRecord.data !== "object" || eventRecord.data === null) {
        continue;
      }

      const data = eventRecord.data as Record<string, unknown>;
      const runId = typeof data.run_id === "string" ? data.run_id : null;
      const functionId = typeof data.function_id === "string" ? data.function_id : null;

      if (runId && functionId) {
        functionNames.set(runId, functionId);
        eventDataMap.set(runId, event);
      }
    }

    return { functionNames, eventDataMap };
  }

  private extractRunId(event: unknown): string | null {
    if (!event || typeof event !== "object") {
      return null;
    }

    const eventRecord = event as Record<string, unknown>;
    if (!eventRecord.data || typeof eventRecord.data !== "object" || eventRecord.data === null) {
      return null;
    }

    const data = eventRecord.data as Record<string, unknown>;
    return typeof data.run_id === "string" ? data.run_id : null;
  }

  private extractInputData(eventData: unknown): unknown {
    if (!eventData || typeof eventData !== "object") {
      return null;
    }

    const eventRecord = eventData as Record<string, unknown>;
    if (!eventRecord.data || typeof eventRecord.data !== "object" || eventRecord.data === null) {
      return null;
    }

    const dataRecord = eventRecord.data as Record<string, unknown>;
    const eventInfo =
      dataRecord.event || (Array.isArray(dataRecord.events) ? dataRecord.events[0] : null);

    if (!eventInfo || typeof eventInfo !== "object") {
      return null;
    }

    const eventInfoRecord = eventInfo as Record<string, unknown>;
    return eventInfoRecord.data ?? null;
  }

  private runMatchesFilters(
    run: InngestRun,
    options: Pick<ListRunsQueryOptions, "status" | "function_id">,
  ): boolean {
    if (options.status && run.status !== options.status) {
      return false;
    }

    if (!options.function_id) {
      return true;
    }

    const matchesFunctionId = run.function_id === options.function_id;
    const matchesFunctionName = run.function_name?.includes(options.function_id) ?? false;
    return matchesFunctionId || matchesFunctionName;
  }

  private buildRunsResponse(runs: InngestRun[], limit?: number): ListRunsResponse {
    const result: ListRunsResponse = {
      data: runs.slice(0, limit || 20),
      metadata: {
        fetched_at: new Date().toISOString(),
        cached_until: null,
      },
    };

    return this.validateResponse<ListRunsResponse>(result, ListRunsResponseSchema);
  }

  private sanitizeListRunsOptions(options: {
    status?: string;
    function_id?: string;
    cursor?: string;
    limit?: number;
    after?: string;
    before?: string;
    hours?: number;
  }): ListRunsQueryOptions {
    const sanitized: ListRunsQueryOptions = {};
    if (options.status) sanitized.status = options.status;
    if (options.function_id) sanitized.function_id = options.function_id;
    if (options.cursor) sanitized.cursor = options.cursor;
    if (typeof options.limit === "number") sanitized.limit = options.limit;
    if (options.after) sanitized.after = options.after;
    if (options.before) sanitized.before = options.before;
    if (typeof options.hours === "number") sanitized.hours = options.hours;
    return sanitized;
  }
}

interface ListRunsQueryOptions {
  status?: string;
  function_id?: string;
  cursor?: string;
  limit?: number;
  after?: string;
  before?: string;
  hours?: number;
}

interface EventsApiResponse {
  data: {
    data?: unknown[];
    metadata?: {
      next_cursor?: string;
    };
  };
}
