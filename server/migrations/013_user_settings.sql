-- Notification preferences per user.
CREATE TABLE user_settings (
  user_id               uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  email_alerts          boolean NOT NULL DEFAULT true,
  application_reminders boolean NOT NULL DEFAULT true,
  vacancy_changes       boolean NOT NULL DEFAULT true,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
