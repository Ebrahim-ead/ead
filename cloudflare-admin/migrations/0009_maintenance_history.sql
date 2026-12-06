-- Install after 0007 and 0008; no old rows are rewritten or deleted.
-- UTC timestamps; administrative changes and planned periods are separate from
-- proof that any particular browser saw a notice.
CREATE TABLE IF NOT EXISTS site_maintenance_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL CHECK (action IN ('set', 'release')),
  recorded_at TEXT NOT NULL,
  start_at TEXT,
  until_at TEXT,
  previous_start_at TEXT,
  previous_until_at TEXT
);

CREATE INDEX IF NOT EXISTS site_maintenance_history_recorded
  ON site_maintenance_history(recorded_at DESC, id DESC);

CREATE TRIGGER IF NOT EXISTS site_maintenance_history_insert
AFTER INSERT ON site_maintenance
BEGIN
  INSERT INTO site_maintenance_history (action, recorded_at, start_at, until_at)
  VALUES (CASE WHEN NEW.until_at IS NULL THEN 'release' ELSE 'set' END,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NEW.start_at, NEW.until_at);
END;

CREATE TRIGGER IF NOT EXISTS site_maintenance_history_update
AFTER UPDATE ON site_maintenance
BEGIN
  INSERT INTO site_maintenance_history
    (action, recorded_at, start_at, until_at, previous_start_at, previous_until_at)
  VALUES (CASE WHEN NEW.until_at IS NULL THEN 'release' ELSE 'set' END,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), NEW.start_at, NEW.until_at,
    OLD.start_at, OLD.until_at);
END;

CREATE TRIGGER IF NOT EXISTS site_maintenance_history_delete
AFTER DELETE ON site_maintenance
BEGIN
  INSERT INTO site_maintenance_history
    (action, recorded_at, previous_start_at, previous_until_at)
  VALUES ('release', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), OLD.start_at, OLD.until_at);
END;

-- A period is derived from a saved schedule and the next admin change. This
-- view keeps working even if no requests or cron events occur at the boundary.
CREATE VIEW IF NOT EXISTS site_maintenance_periods AS
WITH changes AS (
  SELECT *, LEAD(recorded_at) OVER (ORDER BY id) AS next_change_at
  FROM site_maintenance_history
), periods AS (
  SELECT id, recorded_at, start_at AS planned_start_at, until_at AS planned_end_at,
    CASE WHEN start_at IS NOT NULL AND julianday(start_at) > julianday(recorded_at)
      THEN start_at ELSE recorded_at END AS effective_start_at,
    CASE WHEN next_change_at IS NOT NULL AND julianday(next_change_at) < julianday(until_at)
      THEN next_change_at ELSE until_at END AS effective_end_at
  FROM changes WHERE action = 'set' AND until_at IS NOT NULL
)
SELECT *, CASE
  WHEN julianday(effective_end_at) <= julianday(effective_start_at) THEN 'cancelled'
  WHEN julianday('now') < julianday(effective_start_at) THEN 'scheduled'
  WHEN julianday('now') < julianday(effective_end_at) THEN 'active'
  ELSE 'completed'
END AS state
FROM periods;
