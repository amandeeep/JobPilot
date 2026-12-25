-- Run once:  psql "$DATABASE_URL" -f sql/schema.sql

CREATE TABLE IF NOT EXISTS jobs (
  id            BIGSERIAL PRIMARY KEY,
  source        TEXT NOT NULL,            -- 'greenhouse', later 'lever', ...
  board_token   TEXT NOT NULL,            -- company id inside that source
  source_job_id TEXT NOT NULL,
  company       TEXT NOT NULL,
  title         TEXT NOT NULL,
  location      TEXT,
  is_remote     BOOLEAN,
  salary_min    INTEGER,
  salary_max    INTEGER,
  currency      TEXT,
  posted_at     TIMESTAMPTZ,
  apply_url     TEXT NOT NULL,
  description   TEXT,
  fingerprint   TEXT NOT NULL,            -- used later to find duplicates across sources
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_active     BOOLEAN NOT NULL DEFAULT true,
  search        tsvector GENERATED ALWAYS AS (to_tsvector('english', title)) STORED,
  UNIQUE (source, source_job_id)
);

CREATE INDEX IF NOT EXISTS jobs_search_idx      ON jobs USING GIN (search);
CREATE INDEX IF NOT EXISTS jobs_posted_idx      ON jobs (posted_at DESC) WHERE is_active;
CREATE INDEX IF NOT EXISTS jobs_fingerprint_idx ON jobs (fingerprint);
CREATE INDEX IF NOT EXISTS jobs_board_idx       ON jobs (source, board_token);

-- One row per company: tracks when it was last refreshed, so the worker
-- knows what is due and can continue where it stopped after a crash.
CREATE TABLE IF NOT EXISTS board_sync (
  source          TEXT NOT NULL,
  board_token     TEXT NOT NULL,
  last_attempt_at TIMESTAMPTZ,
  last_synced_at  TIMESTAMPTZ,
  job_count       INTEGER,
  last_error      TEXT,
  PRIMARY KEY (source, board_token)
);