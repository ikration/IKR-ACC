-- Rollback for migrations 004_performance.sql and 005_idempotency.sql.
-- Both migrations only ADD indexes, one log table and one nullable column; no existing row is changed.
-- Rolling back removes only those additions. Run it with psql against the database, then redeploy the previous
-- version of the app (the new code needs request_key and perf_log).
BEGIN;
DROP INDEX IF EXISTS ux_txn_request_key;
ALTER TABLE transactions DROP COLUMN IF EXISTS request_key;
DROP TABLE IF EXISTS perf_log;
DROP INDEX IF EXISTS ix_txn_project_id, ix_txn_type, ix_txn_date, ix_txn_sort, ix_txn_status_date, ix_txn_partner, ix_txn_paid_by,
  ix_txn_client, ix_txn_head, ix_txn_created_by, ix_txn_pending, ix_shares_partner, ix_sessions_user, ix_user_projects_user,
  ix_txn_particular_trgm, ix_txn_comments_trgm;
-- pg_trgm is left installed (harmless); drop it with DROP EXTENSION pg_trgm; if nothing else uses it.
DELETE FROM schema_migrations WHERE name IN ('004_performance.sql', '005_idempotency.sql');
COMMIT;
