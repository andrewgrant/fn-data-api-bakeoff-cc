-- Initial schema. See PLAN.md §5 for the rationale behind denormalized
-- columns and indexes.

CREATE TABLE islands (
  code                  TEXT PRIMARY KEY,
  title                 TEXT NOT NULL,
  display_name          TEXT,
  category              TEXT,
  created_in            TEXT,
  creator_code          TEXT,
  first_seen_at         INTEGER NOT NULL,
  last_refreshed_at     INTEGER NOT NULL,
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL,

  current_ccu           INTEGER,
  current_ccu_ts        INTEGER,
  peak_ccu_24h          INTEGER,
  peak_ccu_alltime      INTEGER,
  peak_ccu_alltime_at   INTEGER,
  plays_24h             INTEGER,
  unique_players_24h    INTEGER,
  minutes_24h           INTEGER,
  favorites_24h         INTEGER,
  recommends_24h        INTEGER,
  avg_playtime_24h      REAL,
  retention_24h         INTEGER,
  favorites_total       INTEGER
);
CREATE INDEX islands_creator        ON islands(creator_code);
CREATE INDEX islands_category       ON islands(category);
CREATE INDEX islands_current_ccu    ON islands(current_ccu DESC);
CREATE INDEX islands_peak_24h       ON islands(peak_ccu_24h DESC);
CREATE INDEX islands_peak_alltime   ON islands(peak_ccu_alltime DESC);
CREATE INDEX islands_minutes_24h    ON islands(minutes_24h DESC);
CREATE INDEX islands_favorites_24h  ON islands(favorites_24h DESC);
CREATE INDEX islands_first_seen     ON islands(first_seen_at DESC);
CREATE INDEX islands_title_nocase   ON islands(title COLLATE NOCASE);

CREATE TABLE island_tags (
  code TEXT NOT NULL,
  tag  TEXT NOT NULL,
  PRIMARY KEY (code, tag)
);
CREATE INDEX island_tags_tag ON island_tags(tag);

CREATE TABLE creators (
  creator_code        TEXT PRIMARY KEY,
  first_seen_at       INTEGER NOT NULL,
  island_count        INTEGER NOT NULL DEFAULT 0,
  total_minutes_24h   INTEGER,
  total_players_24h   INTEGER,
  total_ccu_now       INTEGER,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX creators_minutes_24h ON creators(total_minutes_24h DESC);
CREATE INDEX creators_players_24h ON creators(total_players_24h DESC);
CREATE INDEX creators_ccu_now     ON creators(total_ccu_now DESC);

CREATE TABLE island_metrics_daily (
  code                    TEXT NOT NULL,
  day_epoch               INTEGER NOT NULL,
  peak_ccu                INTEGER,
  unique_players          INTEGER,
  plays                   INTEGER,
  minutes_played          INTEGER,
  avg_minutes_per_player  REAL,
  favorites               INTEGER,
  recommendations         INTEGER,
  d1_retention            INTEGER,
  d7_retention            INTEGER,
  PRIMARY KEY (code, day_epoch)
);
CREATE INDEX imd_day  ON island_metrics_daily(day_epoch);
CREATE INDEX imd_peak ON island_metrics_daily(peak_ccu DESC);

CREATE TABLE island_metrics_hourly (
  code            TEXT NOT NULL,
  hour            INTEGER NOT NULL,
  peak_ccu        INTEGER,
  unique_players  INTEGER,
  plays           INTEGER,
  minutes_played  INTEGER,
  favorites       INTEGER,
  recommendations INTEGER,
  PRIMARY KEY (code, hour)
);
CREATE INDEX imh_hour ON island_metrics_hourly(hour);

CREATE TABLE island_ccu_snapshots (
  code TEXT NOT NULL,
  ts   INTEGER NOT NULL,
  ccu  INTEGER NOT NULL,
  PRIMARY KEY (code, ts)
);
CREATE INDEX iccu_ts ON island_ccu_snapshots(ts);

CREATE TABLE ingest_state (
  job        TEXT PRIMARY KEY,
  cursor     TEXT,
  updated_at INTEGER NOT NULL,
  last_ok_at INTEGER,
  ok         INTEGER NOT NULL DEFAULT 1,
  note       TEXT
);
