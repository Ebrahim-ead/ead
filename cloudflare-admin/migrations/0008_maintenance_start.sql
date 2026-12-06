-- Existing rows remain immediate-start maintenance periods when start_at is NULL.
ALTER TABLE site_maintenance ADD COLUMN start_at TEXT;
