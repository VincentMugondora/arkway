CREATE TABLE IF NOT EXISTS employer_shortlist (
  organisation_id uuid NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  list_name       text NOT NULL DEFAULT 'All saved talent',
  note            text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organisation_id, professional_id)
);

CREATE INDEX IF NOT EXISTS employer_shortlist_org_created_idx
  ON employer_shortlist (organisation_id, created_at DESC);
