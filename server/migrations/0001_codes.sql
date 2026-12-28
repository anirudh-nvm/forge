-- A fingerprint, never the code itself.
CREATE TABLE codes (
  hash TEXT PRIMARY KEY,
  label TEXT NOT NULL UNIQUE,
  is_on INTEGER NOT NULL DEFAULT 1,
  made_on TEXT NOT NULL
);

-- How many requests a code made on a UTC day. Nothing about what they said.
CREATE TABLE usage (
  hash TEXT NOT NULL,
  day TEXT NOT NULL,
  total INTEGER NOT NULL,
  large INTEGER NOT NULL,
  PRIMARY KEY (hash, day)
);
