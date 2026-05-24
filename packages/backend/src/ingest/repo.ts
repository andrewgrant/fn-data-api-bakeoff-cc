// Thin data-access helpers used by ingest jobs. Keeps SQL out of the job
// bodies so each job reads as a list of business steps.

import { getDb } from '../db/client.js';
import type { IslandListItem, IslandDetail } from '../epic/types.js';

export interface UpsertIslandRow {
  code: string;
  title: string;
  category: string | null;
  createdIn: string | null;
  creatorCode: string | null;
  displayName: string | null;
  tags: string[];
}

const nowSec = () => Math.floor(Date.now() / 1000);

export function islandFromListItem(item: IslandListItem): UpsertIslandRow {
  return {
    code: item.code,
    title: item.title,
    category: null,
    createdIn: item.createdIn,
    creatorCode: item.creatorCode,
    displayName: null,
    tags: item.tags ?? [],
  };
}

export function islandFromDetail(d: IslandDetail): UpsertIslandRow {
  return {
    code: d.code,
    title: d.title,
    category: d.category ?? null,
    createdIn: d.createdIn,
    creatorCode: d.creatorCode,
    displayName: d.displayName ?? null,
    tags: d.tags ?? [],
  };
}

export function upsertIslandsBatch(rows: UpsertIslandRow[]): { inserted: number; updated: number } {
  if (rows.length === 0) return { inserted: 0, updated: 0 };
  const db = getDb();
  const ts = nowSec();
  const upsert = db.prepare(`
    INSERT INTO islands(
      code, title, display_name, category, created_in, creator_code,
      first_seen_at, last_refreshed_at, created_at, updated_at
    ) VALUES (
      @code, @title, @display_name, @category, @created_in, @creator_code,
      @ts, @ts, @ts, @ts
    )
    ON CONFLICT(code) DO UPDATE SET
      title = excluded.title,
      display_name = COALESCE(excluded.display_name, islands.display_name),
      category = COALESCE(excluded.category, islands.category),
      created_in = COALESCE(excluded.created_in, islands.created_in),
      creator_code = COALESCE(excluded.creator_code, islands.creator_code),
      last_refreshed_at = excluded.last_refreshed_at,
      updated_at = excluded.last_refreshed_at
  `);
  const existed = db.prepare('SELECT 1 FROM islands WHERE code = ?');
  const delTags = db.prepare('DELETE FROM island_tags WHERE code = ?');
  const insTag = db.prepare('INSERT OR IGNORE INTO island_tags(code, tag) VALUES (?, ?)');
  const upsertCreator = db.prepare(`
    INSERT INTO creators(creator_code, first_seen_at, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(creator_code) DO NOTHING
  `);

  let inserted = 0;
  let updated = 0;

  const tx = db.transaction((batch: UpsertIslandRow[]) => {
    for (const r of batch) {
      const had = existed.get(r.code) !== undefined;
      upsert.run({
        code: r.code,
        title: r.title,
        display_name: r.displayName,
        category: r.category,
        created_in: r.createdIn,
        creator_code: r.creatorCode,
        ts,
      });
      if (had) updated++;
      else inserted++;
      delTags.run(r.code);
      for (const t of r.tags) insTag.run(r.code, t);
      if (r.creatorCode) upsertCreator.run(r.creatorCode, ts, ts);
    }
  });
  tx(rows);
  return { inserted, updated };
}

export function countIslands(): number {
  const r = getDb().prepare('SELECT COUNT(*) AS n FROM islands').get() as { n: number };
  return r.n;
}

export function getCursor(job: string): string | null {
  const r = getDb()
    .prepare('SELECT cursor FROM ingest_state WHERE job = ?')
    .get(job) as { cursor: string | null } | undefined;
  return r?.cursor ?? null;
}

export function setCursor(job: string, cursor: string | null) {
  getDb()
    .prepare(
      `INSERT INTO ingest_state(job, cursor, updated_at, ok)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(job) DO UPDATE SET cursor = excluded.cursor, updated_at = excluded.updated_at`,
    )
    .run(job, cursor, nowSec());
}

