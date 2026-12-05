CREATE TABLE IF NOT EXISTS admin_content_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('article', 'page')),
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'published')),
  article_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS admin_content_versions_slug_created
  ON admin_content_versions(slug, created_at DESC, id DESC);

CREATE TRIGGER IF NOT EXISTS admin_content_versions_after_update
AFTER UPDATE ON admin_content
WHEN OLD.slug <> NEW.slug OR OLD.article_json <> NEW.article_json OR OLD.status <> NEW.status
BEGIN
  INSERT INTO admin_content_versions (slug, kind, title, status, article_json, created_at, published_at)
    SELECT NEW.slug, kind, title, status, article_json, created_at, published_at
    FROM admin_content_versions
    WHERE slug = OLD.slug AND OLD.slug <> NEW.slug;

  INSERT INTO admin_content_versions (slug, kind, title, status, article_json, created_at, published_at)
    VALUES (NEW.slug, OLD.kind, OLD.title, OLD.status, OLD.article_json, OLD.updated_at, OLD.published_at);

  DELETE FROM admin_content_versions
    WHERE slug = OLD.slug AND OLD.slug <> NEW.slug;

  DELETE FROM admin_content_versions
    WHERE slug = NEW.slug AND id NOT IN (
      SELECT id FROM admin_content_versions
      WHERE slug = NEW.slug
      ORDER BY created_at DESC, id DESC
      LIMIT 20
    );
END;

CREATE TRIGGER IF NOT EXISTS admin_content_versions_after_delete
AFTER DELETE ON admin_content
BEGIN
  DELETE FROM admin_content_versions WHERE slug = OLD.slug;
END;
