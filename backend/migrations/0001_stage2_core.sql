CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'miku_host_api') THEN
    CREATE ROLE miku_host_api NOLOGIN;
  END IF;
END;
$$;

CREATE TYPE user_role AS ENUM ('OWNER', 'SUB_ADMIN', 'USER');
CREATE TYPE user_status AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE sub_permission AS ENUM ('GRANT_CREDITS', 'VIEW_USERS', 'SUSPEND_BOTS');
CREATE TYPE account_type AS ENUM ('USER', 'SYSTEM_MINT', 'SYSTEM_FEE');
CREATE TYPE ledger_kind AS ENUM ('ADMIN_GRANT', 'DAILY_REWARD', 'REFERRAL_BONUS', 'BOT_RENT', 'ADJUSTMENT', 'REFUND');
CREATE TYPE audit_result AS ENUM ('OK', 'DENIED', 'ERROR');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username citext NOT NULL UNIQUE CHECK (username::text ~ '^[A-Za-z0-9_.-]{3,32}$'),
  display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 80),
  email citext UNIQUE,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'USER',
  status user_status NOT NULL DEFAULT 'ACTIVE',
  must_change_password boolean NOT NULL DEFAULT false,
  daily_grant_cap integer CHECK (daily_grant_cap IS NULL OR daily_grant_cap > 0),
  failed_login_count smallint NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT owner_has_no_daily_cap CHECK (role <> 'OWNER' OR daily_grant_cap IS NULL)
);
CREATE UNIQUE INDEX users_only_one_active_owner ON users ((true)) WHERE role = 'OWNER' AND deleted_at IS NULL;

CREATE TABLE user_permissions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission sub_permission NOT NULL,
  granted_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  family_id uuid NOT NULL,
  device_id text NOT NULL,
  device_name text,
  ip inet,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  replaced_by uuid REFERENCES refresh_tokens(id),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_active_user ON refresh_tokens(user_id) WHERE revoked_at IS NULL;
CREATE INDEX refresh_tokens_family ON refresh_tokens(family_id);

CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE login_attempts (
  id bigserial PRIMARY KEY,
  identifier citext NOT NULL,
  ip inet,
  success boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_identifier_date ON login_attempts(identifier, created_at DESC);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_type account_type NOT NULL,
  user_id uuid REFERENCES users(id),
  balance bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_user_match CHECK ((account_type = 'USER') = (user_id IS NOT NULL)),
  CONSTRAINT user_balance_nonnegative CHECK (account_type <> 'USER' OR balance >= 0)
);
CREATE UNIQUE INDEX accounts_one_per_user ON accounts(user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX accounts_one_per_system_type ON accounts(account_type) WHERE account_type <> 'USER';

CREATE TABLE ledger_txns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind ledger_kind NOT NULL,
  created_by uuid REFERENCES users(id),
  reason text CHECK (char_length(reason) <= 280),
  metadata jsonb NOT NULL DEFAULT '{}',
  idempotency_key text,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ledger_txns_idempotency_actor
  ON ledger_txns(created_by, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND created_by IS NOT NULL;

CREATE TABLE ledger_entries (
  id bigserial PRIMARY KEY,
  txn_id uuid NOT NULL REFERENCES ledger_txns(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  amount bigint NOT NULL CHECK (amount <> 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ledger_entries_account_date ON ledger_entries(account_id, created_at DESC);
CREATE INDEX ledger_entries_txn ON ledger_entries(txn_id);

CREATE VIEW v_account_balance AS
  SELECT a.id AS account_id, a.user_id, a.account_type,
         COALESCE(SUM(e.amount), 0)::bigint AS balance
  FROM accounts a LEFT JOIN ledger_entries e ON e.account_id = a.id
  GROUP BY a.id;

CREATE TABLE admin_grant_daily (
  actor_id uuid NOT NULL REFERENCES users(id),
  day date NOT NULL,
  total_granted bigint NOT NULL DEFAULT 0 CHECK (total_granted >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, day)
);

CREATE TABLE daily_rewards (
  user_id uuid NOT NULL REFERENCES users(id),
  day date NOT NULL,
  txn_id uuid NOT NULL REFERENCES ledger_txns(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  request_id text NOT NULL,
  actor_user_id uuid REFERENCES users(id),
  actor_role user_role,
  action text NOT NULL,
  target_type text,
  target_id text,
  result audit_result NOT NULL DEFAULT 'OK',
  metadata jsonb NOT NULL DEFAULT '{}',
  ip inet,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_actor_date ON audit_log(actor_user_id, created_at DESC);
CREATE INDEX audit_action_date ON audit_log(action, created_at DESC);

CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO platform_settings(key, value) VALUES
  ('max_grant_per_txn_owner', '10000'),
  ('max_grant_per_txn_subadmin', '1000'),
  ('default_subadmin_daily_cap', '200'),
  ('daily_reward_mk', '25')
ON CONFLICT (key) DO NOTHING;

CREATE FUNCTION mh_forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only table % cannot be updated or deleted', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION mh_forbid_change();
CREATE TRIGGER ledger_txns_append_only BEFORE UPDATE OR DELETE ON ledger_txns
  FOR EACH ROW EXECUTE FUNCTION mh_forbid_change();
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION mh_forbid_change();

CREATE FUNCTION mh_apply_ledger_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE new_balance bigint;
DECLARE account_kind account_type;
BEGIN
  UPDATE accounts SET balance = balance + NEW.amount WHERE id = NEW.account_id
    RETURNING balance, account_type INTO new_balance, account_kind;
  IF NOT FOUND THEN RAISE EXCEPTION 'account does not exist'; END IF;
  IF account_kind = 'USER' AND new_balance < 0 THEN
    RAISE EXCEPTION 'insufficient credits';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ledger_entry_update_balance AFTER INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION mh_apply_ledger_entry();

CREATE FUNCTION mh_check_ledger_txn_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE amount_sum bigint;
DECLARE entry_count integer;
BEGIN
  SELECT COALESCE(SUM(amount), 0), COUNT(*) INTO amount_sum, entry_count
    FROM ledger_entries WHERE txn_id = NEW.id;
  IF amount_sum <> 0 OR entry_count < 2 THEN
    RAISE EXCEPTION 'ledger transaction % is not balanced', NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER ledger_txn_balanced
  AFTER INSERT ON ledger_txns DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION mh_check_ledger_txn_balanced();

REVOKE UPDATE, DELETE, TRUNCATE ON ledger_entries, ledger_txns, audit_log FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO miku_host_api;
GRANT SELECT ON users TO miku_host_api;
GRANT INSERT (username, display_name, email, password_hash) ON users TO miku_host_api;
GRANT UPDATE (failed_login_count, locked_until, last_login_at, updated_at,
              password_hash, must_change_password, role, daily_grant_cap)
  ON users TO miku_host_api;
GRANT SELECT, INSERT, DELETE ON user_permissions TO miku_host_api;
GRANT SELECT, INSERT, UPDATE ON refresh_tokens, password_resets TO miku_host_api;
GRANT SELECT, INSERT ON login_attempts TO miku_host_api;
GRANT SELECT, INSERT ON accounts TO miku_host_api;
GRANT SELECT, INSERT ON ledger_txns, ledger_entries TO miku_host_api;
GRANT SELECT, INSERT, UPDATE ON admin_grant_daily TO miku_host_api;
GRANT SELECT, INSERT ON daily_rewards, audit_log TO miku_host_api;
GRANT SELECT ON platform_settings, v_account_balance TO miku_host_api;
GRANT USAGE, SELECT ON SEQUENCE login_attempts_id_seq, ledger_entries_id_seq, audit_log_id_seq TO miku_host_api;
