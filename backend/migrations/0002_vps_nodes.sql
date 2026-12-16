CREATE TABLE nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  revoked_at timestamptz,
  agent_version text CHECK (agent_version IS NULL OR char_length(agent_version) <= 64),
  last_heartbeat_at timestamptz,
  cpu_percent numeric(5,2) CHECK (cpu_percent IS NULL OR (cpu_percent >= 0 AND cpu_percent <= 100)),
  memory_used_mb integer CHECK (memory_used_mb IS NULL OR memory_used_mb >= 0),
  memory_total_mb integer CHECK (memory_total_mb IS NULL OR memory_total_mb >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (memory_used_mb IS NULL OR memory_total_mb IS NULL OR memory_used_mb <= memory_total_mb)
);
CREATE INDEX nodes_active_heartbeat ON nodes(last_heartbeat_at) WHERE revoked_at IS NULL;

CREATE TABLE node_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX node_enrollments_expiry ON node_enrollments(expires_at) WHERE consumed_at IS NULL;

CREATE TABLE node_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  node_id uuid NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX node_credentials_active_node ON node_credentials(node_id) WHERE revoked_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON nodes TO miku_host_api;
GRANT SELECT, INSERT, UPDATE ON node_enrollments TO miku_host_api;
GRANT SELECT, INSERT, UPDATE ON node_credentials TO miku_host_api;
