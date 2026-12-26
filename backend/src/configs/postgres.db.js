import pg from "pg";
import "dotenv/config";
const connectionString = process.env.DATABASE_PG_NEON;
if (!connectionString) {
  throw new Error("Missing DATABASE_PG_NEON in .env");
}

export const pool = new pg.Pool({
  connectionString,
  connectionTimeoutMillis: 10000,
});

// Neon closes idle connections. Without this handler, that event crashes Node.
pool.on("error", (error) => console.error("Idle database client error:", error.message));
