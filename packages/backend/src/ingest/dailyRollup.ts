import { epic } from '../epic/client.js';
import {
  selectTrackedCodes,
  selectTier2Codes,
  selectAllCodes,
  upsertDailyMetrics,
} from './repo.js';
import type { MiniLogger } from '../lib/log.js';
import type { CombinedMetricsResponse, SingleMetricResponse } from '../epic/types.js';

const TIER1_N = 2000;
const TIER2_N = 18_000;
const DAYS_BACK = 7;

function dayEpoch(ts: string): number {
  const d = new Date(ts);
  d.setUTCHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

function pickByTs(arr: { value: number | null; timestamp: string }[] | undefined, ts: string): number | null {
  if (!arr) return null;
  const m = arr.find((x) => x.timestamp === ts);
  return m?.value ?? null;
}

function combinedToDailyRows(c: CombinedMetricsResponse) {
  const tsList = (c.peakCCU ?? c.plays ?? []).map((b) => b.timestamp);
  return tsList.map((t) => {
    const ret = c.retention?.find((r) => r.timestamp === t);
    return {
      day_epoch: dayEpoch(t),
      peak_ccu: pickByTs(c.peakCCU, t),
      unique_players: pickByTs(c.uniquePlayers, t),
      plays: pickByTs(c.plays, t),
      minutes_played: pickByTs(c.minutesPlayed, t),
      avg_minutes_per_player: pickByTs(c.averageMinutesPerPlayer, t),
      favorites: pickByTs(c.favorites, t),
      recommendations: pickByTs(c.recommendations, t),
      d1_retention: ret?.d1 ?? null,
      d7_retention: ret?.d7 ?? null,
    };
  });
}

function singleSeriesToDailyRows(
  resp: SingleMetricResponse,
  field: 'peak_ccu' | 'plays' | 'favorites',
) {
  return resp.intervals.map((b) => ({
    day_epoch: dayEpoch(b.timestamp),
    peak_ccu: field === 'peak_ccu' ? b.value : null,
    unique_players: null,
    plays: field === 'plays' ? b.value : null,
    minutes_played: null,
    avg_minutes_per_player: null,
    favorites: field === 'favorites' ? b.value : null,
    recommendations: null,
    d1_retention: null,
    d7_retention: null,
  }));
}

// Tier 1: full daily metrics for top N.
export async function runDailyRollupTier1(log: MiniLogger): Promise<{ note?: string }> {
  const codes = selectTrackedCodes(TIER1_N);
  if (codes.length === 0) return { note: 'no codes' };
  const now = new Date();
  const from = new Date(now.getTime() - DAYS_BACK * 24 * 3600 * 1000);

  let ok = 0;
  const results = await Promise.allSettled(
    codes.map(async (code) => {
      const c = await epic.getCombinedMetrics(code, 'day', from, now);
      const rows = combinedToDailyRows(c);
      upsertDailyMetrics(code, rows);
      ok++;
    }),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  log.info({ codes: codes.length, ok, failed }, 'daily tier1 done');
  return { note: `tier=1 codes=${codes.length} ok=${ok} failed=${failed}` };
}

// Tier 2: slim metrics (peak, plays, favorites) for next bracket.
export async function runDailyRollupTier2(log: MiniLogger): Promise<{ note?: string }> {
  const codes = selectTier2Codes(TIER1_N, TIER2_N);
  if (codes.length === 0) return { note: 'no codes' };
  const now = new Date();
  const from = new Date(now.getTime() - DAYS_BACK * 24 * 3600 * 1000);

  let ok = 0;
  const results = await Promise.allSettled(
    codes.map(async (code) => {
      // Fire all three metric series in parallel, merge by day_epoch.
      const [peak, plays, favs] = await Promise.all([
        epic.getSingleMetric(code, 'day', 'peak-ccu', from, now),
        epic.getSingleMetric(code, 'day', 'plays', from, now),
        epic.getSingleMetric(code, 'day', 'favorites', from, now),
      ]);
      const merged: Record<number, ReturnType<typeof singleSeriesToDailyRows>[number]> = {};
      for (const r of singleSeriesToDailyRows(peak, 'peak_ccu')) merged[r.day_epoch] = { ...(merged[r.day_epoch] ?? r), ...r };
      for (const r of singleSeriesToDailyRows(plays, 'plays')) merged[r.day_epoch] = { ...(merged[r.day_epoch] ?? r), plays: r.plays };
      for (const r of singleSeriesToDailyRows(favs, 'favorites')) merged[r.day_epoch] = { ...(merged[r.day_epoch] ?? r), favorites: r.favorites };
      upsertDailyMetrics(code, Object.values(merged));
      ok++;
    }),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  log.info({ codes: codes.length, ok, failed }, 'daily tier2 done');
  return { note: `tier=2 codes=${codes.length} ok=${ok} failed=${failed}` };
}

// Tier 3: weekly sample for the long tail — just peak-ccu, one call returns
// the whole 7-day window so we keep one row per (code, day).
export async function runDailyRollupTier3(log: MiniLogger): Promise<{ note?: string }> {
  const all = selectAllCodes();
  const tail = all.slice(TIER1_N + TIER2_N);
  if (tail.length === 0) return { note: 'no tail codes' };
  const now = new Date();
  const from = new Date(now.getTime() - DAYS_BACK * 24 * 3600 * 1000);

  let ok = 0;
  const results = await Promise.allSettled(
    tail.map(async (code) => {
      const peak = await epic.getSingleMetric(code, 'day', 'peak-ccu', from, now);
      upsertDailyMetrics(code, singleSeriesToDailyRows(peak, 'peak_ccu'));
      ok++;
    }),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  log.info({ codes: tail.length, ok, failed }, 'daily tier3 done');
  return { note: `tier=3 codes=${tail.length} ok=${ok} failed=${failed}` };
}
