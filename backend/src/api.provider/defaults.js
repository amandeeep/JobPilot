import { fileURLToPath } from "node:url";

export const defaults = {
  greenhouseTokensPath: fileURLToPath(new URL("./greenhouse/files/greenhouse_board_tokens.json", import.meta.url)),
  leverTokensPath: fileURLToPath(new URL("./lever/files/lever_slugs.json", import.meta.url)),
  leverEuTokensPath: fileURLToPath(new URL("./lever/files/lever_eu_slugs.json", import.meta.url)),
  leverPageSize: 100,
  leverMaxPages: 100,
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
