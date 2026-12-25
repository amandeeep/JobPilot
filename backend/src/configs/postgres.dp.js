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