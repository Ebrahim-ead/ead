CREATE TABLE IF NOT EXISTS article_comments (
  id TEXT PRIMARY KEY NOT NULL,
  article_slug TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 2 AND 2000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  moderated_at TEXT
);

CREATE INDEX IF NOT EXISTS article_comments_public
  ON article_comments(article_slug, status, created_at ASC);

CREATE INDEX IF NOT EXISTS article_comments_admin
  ON article_comments(status, created_at DESC);

-- Contact details and religious identity are private moderation metadata. The
-- public answers endpoint deliberately selects neither of these fields.
CREATE TABLE IF NOT EXISTS reader_questions (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  contact TEXT NOT NULL CHECK (length(contact) BETWEEN 3 AND 200),
  topic TEXT NOT NULL CHECK (length(topic) BETWEEN 1 AND 120),
  religious_identity TEXT NOT NULL CHECK (length(religious_identity) BETWEEN 1 AND 100),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 8 AND 5000),
  answer TEXT NOT NULL DEFAULT '' CHECK (length(answer) <= 10000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS reader_questions_admin
  ON reader_questions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS reader_questions_public
  ON reader_questions(status, published_at DESC);
