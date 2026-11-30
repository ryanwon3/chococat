CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  canonical_username text NOT NULL UNIQUE CHECK (canonical_username = lower(username COLLATE "C")),
  password_hash text NOT NULL,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE credential_attempts (
  scope text PRIMARY KEY,
  started_at timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0)
);
CREATE TABLE workshop_ranks (
  account_id uuid NOT NULL REFERENCES accounts(id),
  upgrade_id text NOT NULL CHECK (upgrade_id IN ('vitality', 'practice', 'reach')),
  rank integer NOT NULL CHECK (rank BETWEEN 1 AND 3),
  PRIMARY KEY (account_id, upgrade_id)
);
CREATE TABLE purchases (
  account_id uuid NOT NULL REFERENCES accounts(id),
  id uuid NOT NULL,
  upgrade_id text NOT NULL,
  expected_rank integer NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id),
  seed bigint NOT NULL CHECK (seed BETWEEN 0 AND 4294967295),
  workshop_ranks jsonb NOT NULL,
  engine_version text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finalized', 'interrupted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (id, account_id),
  CHECK ((status = 'active') = (finished_at IS NULL))
);
CREATE UNIQUE INDEX one_active_solo ON runs(account_id) WHERE status = 'active';
CREATE INDEX run_history_order ON runs(account_id, finished_at DESC, id DESC) WHERE finished_at IS NOT NULL;
CREATE TABLE run_results (
  run_id uuid NOT NULL,
  account_id uuid NOT NULL,
  summary jsonb NOT NULL,
  award integer NOT NULL CHECK (award >= 0),
  balance_after integer NOT NULL CHECK (balance_after >= 0),
  PRIMARY KEY (run_id, account_id),
  FOREIGN KEY (run_id, account_id) REFERENCES runs(id, account_id)
);
CREATE TABLE reward_ledger (
  run_id uuid NOT NULL,
  account_id uuid NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  PRIMARY KEY (run_id, account_id),
  FOREIGN KEY (run_id, account_id) REFERENCES run_results(run_id, account_id)
);
