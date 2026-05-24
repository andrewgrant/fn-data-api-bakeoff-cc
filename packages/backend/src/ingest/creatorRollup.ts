import { refreshCreatorAggregates } from './repo.js';
import type { MiniLogger } from '../lib/log.js';

export async function runCreatorRollup(_log: MiniLogger): Promise<{ note?: string }> {
  refreshCreatorAggregates();
  return { note: 'ok' };
}
