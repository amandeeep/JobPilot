import { fileURLToPath } from "node:url";

export const defaults = {
  tokensPath: fileURLToPath(new URL("./files/greenhouse_board_tokens.json", import.meta.url)),
  greenhouseApiUrl: "https://boards-api.greenhouse.io/v1/boards",
  batchSize: 5,
  refreshEveryMinutes: 30,
  batchDelayMs: 300,
  idleSleepMs: 60_000,
  requestTimeoutMs: 15_000,
  maxAttempts: 3,
  insertChunk: 500,
};
