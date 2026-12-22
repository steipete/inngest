import { config } from "dotenv";
import { z } from "zod";
import { type ApiConfig, ApiConfigSchema } from "../api/types.js";

// Only load .env file if INNGEST_SIGNING_KEY is not already set
if (process.env.NODE_ENV !== "test" && !process.env.INNGEST_SIGNING_KEY) {
  config({ quiet: true });
}

const EnvSchema = z.object({
  INNGEST_SIGNING_KEY: z.string().min(1, "INNGEST_SIGNING_KEY environment variable is required"),
  INNGEST_API_URL: z.string().url().optional(),
  INNGEST_DEV_SERVER_URL: z.string().url().optional(),
  INNGEST_DEV_SERVER_PORT: z.string().optional(),
  INNGEST_ENV: z.string().trim().min(1, "INNGEST_ENV must not be blank").optional(),
});

export type Environment = "prod" | "dev";

export interface ConfigOptions {
  env?: Environment;
  devPort?: number;
  environmentSlug?: string;
}

export function getConfig(options: ConfigOptions = {}): ApiConfig {
  if (!process.env.INNGEST_SIGNING_KEY) {
    throw new Error(
      "🔑 Missing INNGEST_SIGNING_KEY environment variable!\n\n" +
        "📝 To set it:\n" +
        '   export INNGEST_SIGNING_KEY="your-signing-key-here"\n\n' +
        "🔗 Get your signing key from:\n" +
        "   https://app.inngest.com/env/production/manage/signing-key\n\n" +
        "💡 Example usage:\n" +
        '   export INNGEST_SIGNING_KEY="signkey-prod-..."\n' +
        "   inngest list --limit 5",
    );
  }

  const envResult = EnvSchema.safeParse(process.env);

  if (!envResult.success) {
    const errors = envResult.error.issues.map((issue) => issue.message).join("\n");
    throw new Error(
      `🚨 Environment validation failed:\n${errors}\n\n` +
        "🔗 Get your signing key from:\n" +
        "   https://app.inngest.com/env/production/manage/signing-key",
    );
  }

  const {
    INNGEST_SIGNING_KEY,
    INNGEST_API_URL,
    INNGEST_DEV_SERVER_URL,
    INNGEST_DEV_SERVER_PORT,
    INNGEST_ENV,
  } = envResult.data;
  const port = options.devPort || parseInt(INNGEST_DEV_SERVER_PORT || "8288", 10);
  return ApiConfigSchema.parse({
    signingKey: INNGEST_SIGNING_KEY,
    baseUrl:
      options.env === "dev"
        ? INNGEST_DEV_SERVER_URL || `http://localhost:${port}`
        : INNGEST_API_URL || "https://api.inngest.com",
    environmentSlug: options.environmentSlug ?? INNGEST_ENV,
  });
}

export function validateRunId(runId: string): boolean {
  // Inngest run IDs are typically ULID format (26 characters)
  return /^[0-9A-HJKMNP-TV-Z]{26}$/.test(runId);
}

export function validateEventId(eventId: string): boolean {
  // Inngest event IDs are typically ULID format (26 characters)
  return /^[0-9A-HJKMNP-TV-Z]{26}$/.test(eventId);
}
