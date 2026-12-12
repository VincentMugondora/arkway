-- The original file of a CV that was uploaded (PDF or DOCX), kept so the person can download it.
-- Removed with its CV. Uploads are limited to 5 MB by the API.
CREATE TABLE cv_files (
  cv_id         bigint PRIMARY KEY REFERENCES cvs (id) ON DELETE CASCADE,
  file_name     text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  content_type  text NOT NULL CHECK (content_type IN (
                  'application/pdf',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  size_bytes    integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  data          bytea NOT NULL,
  uploaded_at   timestamptz NOT NULL DEFAULT now()
);
