import type { InngestClient } from "../api/client.js";
import { validateRunId } from "./config.js";

export async function ensureRun(client: InngestClient, identifier: string) {
  if (validateRunId(identifier)) return client.getRun(identifier);
  const run = await client.findRunByPartialId(identifier);
  if (run) return run;

  throw new Error(
    `Run not found with ID "${identifier}". Please provide either:\n` +
      "  • Full run ID (26 characters): 01K4Z25NHYZFHPRKED1TV8410X\n" +
      "  • Partial ID from table (12+ characters): RKED1TV8410X\n\n" +
      '💡 Use "inngest list" to see available runs.',
  );
}
