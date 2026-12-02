-- One-time login links: a purchase token is spent on first sign-in and becomes a device session (cookie).
ALTER TABLE access_tokens ADD COLUMN used_at TEXT;
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,                               -- random, stored in the mova_s cookie
  purchase_id TEXT NOT NULL REFERENCES purchases(id),
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_purchase ON sessions(purchase_id, created_at);
