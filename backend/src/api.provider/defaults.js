import { fileURLToPath } from "node:url";

export const defaults = {
  greenhouseTokensPath: fileURLToPath(new URL("./greenhouse/files/greenhouse_board_tokens.json", import.meta.url)),
  leverTokensPath: fileURLToPath(new URL("./lever/files/lever_slugs.json", import.meta.url)),
  leverEuTokensPath: fileURLToPath(new URL("./lever/files/lever_eu_slugs.json", import.meta.url)),
  ashbyTokensPath: fileURLToPath(new URL("./ashby/file/ashby_companies.json", import.meta.url)),
  smartRecruitersTokensPath: fileURLToPath(new URL("./smartRecruiters/file/smartrecruiters_companies.json", import.meta.url)),
  leverPageSize: 100,
  leverMaxPages: 100,
  smartRecruitersPageSize: 100,
  smartRecruitersMaxPages: 200, // 20,000 jobs per company is the ceiling
  greenhouseApiUrl: "https://boards-api.greenhouse.io/v1/boards",
  leverApiUrlGlobal: "https://api.lever.co/v0/postings",
  leverApiUrlEu: "https://api.eu.lever.co/v0/postings",
  ashbyApiUrl: "https://api.ashbyhq.com/posting-api/job-board",
  smartRecruitersApiUrl: "https://api.smartrecruiters.com/v1/companies",
  batchSize: 10,
  refreshEveryMinutes: 30,
  deadBoardRetryDays: 7, // a company that returned 404 is only retried this often
  batchDelayMs: 200,
  idleSleepMs: 60_000,
  requestTimeoutMs: 15_000,
  maxAttempts: 3,
  insertChunk: 500,
};
