-- A professional's CV versions. Each CV belongs to one user and is removed with that user.
CREATE TABLE cvs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  target      text NOT NULL DEFAULT '' CHECK (char_length(target) <= 120),
  kind        text NOT NULL DEFAULT 'Original' CHECK (kind IN ('Original', 'Tailored', 'General', 'Duplicate')),
  status      text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Primary', 'Ready', 'Needs review', 'Draft')),
  version     integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX cvs_user_updated_idx ON cvs (user_id, updated_at DESC);
