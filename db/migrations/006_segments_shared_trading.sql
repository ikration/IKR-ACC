-- Segments (Service / Trading), shared costs split across projects, and trading (items, stock, item lines).
-- Additive only: new columns have defaults, new tables are empty, no existing row is changed or removed.

-- 1. Every project belongs to a segment. Existing projects are all service projects.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS segment TEXT NOT NULL DEFAULT 'service';
DO $$ BEGIN
  ALTER TABLE projects ADD CONSTRAINT projects_segment_chk CHECK (segment IN ('service','trading'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. A shared cost (e.g. one cloud bill used by 3 projects) is entered once and saved as one normal
--    purchase/expense entry per project, all linked to this header.
CREATE TABLE IF NOT EXISTS shared_costs (
  id SERIAL PRIMARY KEY,
  txn_date DATE NOT NULL,
  particular TEXT,
  type TEXT NOT NULL CHECK (type IN ('purchase','expense')),
  split_method TEXT NOT NULL CHECK (split_method IN ('equal','percent','amount')),
  currency TEXT NOT NULL DEFAULT 'AED',
  foreign_amount NUMERIC(20,6),
  exchange_rate NUMERIC(20,8),
  amount NUMERIC(20,6) NOT NULL CHECK (amount > 0),   -- AED
  comments TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shared_cost_id INT REFERENCES shared_costs(id);
CREATE INDEX IF NOT EXISTS ix_txn_shared_cost ON transactions(shared_cost_id) WHERE shared_cost_id IS NOT NULL;

-- 3. Trading: item master and the item lines of a trading purchase (stock in) or trading sale (stock out).
CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE,
  name TEXT UNIQUE NOT NULL,
  unit TEXT NOT NULL DEFAULT 'pcs',
  sale_price NUMERIC(20,6),
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS trade_lines (
  id SERIAL PRIMARY KEY,
  transaction_id INT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES items(id),
  qty NUMERIC(20,4) NOT NULL CHECK (qty > 0),
  rate NUMERIC(20,6) NOT NULL CHECK (rate >= 0),       -- in the entry's currency
  amount NUMERIC(20,6) NOT NULL CHECK (amount >= 0),   -- qty x rate, in the entry's currency
  amount_aed NUMERIC(20,6) NOT NULL CHECK (amount_aed >= 0)
);
CREATE INDEX IF NOT EXISTS ix_trade_lines_txn ON trade_lines(transaction_id);
CREATE INDEX IF NOT EXISTS ix_trade_lines_item ON trade_lines(item_id);

-- Item lines of an approved or voided entry are frozen, like the entry itself.
CREATE OR REPLACE FUNCTION trade_lines_frozen() RETURNS trigger AS $$
DECLARE st TEXT;
BEGIN
  SELECT status INTO st FROM transactions WHERE id = COALESCE(NEW.transaction_id, OLD.transaction_id);
  IF st IN ('approved','voided') THEN
    RAISE EXCEPTION 'item lines of an approved entry cannot be changed; void the entry instead';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_trade_lines_frozen ON trade_lines;
CREATE TRIGGER trg_trade_lines_frozen BEFORE INSERT OR UPDATE OR DELETE ON trade_lines FOR EACH ROW EXECUTE FUNCTION trade_lines_frozen();

-- A repeated submission of the same shared-cost form (double click, retry) creates it only once.
ALTER TABLE shared_costs ADD COLUMN IF NOT EXISTS request_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_shared_costs_request_key ON shared_costs(created_by, request_key) WHERE request_key IS NOT NULL;
