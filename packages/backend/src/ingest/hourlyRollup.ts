import type { MiniLogger } from '../lib/log.js';

export async function runHourlyRollup(_log: MiniLogger): Promise<{ note?: string }> {
  return { note: 'stub' };
}
