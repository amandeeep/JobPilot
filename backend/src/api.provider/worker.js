import { setTimeout as delay } from "node:timers/promises";
import { pool } from "../configs/postgres.db.js";
import { defaults } from "./defaults.js";
import { closeBoard, getLastAttempts, recordFailure, saveBoardJobs } from "./repository.js";
import * as greenhouse from "./greenhouse/greenhouse.js";
import * as lever from "./lever/lever.js";
import * as ashby from "./ashby/ashby.js";
import * as smartRecruiters from "./smartRecruiters/smartRecruiters.js";

// To add a source: write <name>/<name>.js and add it to this list.
const providers = [greenhouse, lever, ashby, smartRecruiters];
const shutdown = new AbortController();
const { signal } = shutdown;
process.on("SIGINT", () => shutdown.abort());
process.on("SIGTERM", () => shutdown.abort());

// Never-fetched companies first, then the ones refreshed longest ago.
// Companies that returned 404 (board gone) are only retried rarely.
async function getDueTokens(provider) {
  const attempts = await getLastAttempts(provider.source);
  const now = Date.now();
  const refreshMs = defaults.refreshEveryMinutes * 60_000;
  const deadMs = defaults.deadBoardRetryDays * 86_400_000;
  const lastTime = (token) => attempts.get(token)?.at?.getTime() ?? 0;

  const isDue = (token) => {
    const last = attempts.get(token);
    if (!last?.at) return true;
    return now - last.at.getTime() >= (last.error === "HTTP 404" ? deadMs : refreshMs);
  };

  return provider.getTokens()
    .filter(isDue)
    .sort((a, b) => lastTime(a) - lastTime(b));
}

async function syncBatch(provider, batch) {
  const { source } = provider;
  const results = await Promise.allSettled(batch.map((token) => provider.fetchJobs(token)));
  for (const [index, result] of results.entries()) {
    const token = batch[index];
    try {
      if (result.status === "rejected") throw result.reason;
      await saveBoardJobs(source, token, result.value);
    } catch (error) {
      console.warn(`[${source}] ${token} failed: ${error.message}`);
      try {
        // Board is gone: its jobs are gone too. Any other error closes nothing.
        if (error.status === 404) await closeBoard(source, token);
        await recordFailure(source, token, error.message);
      } catch (dbError) {
        console.error(`[${source}] Could not record failure for ${token}: ${dbError.message}`);
      }
    }
  }
}

async function runProvider(provider) {
  const { source } = provider;
  while (!signal.aborted) {
    try {
      const due = await getDueTokens(provider);
      if (!due.length) {
        await delay(defaults.idleSleepMs, undefined, { signal });
        continue;
      }

      console.log(`[${source}] ${due.length} companies due`);
      for (let done = 0; done < due.length && !signal.aborted;) {
        const batch = due.slice(done, done + defaults.batchSize);
        await syncBatch(provider, batch);
        done += batch.length;
        console.log(`[${source}] ${done}/${due.length} done`);
        await delay(defaults.batchDelayMs, undefined, { signal });
      }
    } catch (error) {
      if (signal.aborted && error.name === "AbortError") return;
      console.error(`[${source}] Sync pass failed: ${error.message}`);
      await delay(defaults.idleSleepMs, undefined, { signal });
    }
  }
}

console.log(`Worker started: ${providers.map((p) => p.source).join(", ")}. Batch size: ${defaults.batchSize} per provider. Refresh every ${defaults.refreshEveryMinutes} minutes.`);
// Wait for both providers to finish their in-flight batches before closing the pool.
const results = await Promise.allSettled(providers.map(runProvider));
for (const result of results) {
  if (result.status === "rejected" && result.reason.name !== "AbortError") {
    console.error("Provider stopped:", result.reason.message);
    process.exitCode = 1;
  }
}
await pool.end();
