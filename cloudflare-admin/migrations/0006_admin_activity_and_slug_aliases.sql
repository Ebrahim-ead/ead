CREATE TABLE IF NOT EXISTS admin_content_slug_aliases (
  alias_slug TEXT PRIMARY KEY,
  target_slug TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_content_slug_aliases_target
  ON admin_content_slug_aliases(target_slug, alias_slug);

CREATE TABLE IF NOT EXISTS admin_activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL CHECK (action IN (
    'content.created', 'content.published', 'content.updated', 'content.unpublished', 'content.deleted',
    'comment.pending', 'comment.approved', 'comment.rejected',
    'question.pending', 'question.approved', 'question.rejected',
    'submission.reviewed', 'submission.pending', 'submission.approved', 'submission.rejected',
    'suggestion.dismissed'
  )),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('content', 'comment', 'question', 'submission', 'suggestion')),
  entity_key TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS admin_activity_log_created
  ON admin_activity_log(created_at DESC, id DESC);

CREATE TRIGGER IF NOT EXISTS admin_activity_log_retain_latest_1000
AFTER INSERT ON admin_activity_log
BEGIN
  DELETE FROM admin_activity_log
    WHERE id NOT IN (
      SELECT id FROM admin_activity_log
      ORDER BY created_at DESC, id DESC
      LIMIT 1000
    );
END;
