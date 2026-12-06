-- Apply once after 0008 and 0009. Keep existing history and active periods.
ALTER TABLE site_maintenance ADD COLUMN reason TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS site_maintenance_history_reasons (
  history_id INTEGER PRIMARY KEY REFERENCES site_maintenance_history(id),
  reason TEXT NOT NULL DEFAULT ''
);

-- The existing history trigger runs in the same SQLite statement. When it
-- inserts a history row, capture the current public reason alongside that row.
CREATE TRIGGER IF NOT EXISTS site_maintenance_history_reason_insert
AFTER INSERT ON site_maintenance_history
BEGIN
  INSERT INTO site_maintenance_history_reasons (history_id, reason)
  VALUES (NEW.id, COALESCE((SELECT reason FROM site_maintenance WHERE id = 1), ''));
END;
