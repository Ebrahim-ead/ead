CREATE TABLE IF NOT EXISTS site_maintenance (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  until_at TEXT
);
