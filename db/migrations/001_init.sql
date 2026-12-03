-- IKR Accounts portal: initial schema
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,          -- admin | checker | maker | viewer
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  restrict_projects BOOLEAN NOT NULL DEFAULT FALSE,
  totp_secret TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- a user can hold several roles (e.g. maker + checker)
CREATE TABLE IF NOT EXISTS user_roles (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id INT NOT NULL REFERENCES roles(id),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,                -- sha256 of the cookie token
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mfa_pending BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  ip TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,                -- sha256 of the token
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS partners (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS clients (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  contact TEXT,
  email TEXT,
  phone TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT UNIQUE NOT NULL,
  client_id INT REFERENCES clients(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_partner_shares (
  project_id INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  partner_id INT NOT NULL REFERENCES partners(id),
  sales_pct NUMERIC(9,4) NOT NULL DEFAULT 50,
  cost_pct NUMERIC(9,4) NOT NULL DEFAULT 50,
  PRIMARY KEY (project_id, partner_id)
);

CREATE TABLE IF NOT EXISTS user_projects (
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, project_id)
);

CREATE TABLE IF NOT EXISTS accounts (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bank','cash')),
  bank_name TEXT,
  account_no TEXT,
  opening_balance NUMERIC(20,6) NOT NULL DEFAULT 0,
  opening_date DATE NOT NULL DEFAULT CURRENT_DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS heads (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('sale','cost')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (name, category)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS recurring_templates (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  day_of_month INT NOT NULL CHECK (day_of_month BETWEEN 1 AND 28),
  data JSONB NOT NULL,                -- entry fields (same shape as the entry form)
  active BOOLEAN NOT NULL DEFAULT TRUE,
  last_period TEXT,                   -- 'YYYY-MM' of the last draft created
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  project_id INT REFERENCES projects(id),
  serial_no INT,
  type TEXT NOT NULL CHECK (type IN ('sale','receipt','purchase','expense','undistributed','withdrawal','capital','transfer')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','voided')),
  txn_date DATE NOT NULL,
  particular TEXT,
  client_id INT REFERENCES clients(id),
  head_id INT REFERENCES heads(id),
  currency TEXT NOT NULL DEFAULT 'AED',
  foreign_amount NUMERIC(20,6),
  exchange_rate NUMERIC(20,8),
  amount NUMERIC(20,6) NOT NULL CHECK (amount >= 0),   -- AED
  paid_by TEXT CHECK (paid_by IN ('partner','company')),
  partner_id INT REFERENCES partners(id),  -- payer for costs; recipient for withdrawals; investor for capital
  method TEXT,
  account_id INT REFERENCES accounts(id),  -- company account (receipt in, cost out, withdrawal out, capital in, transfer from)
  to_account_id INT REFERENCES accounts(id), -- transfer to
  comments TEXT,
  source_txn_id INT REFERENCES transactions(id),  -- undistributed entry this one moves into purchase/expense
  moved_to_txn_id INT REFERENCES transactions(id),
  recurring_id INT REFERENCES recurring_templates(id),
  recurring_period TEXT,
  imported BOOLEAN NOT NULL DEFAULT FALSE,
  tag TEXT,
  reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  reconciled_at TIMESTAMPTZ,
  reconciled_by INT REFERENCES users(id),
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by INT REFERENCES users(id),
  updated_at TIMESTAMPTZ,
  approved_by INT REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  rejected_by INT REFERENCES users(id),
  rejected_at TIMESTAMPTZ,
  reject_reason TEXT,
  voided_by INT REFERENCES users(id),
  voided_at TIMESTAMPTZ,
  void_reason TEXT
);
CREATE INDEX IF NOT EXISTS ix_txn_project ON transactions(project_id, type, status);
CREATE INDEX IF NOT EXISTS ix_txn_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS ix_txn_to_account ON transactions(to_account_id);
CREATE INDEX IF NOT EXISTS ix_txn_status ON transactions(status);
CREATE UNIQUE INDEX IF NOT EXISTS ux_txn_recurring ON transactions(recurring_id, recurring_period) WHERE recurring_id IS NOT NULL;

-- per-partner split of a sale (earnings) or of a cost (cost share)
CREATE TABLE IF NOT EXISTS transaction_shares (
  transaction_id INT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  partner_id INT NOT NULL REFERENCES partners(id),
  share_pct NUMERIC(9,4) NOT NULL,
  amount NUMERIC(20,6) NOT NULL,
  PRIMARY KEY (transaction_id, partner_id)
);

CREATE TABLE IF NOT EXISTS attachments (
  id SERIAL PRIMARY KEY,
  transaction_id INT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INT NOT NULL,
  data BYTEA NOT NULL,
  uploaded_by INT REFERENCES users(id),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id TEXT,
  action TEXT NOT NULL,
  user_id INT REFERENCES users(id),
  reason TEXT,
  old_values JSONB,
  new_values JSONB,
  ip TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_log(entity, entity_id);

CREATE TABLE IF NOT EXISTS statement_lines (
  id SERIAL PRIMARY KEY,
  account_id INT NOT NULL REFERENCES accounts(id),
  batch TEXT NOT NULL,
  line_date DATE NOT NULL,
  description TEXT,
  amount NUMERIC(20,6) NOT NULL,     -- + money in, - money out
  matched_txn_id INT REFERENCES transactions(id),
  uploaded_by INT REFERENCES users(id),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS import_batches (
  id SERIAL PRIMARY KEY,
  filename TEXT NOT NULL,
  project_id INT REFERENCES projects(id),
  parsed JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'preview' CHECK (status IN ('preview','committed','discarded')),
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  committed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
