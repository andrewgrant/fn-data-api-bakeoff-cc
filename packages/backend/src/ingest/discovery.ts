import { epic } from '../epic/client.js';
import {
  selectUnscoredCodes,
  KNOWN_POPULAR_CODES,
  upsertHourlyMetrics,
  upsertDailyMetrics,
  refreshIslandHotColumns,
} from './repo.js';
import type { MiniLogger } from '../lib/log.js';
import type { CombinedMetricsResponse } from '../epic/types.js';

// Goal: find the truly popular islands when we have no scoring data.
// Strategy: for a sample of unscored islands, fetch 24h hourly metrics; this
// populates peak_ccu_24h via refreshIslandHotColumns, which then drives the
// "tracked" set selection that the other jobs rely on.

const DEFAULT_SAMPLE = 1000;

function hourEpoch(ts: string): number {
  return Math.floor(new Date(ts).getTime() / 1000 / 3600) * 3600;
}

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

function toHourlyRows(c: CombinedMetricsResponse) {
  const ts = (c.peakCCU ?? c.plays ?? []).map((b) => b.timestamp);
  return ts.map((t) => ({
    hour: hourEpoch(t),
    peak_ccu: pickByTs(c.peakCCU, t),
    unique_players: pickByTs(c.uniquePlayers, t),
    plays: pickByTs(c.plays, t),
    minutes_played: pickByTs(c.minutesPlayed, t),
    favorites: pickByTs(c.favorites, t),
    recommendations: pickByTs(c.recommendations, t),
  }));
}

function toDailyRows(c: CombinedMetricsResponse) {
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

export async function runDiscovery(
  log: MiniLogger,
  sampleSize = DEFAULT_SAMPLE,
): Promise<{ note?: string }> {
  // Include hand-picked known popular codes alongside the sampled unscored
  // ones — the popular set may already exist in `islands` (so they'd be
  // scored eventually anyway) but seeding them explicitly guarantees the
  // demo lights up immediately.
  const sampled = selectUnscoredCodes(sampleSize);
  const codes = Array.from(new Set([...KNOWN_POPULAR_CODES, ...sampled]));
  if (codes.length === 0) return { note: 'nothing to discover' };

  const now = new Date();
  const hourlyFrom = new Date(now.getTime() - 24 * 3600 * 1000);
  const dailyFrom = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

  let hourlyOk = 0;
  let dailyOk = 0;
  let withCcu = 0;

  const results = await Promise.allSettled(
    codes.map(async (code) => {
      // One combined-hour call + one combined-day call per island. Hour gives
      // us the 24h hot columns; day gives us alltime backfill we'd otherwise
      // never get for islands we discover for the first time.
      const [hr, dy] = await Promise.all([
        epic.getCombinedMetrics(code, 'hour', hourlyFrom, now),
        epic.getCombinedMetrics(code, 'day', dailyFrom, now),
      ]);
      const hourlyRows = toHourlyRows(hr);
      const dailyRows = toDailyRows(dy);
      upsertHourlyMetrics(code, hourlyRows);
      upsertDailyMetrics(code, dailyRows);
      hourlyOk++;
      dailyOk++;
      // Cheap signal: did any peakCCU bucket have a non-null value?
      if ((hr.peakCCU ?? []).some((b) => b.value !== null)) withCcu++;
    }),
  );
  const failed = results.filter((r) => r.status === 'rejected').length;

  refreshIslandHotColumns(codes);
  log.info(
    { codes: codes.length, hourlyOk, dailyOk, withCcu, failed },
    'discovery done',
  );
  return {
    note: `codes=${codes.length} hourlyOk=${hourlyOk} dailyOk=${dailyOk} withCcu=${withCcu} failed=${failed}`,
  };
}
