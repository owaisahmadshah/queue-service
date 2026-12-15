DO $$ BEGIN
    CREATE TYPE email_provider_type AS ENUM ('resend', 'sendgrid', 'mailgun', 'postmark');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS email_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                        -- e.g., "Production Resend", "Backup SendGrid"
  provider email_provider_type NOT NULL,
  default_from_email TEXT NOT NULL,
  encrypted_api_key TEXT NOT NULL,           -- iv:authTag:ciphertext
  key_preview TEXT NOT NULL,                 -- e.g., "re_9a8b..."
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Guarantees a user can NEVER have two default providers at the same time
CREATE UNIQUE INDEX idx_one_default_provider_per_user
ON email_providers (user_id)
WHERE is_default = TRUE;

-- Fast lookup for all providers belonging to a user
CREATE INDEX idx_email_providers_user_id ON email_providers (user_id);
