CREATE TABLE IF NOT EXISTS inbox (
  id TEXT PRIMARY KEY,
  createdAt INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,
  name TEXT NOT NULL,
  brand TEXT NOT NULL,
  model TEXT NOT NULL,
  payload TEXT,
  hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS inbox_expiry ON inbox(expiresAt);
