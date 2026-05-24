import { epic } from '../epic/client.js';
import {
  selectTrackedCodes,
  upsertHourlyMetrics,
  refreshIslandHotColumns,
} from './repo.js';
import type { MiniLogger } from '../lib/log.js';
import type { CombinedMetricsResponse } from '../epic/types.js';

const TIER1_N = 2000;
// Look back this far each run to backfill any holes from prior failures.
// Cheap because the same bucket just re-upserts.
const LOOKBACK_HOURS = 6;

function hourEpoch(ts: string): number {
  return Math.floor(new Date(ts).getTime() / 1000 / 3600) * 3600;
}

function pickByTs(arr: { value: number | null; timestamp: string }[] | undefined, ts: string): number | null {
  if (!arr) return null;
  const m = arr.find((x) => x.timestamp === ts);
  return m?.value ?? null;
}

function combinedToHourlyRows(c: CombinedMetricsResponse) {
  // Use peakCCU's timestamps as the canonical bucket index; other arrays
  // are aligned 1-to-1 by timestamp.
  const ts = (c.peakCCU ?? c.plays ?? c.minutesPlayed ?? []).map((b) => b.timestamp);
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

export async function runHourlyRollup(log: MiniLogger): Promise<{ note?: string }> {
  const codes = selectTrackedCodes(TIER1_N);
  if (codes.length === 0) {
    return { note: 'no tracked codes yet' };
  }
  const now = new Date();
  const from = new Date(now.getTime() - LOOKBACK_HOURS * 3600 * 1000);

  let okCount = 0;
  let failCount = 0;

  const results = await Promise.allSettled(
    codes.map(async (code) => {
      const c = await epic.getCombinedMetrics(code, 'hour', from, now);
      const rows = combinedToHourlyRows(c);
      upsertHourlyMetrics(code, rows);
      okCount++;
    }),
  );
  failCount = results.filter((r) => r.status === 'rejected').length;

  refreshIslandHotColumns(codes);
  log.info({ codes: codes.length, ok: okCount, failed: failCount }, 'hourly rollup done');
  return { note: `codes=${codes.length} ok=${okCount} failed=${failCount}` };
}
