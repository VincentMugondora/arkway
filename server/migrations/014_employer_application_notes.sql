-- Recruiter-only internal notes on applications, separate from the professional's private note.
ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS employer_note text NOT NULL DEFAULT '' CHECK (char_length(employer_note) <= 2000);
