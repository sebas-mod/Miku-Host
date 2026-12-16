CREATE TABLE host_bot_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX host_bot_enrollments_expiry
  ON host_bot_enrollments(expires_at) WHERE consumed_at IS NULL;

CREATE TABLE host_bot_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  owner_id uuid NOT NULL REFERENCES users(id),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX host_bot_credentials_active_owner
  ON host_bot_credentials(owner_id, created_at DESC) WHERE revoked_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON host_bot_enrollments TO miku_host_api;
GRANT SELECT, INSERT, UPDATE ON host_bot_credentials TO miku_host_api;

-- The API may create a low-privilege user and force a password change at first login.
GRANT INSERT (must_change_password) ON users TO miku_host_api;
