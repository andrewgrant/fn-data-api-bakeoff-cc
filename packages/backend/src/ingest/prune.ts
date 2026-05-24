import { pruneSnapshotsOlderThan, pruneHourlyOlderThanForTail } from './repo.js';
import type { MiniLogger } from '../lib/log.js';

export async function runPrune(log: MiniLogger): Promise<{ note?: string }> {
  const now = Math.floor(Date.now() / 1000);
  const snap = pruneSnapshotsOlderThan(now - 30 * 24 * 3600);
  const hourly = pruneHourlyOlderThanForTail(now - 90 * 24 * 3600, 2000);
  log.info({ snapshotsDeleted: snap, hourlyDeleted: hourly }, 'prune done');
  return { note: `snap=${snap} hourly=${hourly}` };
}
