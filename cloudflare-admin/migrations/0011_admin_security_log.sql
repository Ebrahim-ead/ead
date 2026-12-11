-- Security events contain no passwords, tokens, URLs or raw headers.
CREATE TABLE IF NOT EXISTS admin_security_log (
  id INTEGER PRIMARY KEY,
  bucket TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('invalid_password', 'rate_limited')),
  ip TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  asn INTEGER NOT NULL DEFAULT 0,
  browser TEXT NOT NULL DEFAULT '',
  os TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  UNIQUE(bucket, event_type, ip, country, region, asn, browser, os)
);
CREATE INDEX IF NOT EXISTS admin_security_last_seen ON admin_security_log(last_seen);
