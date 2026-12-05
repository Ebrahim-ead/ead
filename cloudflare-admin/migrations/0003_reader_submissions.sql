CREATE TABLE IF NOT EXISTS reader_submissions (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  author_name TEXT NOT NULL CHECK (length(author_name) BETWEEN 1 AND 80),
  contact TEXT CHECK (contact IS NULL OR length(contact) BETWEEN 3 AND 200),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 180),
  category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 80),
  excerpt TEXT NOT NULL CHECK (length(excerpt) BETWEEN 20 AND 500),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 100 AND 24000),
  sources TEXT NOT NULL DEFAULT '' CHECK (length(sources) <= 5000),
  reviewer_feedback TEXT NOT NULL DEFAULT '' CHECK (length(reviewer_feedback) <= 2000),
  publication_consent INTEGER NOT NULL CHECK (publication_consent = 1),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  moderated_at TEXT,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS reader_submissions_admin
  ON reader_submissions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS reader_submissions_public
  ON reader_submissions(status, published_at DESC);
