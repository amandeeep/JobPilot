import { defaults } from "./defaults.js";
import { pool, retryOnDisconnect, withTransaction } from "../configs/postgres.db.js";

// The standalone queries below are reads or repeatable writes.
function boardQuery(sql, params) {
  return retryOnDisconnect(params[0], () => pool.query(sql, params));
}

// token -> { at, error } of the last attempt, for every company we have tried before
export async function getLastAttempts(source) {
  const { rows } = await boardQuery(
    "SELECT board_token, last_attempt_at, last_error FROM board_sync WHERE source = $1",
    [source]
  );
  return new Map(rows.map((row) => [row.board_token, { at: row.last_attempt_at, error: row.last_error }]));
}

// Saves all jobs of one company and closes the ones that disappeared,
// in a single transaction: either everything is saved or nothing.
export async function saveBoardJobs(source, boardToken, jobList) {
  const byId = new Map(jobList.map((job) => [job.source_job_id, job]));
  const jobs = [...byId.values()];

  return retryOnDisconnect(`${source}/${boardToken}`, () => withTransaction(async (client) => {
    for (let i = 0; i < jobs.length; i += defaults.insertChunk) {
      const chunk = jobs.slice(i, i + defaults.insertChunk);
      const col = (key) => chunk.map((job) => job[key]);

      await client.query(
        `INSERT INTO jobs (source, board_token, source_job_id, company_id, company, title, location,
                           workplace_type, language, posted_at, apply_url, fingerprint,
                           last_seen_at, is_active)
         SELECT $1::text, $2::text, u.source_job_id,
                (SELECT company_id FROM company_providers WHERE source = $1 AND board_token = $2),
                u.company, u.title, u.location,
                u.workplace_type, u.language, u.posted_at, u.apply_url, u.fingerprint,
                now(), true
         FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
                     $8::text[], $9::timestamptz[], $10::text[], $11::text[])
              AS u(source_job_id, company, title, location, workplace_type, language,
                   posted_at, apply_url, fingerprint)
         ON CONFLICT (source, source_job_id) DO UPDATE SET
           board_token = EXCLUDED.board_token,
           company_id = EXCLUDED.company_id,
           company = EXCLUDED.company,
           title = EXCLUDED.title,
           location = EXCLUDED.location,
           workplace_type = EXCLUDED.workplace_type,
           language = EXCLUDED.language,
           posted_at = EXCLUDED.posted_at,
           apply_url = EXCLUDED.apply_url,
           fingerprint = EXCLUDED.fingerprint,
           is_active = true
         -- Unchanged jobs are skipped, so a refresh only writes what really changed.
         -- (last_seen_at is therefore only set when a job is first inserted.)
         WHERE (jobs.board_token, jobs.company_id, jobs.company, jobs.title, jobs.location, jobs.workplace_type, jobs.language,
                jobs.posted_at, jobs.apply_url, jobs.fingerprint, jobs.is_active)
           IS DISTINCT FROM
               (EXCLUDED.board_token, EXCLUDED.company_id, EXCLUDED.company, EXCLUDED.title, EXCLUDED.location, EXCLUDED.workplace_type,
                EXCLUDED.language, EXCLUDED.posted_at, EXCLUDED.apply_url, EXCLUDED.fingerprint, true)`,
        [
          source, boardToken,
          col("source_job_id"), col("company"), col("title"), col("location"),
          col("workplace_type"), col("language"), col("posted_at"),
          col("apply_url"), col("fingerprint"),
        ]
      );
    }

    // Jobs we stored earlier but the company no longer lists are closed
    const closed = await client.query(
      `UPDATE jobs SET is_active = false
       WHERE source = $1 AND board_token = $2 AND is_active
         AND source_job_id <> ALL($3::text[])`,
      [source, boardToken, jobs.map((job) => job.source_job_id)]
    );

    await client.query(
      `INSERT INTO board_sync (source, board_token, last_attempt_at, last_synced_at, job_count, last_error)
       VALUES ($1, $2, now(), now(), $3, NULL)
       ON CONFLICT (source, board_token) DO UPDATE SET
         last_attempt_at = now(), last_synced_at = now(),
         job_count = EXCLUDED.job_count, last_error = NULL`,
      [source, boardToken, jobs.length]
    );

    return { saved: jobs.length, closed: closed.rowCount };
  }));
}

// A failed fetch never closes any jobs by itself; we only remember the error and retry later.
// (The one exception is a 404, handled by closeBoard below.)
export async function recordFailure(source, boardToken, message) {
  await boardQuery(
    `INSERT INTO board_sync (source, board_token, last_attempt_at, last_error)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (source, board_token) DO UPDATE SET
       last_attempt_at = now(), last_error = EXCLUDED.last_error`,
    [source, boardToken, message]
  );
}

// The company's board no longer exists (HTTP 404): close everything we stored for it.
export async function closeBoard(source, boardToken) {
  await boardQuery(
    "UPDATE jobs SET is_active = false WHERE source = $1 AND board_token = $2 AND is_active",
    [source, boardToken]
  );
}
