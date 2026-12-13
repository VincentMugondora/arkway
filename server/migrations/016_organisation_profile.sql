ALTER TABLE organisations
  ADD COLUMN IF NOT EXISTS description   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS culture_note  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';
