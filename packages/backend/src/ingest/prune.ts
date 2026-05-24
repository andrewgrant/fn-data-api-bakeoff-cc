import type { MiniLogger } from '../lib/log.js';

export async function runPrune(_log: MiniLogger): Promise<{ note?: string }> {
  return { note: 'stub' };
}
