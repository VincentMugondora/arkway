-- Jobs imported from other job sites. Each row links back to the original advert (apply_url).
-- The sync script (server/src/sync-external-jobs.ts) keeps these rows up to date.
CREATE TABLE external_jobs (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source          text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 60),
  external_id     text NOT NULL CHECK (char_length(external_id) BETWEEN 1 AND 200),
  title           text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  company         text NOT NULL CHECK (char_length(company) BETWEEN 1 AND 200),
  location        text NOT NULL CHECK (char_length(location) BETWEEN 1 AND 200),
  employment_type text CHECK (employment_type IN ('Full-time', 'Part-time', 'Contract', 'Internship')),
  work_mode       text CHECK (work_mode IN ('Remote', 'Hybrid', 'On-site')),
  category        text NOT NULL,
  experience_level text CHECK (experience_level IN ('Entry level', 'Mid-level', 'Senior', 'Leadership')),
  skills          text[] NOT NULL DEFAULT '{}',
  description     text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 2000),
  apply_url       text NOT NULL CHECK (apply_url LIKE 'https://%'),
  posted_at       timestamptz,
  status          text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Closed')),
  last_seen_at    timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_id)
);

CREATE INDEX external_jobs_status_idx ON external_jobs (status, posted_at DESC);
