import type { InngestClient } from "../api/client.js";
import type { InngestRun } from "../api/types.js";

const SAFETY_LIMIT = 1000;
type Query = NonNullable<Parameters<InngestClient["listRuns"]>[0]>;

export async function collectRuns(
  client: InngestClient,
  query: Query,
  all: boolean,
  onProgress?: (message: string) => void,
) {
  const runs: InngestRun[] = [];
  const page = { ...query };
  if (all) page.limit = 100;

  while (true) {
    const { data, has_more, cursor } = await client.listRuns({ ...page });
    runs.push(...data);
    const nextCursor = has_more && cursor ? cursor : null;
    if (!all || !nextCursor) return { runs, nextCursor };

    onProgress?.(`Fetched ${runs.length} runs, continuing...`);
    if (runs.length >= SAFETY_LIMIT) {
      onProgress?.(`Reached maximum of ${SAFETY_LIMIT} runs for safety`);
      return { runs, nextCursor };
    }
    page.cursor = nextCursor;
  }
}
