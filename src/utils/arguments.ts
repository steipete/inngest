import { InvalidArgumentError } from "commander";

// Commander consumes the next flag as a required value when a shell argument disappears.
export function scopeValue(value: string): string {
  if (!value.trim() || value.startsWith("--") || /^-[a-z]$/i.test(value)) {
    throw new InvalidArgumentError("Expected a non-blank value, not another option.");
  }
  return value;
}
