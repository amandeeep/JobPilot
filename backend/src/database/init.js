import { readFile } from "node:fs/promises";
import { pool, withTransaction } from "../configs/postgres.db.js";
import { backfillJobs, importCompanies, readCompanies } from "./companies.js";

async function initialize() {
  const catalog = await readCompanies();
  const schema = await readFile(new URL("./schema.pg.sql", import.meta.url), "utf8");
  await withTransaction(async (client) => {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query(schema);
    await importCompanies(client, catalog);
  });
  console.log(`Imported ${catalog.companies.length} companies and ${catalog.boards.length} boards.`);
  const updated = await backfillJobs(pool);
  console.log(`Updated company IDs on ${updated} jobs.`);
}

try {
  await initialize();
} catch (error) {
  console.error("Database setup failed:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
