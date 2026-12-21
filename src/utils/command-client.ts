import type { Command } from "commander";
import { InngestClient } from "../api/client.js";
import { getConfig } from "../utils/config.js";

export function commandClient(command: Command, verbose = false): InngestClient {
  const { env, devPort, envSlug } = command.parent?.opts() ?? {};
  return new InngestClient(getConfig({ env, devPort, environmentSlug: envSlug }), { verbose });
}