// Selection rule for the "tracked" set — drives live-ccu, hourly rollups,
// related-island lookups. See PLAN §6.3.
//
// Filters out "dead" islands (those discovery scored as 0 peak across the
// full 7-day API window) so we don't waste budget polling them every 10 min.
export function selectTrackedCodes(limit: number): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT code FROM islands
       WHERE current_ccu > 0 OR peak_ccu_24h > 0 OR peak_ccu_alltime > 0
       ORDER BY COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC,
                first_seen_at DESC
       LIMIT ?`,
    )
    .all(limit) as { code: string }[];
  return rows.map((r) => r.code);
}

// Tier-2 + Tier-3 sets for the daily rollup.
export function selectTier2Codes(skip: number, take: number): string[] {
  const rows = getDb()
    .prepare(
      `SELECT code FROM islands
       ORDER BY COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC,
                first_seen_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(take, skip) as { code: string }[];
  return rows.map((r) => r.code);
}

export function selectAllCodes(): string[] {
  const rows = getDb().prepare('SELECT code FROM islands ORDER BY first_seen_at DESC').all() as {
    code: string;
  }[];
  return rows.map((r) => r.code);
}

// Discovery sample: islands we've never asked the API about yet, picked
// deterministically by (first_seen_at, code) so repeat runs chew through the
// backlog instead of re-rolling the same dice. peak_ccu_alltime IS NULL
// means "we haven't tried"; = 0 means "we tried and it's dead".
export function selectUnscoredCodes(limit: number): string[] {
  const rows = getDb()
    .prepare(
      `SELECT code FROM islands
       WHERE peak_ccu_alltime IS NULL
       ORDER BY first_seen_at DESC, code ASC
       LIMIT ?`,
    )
    .all(limit) as { code: string }[];
  return rows.map((r) => r.code);
}

// Bootstrap list — hand-picked island codes known to have a public following.
// Used to give the demo something meaningful within seconds of first launch.
// Verified against the public API on 2026-05-24.
export const KNOWN_POPULAR_CODES: string[] = [
  '3225-0366-8885', // STEAL THE BRAINROT
];

export function insertCcuSnapshot(code: string, ts: number, ccu: number) {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare(
      'INSERT OR REPLACE INTO island_ccu_snapshots(code, ts, ccu) VALUES (?, ?, ?)',
    ).run(code, ts, ccu);
    // Update denormalized current_ccu only if this snapshot is at least as
    // recent as the one already stored.
    db.prepare(
      `UPDATE islands
       SET current_ccu = ?, current_ccu_ts = ?, updated_at = ?
       WHERE code = ?
         AND (current_ccu_ts IS NULL OR current_ccu_ts <= ?)`,
    ).run(ccu, ts, nowSec(), code, ts);
  });
  tx();
}

export function upsertHourlyMetrics(
  code: string,
  rows: Array<{
    hour: number;
    peak_ccu: number | null;
    unique_players: number | null;
    plays: number | null;
    minutes_played: number | null;
    favorites: number | null;
    recommendations: number | null;
  }>,
) {
  if (rows.length === 0) return;
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO island_metrics_hourly(
      code, hour, peak_ccu, unique_players, plays, minutes_played, favorites, recommendations
    ) VALUES (@code, @hour, @peak_ccu, @unique_players, @plays, @minutes_played, @favorites, @recommendations)
    ON CONFLICT(code, hour) DO UPDATE SET
      peak_ccu = excluded.peak_ccu,
      unique_players = excluded.unique_players,
      plays = excluded.plays,
      minutes_played = excluded.minutes_played,
      favorites = excluded.favorites,
      recommendations = excluded.recommendations
  `);
  const tx = db.transaction((rs: typeof rows) => {
    for (const r of rs) stmt.run({ code, ...r });
  });
  tx(rows);
}

export function upsertDailyMetrics(
  code: string,
  rows: Array<{
    day_epoch: number;
    peak_ccu: number | null;
    unique_players: number | null;
    plays: number | null;
    minutes_played: number | null;
    avg_minutes_per_player: number | null;
    favorites: number | null;
    recommendations: number | null;
    d1_retention: number | null;
    d7_retention: number | null;
  }>,
) {
  if (rows.length === 0) return;
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO island_metrics_daily(
      code, day_epoch, peak_ccu, unique_players, plays, minutes_played,
      avg_minutes_per_player, favorites, recommendations, d1_retention, d7_retention
    ) VALUES (
      @code, @day_epoch, @peak_ccu, @unique_players, @plays, @minutes_played,
      @avg_minutes_per_player, @favorites, @recommendations, @d1_retention, @d7_retention
    )
    ON CONFLICT(code, day_epoch) DO UPDATE SET
      peak_ccu = excluded.peak_ccu,
      unique_players = excluded.unique_players,
      plays = excluded.plays,
      minutes_played = excluded.minutes_played,
      avg_minutes_per_player = excluded.avg_minutes_per_player,
      favorites = excluded.favorites,
      recommendations = excluded.recommendations,
      d1_retention = excluded.d1_retention,
      d7_retention = excluded.d7_retention
  `);
  const tx = db.transaction((rs: typeof rows) => {
    for (const r of rs) stmt.run({ code, ...r });
  });
  tx(rows);
}

