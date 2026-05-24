import { epic } from '../epic/client.js';
import { selectTrackedCodes, insertCcuSnapshot } from './repo.js';
import type { MiniLogger } from '../lib/log.js';

const TOP_N = 500;

// Run /metrics/minute/peak-ccu for the top-N tracked islands, take the most
// recent non-null bucket, persist as an island_ccu_snapshots row. Updates the
// denormalized current_ccu column on islands in the same transaction.
export async function runLiveCcu(log: MiniLogger): Promise<{ note?: string }> {
  const codes = selectTrackedCodes(TOP_N);
  if (codes.length === 0) {
    return { note: 'no tracked codes yet' };
  }

  const now = new Date();
  const from = new Date(now.getTime() - 30 * 60 * 1000);
  let inserted = 0;
  let nullBuckets = 0;
  let errored = 0;

  // Concurrency is enforced inside the Epic client gate; we just dispatch
  // and await the lot. P-throughput is bounded by the gate.
  const results = await Promise.allSettled(
    codes.map(async (code) => {
      try {
        const resp = await epic.getSingleMetric(code, 'minute', 'peak-ccu', from, now);
        const buckets = resp.intervals ?? [];
        // Latest non-null bucket
        let chosen: { ts: number; value: number } | null = null;
        for (let i = buckets.length - 1; i >= 0; i--) {
          const b = buckets[i];
          if (b.value !== null && b.value !== undefined) {
            chosen = { ts: Math.floor(new Date(b.timestamp).getTime() / 1000), value: b.value };
            break;
          }
        }
        if (!chosen) {
          nullBuckets++;
          return;
        }
        insertCcuSnapshot(code, chosen.ts, chosen.value);
        inserted++;
      } catch (e) {
        errored++;
        throw e;
      }
    }),
  );

  const failed = results.filter((r) => r.status === 'rejected').length;
  log.info({ codes: codes.length, inserted, nullBuckets, errored: failed }, 'live-ccu done');
  return {
    note: `codes=${codes.length} inserted=${inserted} null=${nullBuckets} errored=${failed}`,
  };
}
