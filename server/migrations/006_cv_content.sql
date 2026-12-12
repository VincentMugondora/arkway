-- The content of each CV: personal details, summary, experience, education, skills and template.
ALTER TABLE cvs ADD COLUMN content jsonb NOT NULL DEFAULT '{}'::jsonb;
