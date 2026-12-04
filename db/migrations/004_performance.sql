-- Speed: indexes for the filters, joins and totals the portal runs most.
CREATE INDEX IF NOT EXISTS ix_txn_project_id ON transactions(project_id);
CREATE INDEX IF NOT EXISTS ix_txn_type ON transactions(type);
CREATE INDEX IF NOT EXISTS ix_txn_date ON transactions(txn_date);
-- the default sort of every entries list, so a page of 50 is read straight from the index
CREATE INDEX IF NOT EXISTS ix_txn_sort ON transactions(txn_date, serial_no, id);
CREATE INDEX IF NOT EXISTS ix_txn_status_date ON transactions(status, txn_date);
CREATE INDEX IF NOT EXISTS ix_txn_partner ON transactions(partner_id);
CREATE INDEX IF NOT EXISTS ix_txn_paid_by ON transactions(paid_by, partner_id);
CREATE INDEX IF NOT EXISTS ix_txn_client ON transactions(client_id);
CREATE INDEX IF NOT EXISTS ix_txn_head ON transactions(head_id);
CREATE INDEX IF NOT EXISTS ix_txn_created_by ON transactions(created_by, status);
CREATE INDEX IF NOT EXISTS ix_txn_pending ON transactions(project_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS ix_shares_partner ON transaction_shares(partner_id);
CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS ix_user_projects_user ON user_projects(user_id);

-- Search on particular/comments ("contains") uses trigram indexes.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS ix_txn_particular_trgm ON transactions USING gin (particular gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_txn_comments_trgm ON transactions USING gin (comments gin_trgm_ops);

-- Requests and queries slower than 1 second, for Admin -> Performance.
CREATE TABLE IF NOT EXISTS perf_log (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL,      -- page, action, api, db, browser
  name TEXT NOT NULL,      -- route or query
  ms INT NOT NULL,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS ix_perf_log_at ON perf_log(at);

ANALYZE transactions;
ANALYZE transaction_shares;
