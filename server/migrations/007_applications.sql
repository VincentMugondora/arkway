-- A professional's application to a job. The job's title, company and the CV label are copied
-- here when the application is made, so the record still reads correctly after a job closes
-- or a CV is renamed.
CREATE TABLE applications (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- The API job id: an employer job id, or EXTERNAL_ID_OFFSET + an imported listing id.
  job_id      bigint NOT NULL,
  job_title   text NOT NULL,
  company     text NOT NULL,
  source      text NOT NULL,
  method      text NOT NULL CHECK (method IN ('Direct', 'External')),
  cv_id       bigint REFERENCES cvs (id) ON DELETE SET NULL,
  cv_label    text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'Submitted' CHECK (status IN (
                'Draft', 'Submitted', 'Under Review', 'Shortlisted', 'Interview',
                'Successful', 'Unsuccessful', 'Withdrawn')),
  note        text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  applied_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, job_id)
);

CREATE INDEX applications_user_applied_idx ON applications (user_id, applied_at DESC);
