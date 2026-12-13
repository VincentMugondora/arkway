-- Allows external job applications to be recorded as 'Clicked Apply' as soon as the user
-- clicks the Apply link to open the external listing.
ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check CHECK (status IN (
  'Draft', 'Clicked Apply', 'Submitted', 'Under Review', 'Shortlisted', 'Interview',
  'Successful', 'Unsuccessful', 'Withdrawn'
));
