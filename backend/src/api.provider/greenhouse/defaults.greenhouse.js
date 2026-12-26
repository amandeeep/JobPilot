import { fileURLToPath } from "node:url";

export const defaults = {
  tokensPath: fileURLToPath(new URL("./files/greenhouse_board_tokens.json", import.meta.url)),
  greenhouseApiUrl: "https://boards-api.greenhouse.io/v1/boards",
  leverApiUrlGlobal: "https://api.lever.co/v0/postings",
  leverApiUrlEu: "https://api.eu.lever.co/v0/postings",
  batchSize: 10,
  refreshEveryMinutes: 30,
  batchDelayMs: 200,
  idleSleepMs: 60_000,
  requestTimeoutMs: 15_000,
  maxAttempts: 3,
  insertChunk: 500,
};
