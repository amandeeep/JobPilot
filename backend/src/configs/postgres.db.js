import pg from "pg";
import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";

const connectionString = process.env.DATABASE_PG_NEON;
if (!connectionString) {
  throw new Error("Missing DATABASE_PG_NEON in .env");
}

export const pool = new pg.Pool({
  connectionString,
  connectionTimeoutMillis: 10000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});

// pg-pool removes its idle error listener while a client is checked out.
// Attach once per connection, including the gaps between transaction queries.
const disconnects = new WeakMap();
pool.on("connect", (client) => {
  client.on("error", (error) => {
    if (!disconnects.has(client)) disconnects.set(client, error);
  });
});
pool.on("error", (error) => console.error("Idle database client error:", error.message));

const transientCodes = new Set([
  "ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "EAI_AGAIN",
  "08000", "08001", "08003", "08006", "57P01", "57P02", "57P03",
]);

function isDisconnect(error) {
  return transientCodes.has(error.code) ||
    error.message === "Connection terminated unexpectedly" ||
    error.message === "Connection terminated due to connection timeout";
}

// Only replay idempotent operations. A lost COMMIT response can mean the write succeeded.
export async function retryOnDisconnect(label, operation) {
  const maxAttempts = 3;
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isDisconnect(error) || attempt >= maxAttempts) throw error;
      const wait = 500 * 2 ** (attempt - 1) + Math.floor(Math.random() * 250);
      console.warn(`[${label}] Database connection lost (${error.code || error.message}). Retrying ${attempt + 1}/${maxAttempts} in ${wait}ms.`);
      await delay(wait);
    }
  }
}

export async function withTransaction(work) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    const failure = disconnects.get(client) ?? error;
    discard = disconnects.has(client) || isDisconnect(failure);
    if (!discard) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        discard = true;
        console.error("Database rollback failed:", rollbackError.message);
      }
    }
    throw failure;
  } finally {
    client.release(discard || disconnects.has(client));
  }
}
