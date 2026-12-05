CREATE TABLE IF NOT EXISTS admin_content (
  slug TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('article', 'page')),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  search_text TEXT NOT NULL,
  article_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS admin_content_status_published
  ON admin_content(status, published_at DESC);

CREATE INDEX IF NOT EXISTS admin_content_updated
  ON admin_content(updated_at DESC);
