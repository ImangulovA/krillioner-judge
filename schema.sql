CREATE TABLE IF NOT EXISTS judge_cache (
  prompt_id TEXT NOT NULL,
  norm_answer TEXT NOT NULL,
  valid INTEGER NOT NULL,
  canonical TEXT NOT NULL,
  share_est REAL NOT NULL,
  reason TEXT,
  model TEXT,
  created_at INTEGER NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0,
  judge_v INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (prompt_id, norm_answer)
);
CREATE TABLE IF NOT EXISTS judge_quota (
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, day)
);
CREATE TABLE IF NOT EXISTS llm_daily (
  day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS answer_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  client_id TEXT,
  prompt_id TEXT,
  mode TEXT,
  raw TEXT,
  norm TEXT,
  verdict TEXT,
  source TEXT,
  canonical TEXT,
  step INTEGER,
  ms INTEGER
);
-- Amal 2026-12-21: a judge's rewrite («крокодил геннадий» -> «Крокодил Гена») that one player confirmed is accepted at once for the others.
CREATE TABLE IF NOT EXISTS spellings (
  prompt_id TEXT NOT NULL,
  norm_answer TEXT NOT NULL,
  canonical TEXT NOT NULL,
  client_id TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (prompt_id, norm_answer)
);
