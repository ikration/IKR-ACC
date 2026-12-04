-- Duplicate-submission protection: each entry form sends a one-time key; the same key from the same user can
-- create only one entry (a double click, refresh or retry returns the entry already created). Additive only.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS request_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_txn_request_key ON transactions(created_by, request_key) WHERE request_key IS NOT NULL;
