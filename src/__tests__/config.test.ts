import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConfig, validateEventId, validateRunId } from "../utils/config.js";

describe("production .env loading", () => {
  it.each([false, true])(
    "preserves quiet output and precedence with a supplied key: %s",
    async (hasKey) => {
      const cwd = mkdtempSync(join(tmpdir(), "inngest-env-"));
      const originalEnv = process.env;
      const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(cwd);
      const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        writeFileSync(
          join(cwd, ".env"),
          "INNGEST_SIGNING_KEY=synthetic-file-key\nINNGEST_API_URL=https://file.example\nINNGEST_ENV=file-env\n",
        );
        process.env = {
          NODE_ENV: "production",
          INNGEST_API_URL: "https://existing.example",
          ...(hasKey ? { INNGEST_SIGNING_KEY: "synthetic-env-key" } : {}),
        };
        vi.resetModules();
        const { getConfig: readConfig } = await import("../utils/config.js");
        expect(readConfig()).toEqual({
          signingKey: hasKey ? "synthetic-env-key" : "synthetic-file-key",
          baseUrl: "https://existing.example",
          ...(hasKey ? {} : { environmentSlug: "file-env" }),
        });
        expect(logSpy).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        process.env = originalEnv;
        cwdSpy.mockRestore();
        logSpy.mockRestore();
        errorSpy.mockRestore();
        vi.resetModules();
        rmSync(cwd, { recursive: true, force: true });
      }
    },
  );
});

describe("Config Utils", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("getConfig", () => {
    it("should return config with signing key", () => {
      process.env.INNGEST_SIGNING_KEY = "test-key";

      const config = getConfig();

      expect(config.signingKey).toBe("test-key");
      expect(config.baseUrl).toBe("https://api.inngest.com");
    });

    it("should use custom base URL when provided", () => {
      process.env.INNGEST_SIGNING_KEY = "test-key";
      process.env.INNGEST_API_URL = "https://api.example.com";

      const config = getConfig();

      expect(config.signingKey).toBe("test-key");
      expect(config.baseUrl).toBe("https://api.example.com");
    });

    it("should throw error when signing key is missing", () => {
      delete process.env.INNGEST_SIGNING_KEY;

      expect(() => getConfig()).toThrow(/Missing INNGEST_SIGNING_KEY environment variable/);
    });

    it("should throw error when signing key is empty", () => {
      process.env.INNGEST_SIGNING_KEY = "";

      expect(() => getConfig()).toThrow(/Missing INNGEST_SIGNING_KEY environment variable/);
    });

    it("should throw error when base URL is invalid", () => {
      process.env.INNGEST_SIGNING_KEY = "test-key";
      process.env.INNGEST_API_URL = "not-a-url";

      expect(() => getConfig()).toThrow(/Environment validation failed/);
    });

    it.each(["", "   "])("rejects a blank INNGEST_ENV: %j", (value) => {
      process.env.INNGEST_SIGNING_KEY = "test-key";
      process.env.INNGEST_ENV = value;
      expect(() => getConfig()).toThrow(/INNGEST_ENV/);
    });

    it("should read environment slug from env variable", () => {
      process.env.INNGEST_SIGNING_KEY = "test-key";
      process.env.INNGEST_ENV = "branch/my-feature";

      const config = getConfig();

      expect(config.environmentSlug).toBe("branch/my-feature");
    });

    it("should prefer explicit environment slug option", () => {
      process.env.INNGEST_SIGNING_KEY = "test-key";
      process.env.INNGEST_ENV = "branch/from-env";

      const config = getConfig({ environmentSlug: "branch/from-option" });

      expect(config.environmentSlug).toBe("branch/from-option");
    });
  });

  describe("validateRunId", () => {
    it("should validate correct ULID format", () => {
      const validRunId = "01HWAVJ8ASQ5C3FXV32JS9DV9Q";
      expect(validateRunId(validRunId)).toBe(true);
    });

    it("should reject too short IDs", () => {
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV")).toBe(false);
    });

    it("should reject too long IDs", () => {
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV9QX")).toBe(false);
    });

    it("should reject IDs with invalid characters", () => {
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV9I")).toBe(false); // Contains 'I'
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV9L")).toBe(false); // Contains 'L'
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV9O")).toBe(false); // Contains 'O'
      expect(validateRunId("01HWAVJ8ASQ5C3FXV32JS9DV9U")).toBe(false); // Contains 'U'
    });

    it("should reject lowercase characters", () => {
      expect(validateRunId("01hwavj8asq5c3fxv32js9dv9q")).toBe(false);
    });

    it("should reject empty string", () => {
      expect(validateRunId("")).toBe(false);
    });
  });

  describe("validateEventId", () => {
    it("should validate correct ULID format", () => {
      const validEventId = "01HWAVEB858VPPX47Z65GR6P6R";
      expect(validateEventId(validEventId)).toBe(true);
    });

    it("should reject invalid formats", () => {
      expect(validateEventId("invalid-id")).toBe(false);
      expect(validateEventId("")).toBe(false);
      expect(validateEventId("01HWAVEB858VPPX47Z65GR6P6")).toBe(false); // Too short
    });
  });
});
