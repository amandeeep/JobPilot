import { defaults } from "./defaults.greenhouse.js";
import { pool } from "../../configs/postgres.dp.js";

// token -> time of last attempt, for every company we have tried before
export async function getLastAttempts(source) {
  const { rows } = await pool.query(
    "SELECT board_token, last_attempt_at FROM board_sync WHERE source = $1",
    [source]
  );
  return new Map(rows.map((row) => [row.board_token, row.last_attempt_at]));
}

// Saves all jobs of one company and closes the ones that disappeared,
// in a single transaction: either everything is saved or nothing.
export async function saveBoardJobs(source, boardToken, jobList) {
  const byId = new Map(jobList.map((job) => [job.source_job_id, job]));
  const jobs = [...byId.values()];

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (let i = 0; i < jobs.length; i += defaults.insertChunk) {
      const chunk = jobs.slice(i, i + defaults.insertChunk);
      const col = (key) => chunk.map((job) => job[key]);

      await client.query(
        `INSERT INTO jobs (source, board_token, source_job_id, company, title, location,
                           workplace_type, language, posted_at, apply_url, fingerprint,
                           last_seen_at, is_active)
         SELECT $1::text, $2::text, u.source_job_id, u.company, u.title, u.location,
                u.workplace_type, u.language, u.posted_at, u.apply_url, u.fingerprint,
                now(), true
         FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
                     $8::text[], $9::timestamptz[], $10::text[], $11::text[])
              AS u(source_job_id, company, title, location, workplace_type, language,
                   posted_at, apply_url, fingerprint)
         ON CONFLICT (source, source_job_id) DO UPDATE SET
           company = EXCLUDED.company,
           title = EXCLUDED.title,
           location = EXCLUDED.location,
           workplace_type = EXCLUDED.workplace_type,
           language = EXCLUDED.language,
           posted_at = EXCLUDED.posted_at,
           apply_url = EXCLUDED.apply_url,
           fingerprint = EXCLUDED.fingerprint,
           last_seen_at = now(),
           is_active = true`,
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

    await client.query("COMMIT");
    return { saved: jobs.length, closed: closed.rowCount };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// A failed fetch never closes any jobs; we only remember the error and retry later.
export async function recordFailure(source, boardToken, message) {
  await pool.query(
    `INSERT INTO board_sync (source, board_token, last_attempt_at, last_error)
     VALUES ($1, $2, now(), $3)
     ON CONFLICT (source, board_token) DO UPDATE SET
       last_attempt_at = now(), last_error = EXCLUDED.last_error`,
    [source, boardToken, message]
  );
}
