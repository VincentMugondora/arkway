-- Structured professional profile sections and employer visibility preference.
CREATE TABLE professional_profiles (
  user_id              uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  visible_to_employers boolean NOT NULL DEFAULT false,
  experience           jsonb NOT NULL DEFAULT '[]'::jsonb,
  education            jsonb NOT NULL DEFAULT '[]'::jsonb,
  projects             jsonb NOT NULL DEFAULT '[]'::jsonb,
  certifications       jsonb NOT NULL DEFAULT '[]'::jsonb,
  portfolio_links      text NOT NULL DEFAULT '' CHECK (char_length(portfolio_links) <= 500),
  languages            text NOT NULL DEFAULT '' CHECK (char_length(languages) <= 300),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
