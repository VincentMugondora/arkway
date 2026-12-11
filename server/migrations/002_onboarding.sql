-- Step 2: role selection and onboarding.

-- Professional onboarding progress. Saved after each step so people can stop and resume.
-- `data` holds the answers from steps 2 to 4, validated by the API before saving.
CREATE TABLE professional_onboarding (
  user_id      uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  step         integer NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 5),
  data         jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Employer organisation, created at employer sign-up.
-- Verification starts as "unverified" and only a genuine review may change it.
CREATE TABLE organisations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id            uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  name                text NOT NULL,
  industry            text NOT NULL,
  size                text NOT NULL,
  location            text NOT NULL,
  website             text,
  account_type        text NOT NULL,
  verification_status text NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
