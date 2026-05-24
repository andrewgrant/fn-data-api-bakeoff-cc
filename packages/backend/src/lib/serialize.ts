import { getDb } from '../db/client.js';
import type { Island, Creator } from '@fn/shared';

interface IslandRow {
  code: string;
  title: string;
  display_name: string | null;
  category: string | null;
  created_in: string | null;
  creator_code: string | null;
  first_seen_at: number;
  last_refreshed_at: number;
  current_ccu: number | null;
  current_ccu_ts: number | null;
  peak_ccu_24h: number | null;
  peak_ccu_alltime: number | null;
  peak_ccu_alltime_at: number | null;
  plays_24h: number | null;
  unique_players_24h: number | null;
  minutes_24h: number | null;
  favorites_24h: number | null;
  recommends_24h: number | null;
  avg_playtime_24h: number | null;
  retention_24h: number | null;
  favorites_total: number | null;
}

export function rowToIsland(r: IslandRow, tags: string[]): Island {
  return {
    code: r.code,
    title: r.title,
    category: r.category,
    createdIn: r.created_in,
    creatorCode: r.creator_code,
    tags,
    firstSeenAt: r.first_seen_at,
    lastRefreshedAt: r.last_refreshed_at,
    currentCcu: r.current_ccu,
    currentCcuTs: r.current_ccu_ts,
    peakCcu24h: r.peak_ccu_24h,
    peakCcuAlltime: r.peak_ccu_alltime,
    peakCcuAlltimeAt: r.peak_ccu_alltime_at,
    plays24h: r.plays_24h,
    uniquePlayers24h: r.unique_players_24h,
    minutes24h: r.minutes_24h,
    favorites24h: r.favorites_24h,
    recommends24h: r.recommends_24h,
    avgPlaytime24h: r.avg_playtime_24h,
    retention24h: r.retention_24h,
    favoritesTotal: r.favorites_total,
  };
}

export function loadTagsFor(codes: string[]): Map<string, string[]> {
  if (codes.length === 0) return new Map();
  const placeholders = codes.map(() => '?').join(',');
  const rows = getDb()
    .prepare(`SELECT code, tag FROM island_tags WHERE code IN (${placeholders})`)
    .all(...codes) as { code: string; tag: string }[];
  const map = new Map<string, string[]>();
  for (const c of codes) map.set(c, []);
  for (const r of rows) map.get(r.code)!.push(r.tag);
  return map;
}

interface CreatorRow {
  creator_code: string;
  island_count: number;
  total_minutes_24h: number | null;
  total_players_24h: number | null;
  total_ccu_now: number | null;
  first_seen_at: number;
  updated_at: number;
}

export function rowToCreator(r: CreatorRow): Creator {
  return {
    creatorCode: r.creator_code,
    islandCount: r.island_count,
    totalMinutes24h: r.total_minutes_24h,
    totalPlayers24h: r.total_players_24h,
    totalCcuNow: r.total_ccu_now,
    firstSeenAt: r.first_seen_at,
    updatedAt: r.updated_at,
  };
}
