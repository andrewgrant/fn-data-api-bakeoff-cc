import type { MiniLogger } from '../lib/log.js';

export async function runCatalogIncremental(_log: MiniLogger): Promise<{ note?: string }> {
  return { note: 'stub' };
}

export async function runCatalogFull(_log: MiniLogger): Promise<{ note?: string }> {
  return { note: 'stub' };
}
