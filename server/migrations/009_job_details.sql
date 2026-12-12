-- Post Job details: salary range, number of positions and the descriptive sections of a listing.
-- All optional or defaulted, so existing listings stay valid.
ALTER TABLE jobs
  ADD COLUMN salary_min integer CHECK (salary_min IS NULL OR salary_min >= 0),
  ADD COLUMN salary_max integer CHECK (salary_max IS NULL OR salary_max >= 0),
  ADD COLUMN positions integer NOT NULL DEFAULT 1 CHECK (positions BETWEEN 1 AND 50),
  ADD COLUMN responsibilities text NOT NULL DEFAULT '' CHECK (char_length(responsibilities) <= 3000),
  ADD COLUMN qualifications text NOT NULL DEFAULT '' CHECK (char_length(qualifications) <= 3000),
  ADD COLUMN additional_instructions text NOT NULL DEFAULT '' CHECK (char_length(additional_instructions) <= 3000),
  ADD CONSTRAINT jobs_salary_range CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_min <= salary_max);
