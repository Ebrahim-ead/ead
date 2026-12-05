CREATE TABLE IF NOT EXISTS site_suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('improvement', 'problem')),
  name TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 80),
  contact TEXT NOT NULL DEFAULT '' CHECK (length(contact) <= 200),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 8 AND 5000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dismissed')),
  created_at TEXT NOT NULL,
  dismissed_at TEXT
);

CREATE INDEX IF NOT EXISTS site_suggestions_admin
  ON site_suggestions(status, created_at DESC);
