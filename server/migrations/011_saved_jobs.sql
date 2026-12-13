-- Saved (bookmarked) jobs for a professional. Stores the public API job id
-- (internal job id, or EXTERNAL_ID_OFFSET + external_jobs.id).
CREATE TABLE saved_jobs (
  user_id  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  job_id   bigint NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, job_id)
);

CREATE INDEX saved_jobs_user_saved_idx ON saved_jobs (user_id, saved_at DESC);
