import fs from "node:fs";
import { defaults } from "./defaults.greenhouse.js";
import { pool } from "../../configs/postgres.dp.js";
import { getLastAttempts, recordFailure, saveBoardJobs } from "./repository.greenhouse.js";
import * as greenhouse from "./greenhouse.js";
import { sleep } from "./utils.greenhouse.js";

// To add a source later, write src/providers/<name>.js and add it here.
const providers = [greenhouse];

let stopping = false;
let busy = false;

function shutdown() {
  stopping = true;
  if (!busy) pool.end().finally(() => process.exit(0));
  // if busy, the loop below stops after the current batch
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

function loadTokens() {
  const tokens = JSON.parse(fs.readFileSync(defaults.tokensPath, "utf-8"));
  return [...new Set(tokens)];
}

// Companies never fetched come first, then the ones refreshed longest ago.
async function getDueTokens(provider) {
  const attempts = await getLastAttempts(provider.source);
  const cutoff = Date.now() - defaults.refreshEveryMinutes * 60_000;

  return loadTokens()
    .filter((token) => !attempts.has(token) || new Date(attempts.get(token)).getTime() < cutoff)
    .sort((a, b) => (attempts.get(a)?.getTime() ?? 0) - (attempts.get(b)?.getTime() ?? 0));
}

async function syncProvider(provider) {
  const due = await getDueTokens(provider);
  if (!due.length) return 0;

  console.log(`[${provider.source}] ${due.length} companies due`);
  let done = 0;

  for (let i = 0; i < due.length && !stopping; i += defaults.batchSize) {
    const batch = due.slice(i, i + defaults.batchSize);

    // allSettled: one failing company does not stop the others
    const results = await Promise.allSettled(batch.map((token) => provider.fetchJobs(token)));

    for (const [index, result] of results.entries()) {
      const token = batch[index];
      try {
        if (result.status === "rejected") throw result.reason;
        await saveBoardJobs(provider.source, token, result.value);
      } catch (error) {
        console.warn(`[${provider.source}] ${token} failed: ${error.message}`);
        await recordFailure(provider.source, token, error.message).catch(() => {});
      }
    }

    done += batch.length;
    console.log(`[${provider.source}] ${done}/${due.length} done`);
    await sleep(defaults.batchDelayMs);
  }

  return done;
}

async function main() {
  console.log(`Worker started. Each company is refreshed every ${defaults.refreshEveryMinutes} minutes.`);

  while (!stopping) {
    let worked = 0;
    busy = true;
    try {
      for (const provider of providers) worked += await syncProvider(provider);
    } catch (error) {
      console.error("Sync pass failed:", error.message);
    }
    busy = false;

    if (stopping) break;
    if (!worked) await sleep(defaults.idleSleepMs); // nothing due: check again in a minute
  }

  await pool.end();
}

main();