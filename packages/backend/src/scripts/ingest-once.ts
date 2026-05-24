import { runMigrations } from '../db/migrate.js';
import { closeDb } from '../db/client.js';
import { runCatalogIncremental, runCatalogFull } from '../ingest/catalogCrawler.js';
import { runLiveCcu } from '../ingest/liveCcu.js';
import { runHourlyRollup } from '../ingest/hourlyRollup.js';
import {
  runDailyRollupTier1,
  runDailyRollupTier2,
  runDailyRollupTier3,
} from '../ingest/dailyRollup.js';
import { runCreatorRollup } from '../ingest/creatorRollup.js';
import { runPrune } from '../ingest/prune.js';
import { runDiscovery } from '../ingest/discovery.js';
import { recordJobRun } from '../ingest/state.js';
import { createLogger, type MiniLogger } from '../lib/log.js';

const jobs: Record<string, (l: MiniLogger) => Promise<{ note?: string }>> = {
  'catalog-crawl-incremental': runCatalogIncremental,
  'catalog-crawl-full': runCatalogFull,
  'live-ccu': runLiveCcu,
  'hourly-rollup': runHourlyRollup,
  'daily-rollup-tier1': runDailyRollupTier1,
  'daily-rollup-tier2': runDailyRollupTier2,
  'daily-rollup-tier3': runDailyRollupTier3,
  'creator-rollup': runCreatorRollup,
  discovery: (l) => runDiscovery(l, 500),
  prune: runPrune,
};

const log = createLogger();
const arg = process.argv[2];

if (!arg) {
  console.error(`usage: ingest:once <job>\navailable: ${Object.keys(jobs).join(', ')}`);
  process.exit(2);
}

const fn = jobs[arg];
if (!fn) {
  console.error(`unknown job "${arg}"\navailable: ${Object.keys(jobs).join(', ')}`);
  process.exit(2);
}

(async () => {
  runMigrations();
  const t0 = Date.now();
  try {
    const r = await fn(log);
    recordJobRun(arg, { ok: true, note: r?.note ?? null });
    log.info({ job: arg, ms: Date.now() - t0, note: r?.note }, 'job ok');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    recordJobRun(arg, { ok: false, note: msg });
    log.error({ job: arg, err: msg }, 'job failed');
    process.exitCode = 1;
  } finally {
    closeDb();
  }
})();
