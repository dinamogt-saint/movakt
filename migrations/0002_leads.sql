-- Sign-ups from the posture check and MOVA course waitlist forms.
CREATE TABLE leads (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('diagnostics', 'course')),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  telegram TEXT,
  lang TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX leads_created ON leads (created_at);