// Recompute the denormalized 24h aggregates on islands from the hourly table.
// Called after a hourly rollup so the homepage sort is fresh.
export function refreshIslandHotColumns(codes: string[]) {
  if (codes.length === 0) return;
  const db = getDb();
  const now = nowSec();
  const since = now - 24 * 3600;
  const stmt = db.prepare(`
    UPDATE islands SET
      peak_ccu_24h = (
        SELECT MAX(peak_ccu) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      plays_24h = (
        SELECT COALESCE(SUM(plays), 0) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      unique_players_24h = (
        SELECT COALESCE(SUM(unique_players), 0) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      minutes_24h = (
        SELECT COALESCE(SUM(minutes_played), 0) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      favorites_24h = (
        SELECT COALESCE(SUM(favorites), 0) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      recommends_24h = (
        SELECT COALESCE(SUM(recommendations), 0) FROM island_metrics_hourly
        WHERE code = islands.code AND hour >= ?
      ),
      peak_ccu_alltime = MAX(COALESCE(peak_ccu_alltime, 0),
                             COALESCE((SELECT MAX(peak_ccu) FROM island_metrics_hourly WHERE code = islands.code), 0),
                             COALESCE((SELECT MAX(peak_ccu) FROM island_metrics_daily WHERE code = islands.code), 0)),
      updated_at = ?
    WHERE code = ?
  `);
  const tx = db.transaction((cs: string[]) => {
    for (const c of cs) stmt.run(since, since, since, since, since, since, now, c);
  });
  tx(codes);
}

export function refreshCreatorAggregates() {
  const db = getDb();
  const now = nowSec();
  db.prepare(
    `UPDATE creators SET
       island_count = (SELECT COUNT(*) FROM islands WHERE creator_code = creators.creator_code),
       total_minutes_24h = (SELECT COALESCE(SUM(minutes_24h), 0) FROM islands WHERE creator_code = creators.creator_code),
       total_players_24h = (SELECT COALESCE(SUM(unique_players_24h), 0) FROM islands WHERE creator_code = creators.creator_code),
       total_ccu_now = (SELECT COALESCE(SUM(current_ccu), 0) FROM islands WHERE creator_code = creators.creator_code),
       updated_at = ?`,
  ).run(now);
}

export function pruneSnapshotsOlderThan(epochSec: number): number {
  const r = getDb().prepare('DELETE FROM island_ccu_snapshots WHERE ts < ?').run(epochSec);
  return r.changes;
}

export function pruneHourlyOlderThanForTail(epochSec: number, keepTopN: number): number {
  const db = getDb();
  const tracked = db
    .prepare(
      `SELECT code FROM islands
       ORDER BY COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC
       LIMIT ?`,
    )
    .all(keepTopN) as { code: string }[];
  const keep = new Set(tracked.map((r) => r.code));
  const all = db.prepare('SELECT DISTINCT code FROM island_metrics_hourly').all() as {
    code: string;
  }[];
  let total = 0;
  const delStmt = db.prepare('DELETE FROM island_metrics_hourly WHERE code = ? AND hour < ?');
  for (const r of all) {
    if (keep.has(r.code)) continue;
    total += delStmt.run(r.code, epochSec).changes;
  }
  return total;
}
