import { epic } from '../epic/client.js';
import { getDb } from '../db/client.js';
import {
  selectUnscoredCodes,
  KNOWN_POPULAR_CODES,
  upsertDailyMetrics,
} from './repo.js';
import type { MiniLogger } from '../lib/log.js';

// Goal: efficiently find the popular islands when we have no scoring data.
//
// Strategy: for a sample of unscored islands, fetch only `peak-ccu day` for
// the last 7 days. ONE API call per island, returning 7 buckets. We learn:
//   - max(values) -> peak_ccu_alltime
//   - all-null -> mark scored so we don't fetch again soon
//
// Once an island has a non-null alltime peak, it enters the "tracked" set and
// future hourly + live-ccu jobs will refresh it on their own cadence.
//
// At 5 req/s with 1 call/island, 500 islands = 100s; 5000 = 1000s. The
// scheduler default uses 500; the seed and ad-hoc scripts can pass more.

const DEFAULT_SAMPLE = 500;

function dayEpoch(ts: string): number {
  const d = new Date(ts);
  d.setUTCHours(0, 0, 0, 0);
  return Math.floor(d.getTime() / 1000);
}

export async function runDiscovery(
  log: MiniLogger,
  sampleSize = DEFAULT_SAMPLE,
): Promise<{ note?: string }> {
  // Always include the hand-picked bootstrap codes so the demo lights up
  // immediately even when sampleSize is small.
  const sampled = selectUnscoredCodes(sampleSize);
  const codes = Array.from(new Set([...KNOWN_POPULAR_CODES, ...sampled]));
  if (codes.length === 0) return { note: 'nothing to discover' };

  const now = new Date();
  const from = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

  let ok = 0;
  let withCcu = 0;
  let failed = 0;

  const db = getDb();
  // Single statement to mark an island as "scored but dead" — we set
  // peak_ccu_alltime to 0 (sentinel) so selectUnscoredCodes excludes it
  // and we don't keep wasting calls.
  const markDead = db.prepare(
    'UPDATE islands SET peak_ccu_alltime = 0, updated_at = ? WHERE code = ? AND peak_ccu_alltime IS NULL',
  );
  const markScored = db.prepare(
    `UPDATE islands SET
       peak_ccu_alltime = MAX(COALESCE(peak_ccu_alltime, 0), ?),
       peak_ccu_alltime_at = CASE WHEN ? > COALESCE(peak_ccu_alltime, 0) THEN ? ELSE peak_ccu_alltime_at END,
       updated_at = ?
     WHERE code = ?`,
  );
  const nowSec = Math.floor(Date.now() / 1000);

  const results = await Promise.allSettled(
    codes.map(async (code) => {
      const resp = await epic.getSingleMetric(code, 'day', 'peak-ccu', from, now);
      const buckets = resp.intervals ?? [];
      let peak = 0;
      let peakAt: number | null = null;
      for (const b of buckets) {
        if (b.value !== null && b.value !== undefined && b.value > peak) {
          peak = b.value;
          peakAt = Math.floor(new Date(b.timestamp).getTime() / 1000);
        }
      }
      if (peak > 0) {
        // Also persist the 7 daily peak-ccu buckets so the 30d/all chart on
        // the detail page has something to render before hourly catches up.
        const dailyRows = buckets.map((b) => ({
          day_epoch: dayEpoch(b.timestamp),
          peak_ccu: b.value,
          unique_players: null,
          plays: null,
          minutes_played: null,
          avg_minutes_per_player: null,
          favorites: null,
          recommendations: null,
          d1_retention: null,
          d7_retention: null,
        }));
        upsertDailyMetrics(code, dailyRows);
        markScored.run(peak, peak, peakAt, nowSec, code);
        withCcu++;
      } else {
        markDead.run(nowSec, code);
      }
      ok++;
    }),
  );
  failed = results.filter((r) => r.status === 'rejected').length;

  log.info({ codes: codes.length, ok, withCcu, failed }, 'discovery done');
  return { note: `codes=${codes.length} ok=${ok} withCcu=${withCcu} failed=${failed}` };
}
