-- Step 5: job listings.

-- Jobs posted by an employer organisation. Only the owner's organisation can change a job.
-- Applicant counts arrive with the applications step; until then no applications exist.
CREATE TABLE jobs (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organisation_id  uuid NOT NULL REFERENCES organisations (id) ON DELETE CASCADE,
  title            text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  description      text NOT NULL CHECK (char_length(description) BETWEEN 10 AND 5000),
  location         text NOT NULL CHECK (char_length(location) BETWEEN 2 AND 120),
  work_mode        text NOT NULL CHECK (work_mode IN ('Remote', 'Hybrid', 'On-site')),
  employment_type  text NOT NULL CHECK (employment_type IN ('Full-time', 'Part-time', 'Contract', 'Internship')),
  category         text NOT NULL,
  experience_level text NOT NULL CHECK (experience_level IN ('Entry level', 'Mid-level', 'Senior', 'Leadership')),
  skills           text[] NOT NULL DEFAULT '{}',
  deadline         date,
  status           text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Closed')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX jobs_status_created_idx ON jobs (status, created_at DESC);
CREATE INDEX jobs_organisation_idx ON jobs (organisation_id);
