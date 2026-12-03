-- The audit log is append-only.
CREATE OR REPLACE FUNCTION audit_log_readonly() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_audit_log_readonly ON audit_log;
CREATE TRIGGER trg_audit_log_readonly BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_readonly();

-- Approved or voided entries can never be hard-deleted (except imported entries being re-imported).
CREATE OR REPLACE FUNCTION txn_no_hard_delete() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('approved','voided') AND NOT OLD.imported THEN
    RAISE EXCEPTION 'approved entries cannot be deleted; void them instead';
  END IF;
  RETURN OLD;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_txn_no_hard_delete ON transactions;
CREATE TRIGGER trg_txn_no_hard_delete BEFORE DELETE ON transactions FOR EACH ROW EXECUTE FUNCTION txn_no_hard_delete();

-- Amounts of an approved entry can never change.
CREATE OR REPLACE FUNCTION txn_approved_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('approved','voided') AND (
     NEW.amount IS DISTINCT FROM OLD.amount OR NEW.type IS DISTINCT FROM OLD.type OR NEW.txn_date IS DISTINCT FROM OLD.txn_date OR
     NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.partner_id IS DISTINCT FROM OLD.partner_id OR NEW.account_id IS DISTINCT FROM OLD.account_id OR
     NEW.to_account_id IS DISTINCT FROM OLD.to_account_id OR NEW.paid_by IS DISTINCT FROM OLD.paid_by OR
     (OLD.status = 'voided' AND NEW.status <> 'voided') OR (OLD.status = 'approved' AND NEW.status NOT IN ('approved','voided'))) THEN
    RAISE EXCEPTION 'approved entries cannot be edited; void them instead';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_txn_approved_frozen ON transactions;
CREATE TRIGGER trg_txn_approved_frozen BEFORE UPDATE ON transactions FOR EACH ROW EXECUTE FUNCTION txn_approved_frozen();
