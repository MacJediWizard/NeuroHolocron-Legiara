-- Stop duplicating usage_records rows into billing_audit_events as zero-amount JSON blobs.
-- usage_records already has no lifecycle foreign keys and revokes DELETE/TRUNCATE from rakazo_app.
DROP TRIGGER IF EXISTS usage_audit_write ON usage_records;
DROP FUNCTION IF EXISTS billing_audit_usage();
