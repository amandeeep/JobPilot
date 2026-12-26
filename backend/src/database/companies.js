import { createReadStream } from "node:fs";
import { dirname, join } from "node:path";
import csv from "csv-parser";
import { defaults } from "../api.provider/defaults.js";
import { loadTokens } from "../api.provider/utils.js";

const directories = [
  ["greenhouse", defaults.greenhouseTokensPath],
  ["lever", defaults.leverTokensPath, defaults.leverEuTokensPath],
  ["ashby", defaults.ashbyTokensPath],
  ["smartrecruiters", defaults.smartRecruitersTokensPath],
];

export function companyKey(source, token, name, country) {
  // A name or a slug alone is not a reliable cross-provider identity.
  const normalized = name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  return JSON.stringify(country
    ? [normalized, token.toLowerCase(), country]
    : [source, token]);
}

export async function readCompanies() {
  const companies = new Map();
  const boards = [];
  for (const [source, ...paths] of directories) {
    const tokens = paths.flatMap(loadTokens);
    const remaining = new Map(tokens.map((token) => [token.toLowerCase(), token]));
    if (remaining.size !== tokens.length) throw new Error(`Ambiguous ${source} board tokens`);

    const path = join(dirname(paths[0]), `companies-using-${source}.csv`);
    // The CSVs have a UTF-8 BOM on the first header.
    const parser = csv({ strict: true, mapHeaders: ({ header }) => header.trim() });
    createReadStream(path).on("error", (error) => parser.destroy(error)).pipe(parser);
    for await (const row of parser) {
      const url = new URL(row.careers_page);
      const slug = decodeURIComponent(url.pathname.split("/")[1]).toLowerCase();
      const token = remaining.get(slug);
      const name = row.company.trim();
      if (!token || !name || row.ats.toLowerCase() !== source) {
        throw new Error(`Invalid or duplicate ${source} company: ${row.careers_page}`);
      }
      remaining.delete(slug);
      const country = row.main_country.trim().toUpperCase() || null;
      const website = row.website.trim() || null;
      const key = companyKey(source, token, name, country);
      const company = companies.get(key);
      if (!company) {
        companies.set(key, { company_key: key, name, country, website });
      } else if (!company.website) {
        company.website = website;
      } else if (website && new URL(website).hostname !== new URL(company.website).hostname) {
        throw new Error(`Conflicting company domains for ${name} on ${source}`);
      }
      boards.push({ source, board_token: token, careers_url: url.href, company_key: key });
    }
    if (remaining.size) throw new Error(`${remaining.size} missing ${source} CSV entries`);
  }
  return { companies: [...companies.values()], boards };
}

export async function importCompanies(client, { companies, boards }) {
  await client.query(
    `INSERT INTO companies (company_key, name, website, country)
     SELECT company_key, name, website, country
     FROM jsonb_to_recordset($1) AS c(company_key text, name text, website text, country text)
     ON CONFLICT (company_key) DO UPDATE SET
       name = EXCLUDED.name, website = EXCLUDED.website, country = EXCLUDED.country
     WHERE (companies.name, companies.website, companies.country)
       IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.website, EXCLUDED.country)`,
    [JSON.stringify(companies)]
  );
  await client.query(
    `INSERT INTO company_providers (source, board_token, company_id, careers_url)
     SELECT b.source, b.board_token, c.id, b.careers_url
     FROM jsonb_to_recordset($1) AS b(source text, board_token text, company_key text, careers_url text)
     JOIN companies c USING (company_key)
     ON CONFLICT (source, board_token) DO UPDATE SET
       company_id = EXCLUDED.company_id, careers_url = EXCLUDED.careers_url
     WHERE (company_providers.company_id, company_providers.careers_url)
       IS DISTINCT FROM (EXCLUDED.company_id, EXCLUDED.careers_url)`,
    [JSON.stringify(boards)]
  );
}

// Commit in bounded batches. Re-running after an interruption skips linked rows.
export async function backfillJobs(client, batchSize = 10000) {
  let lastId = "0";
  let total = 0;
  while (true) {
    const { rows: [batch] } = await client.query(
      `WITH batch AS (
         SELECT id, source, board_token FROM jobs WHERE id > $1 ORDER BY id LIMIT $2
       ), linked AS (
         UPDATE jobs j SET company_id = cp.company_id
         FROM batch b JOIN company_providers cp USING (source, board_token)
         WHERE j.id = b.id AND j.source = b.source AND j.board_token = b.board_token
           AND j.company_id IS DISTINCT FROM cp.company_id
         RETURNING j.id
       )
       SELECT max(id) AS last_id, count(*)::int AS scanned,
              (SELECT count(*)::int FROM linked) AS linked FROM batch`,
      [lastId, batchSize]
    );
    total += batch.linked;
    if (batch.scanned < batchSize) return total;
    lastId = batch.last_id;
  }
}
