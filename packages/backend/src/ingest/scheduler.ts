import cron from 'node-cron';
import type { Database } from 'better-sqlite3';
import { runCatalogIncremental, runCatalogFull } from './catalogCrawler.js';
import { runLiveCcu } from './liveCcu.js';
import { runHourlyRollup } from './hourlyRollup.js';
import {
  runDailyRollupTier1,
  runDailyRollupTier2,
  runDailyRollupTier3,
} from './dailyRollup.js';
import { runCreatorRollup } from './creatorRollup.js';
import { runPrune } from './prune.js';
import { runDiscovery } from './discovery.js';
import { recordJobRun, type JobName } from './state.js';
import type { MiniLogger } from '../lib/log.js';

type JobFn = (log: MiniLogger) => Promise<{ note?: string }>;

const inFlight = new Set<string>();

async function withGuard(name: JobName, log: MiniLogger, fn: JobFn) {
  if (inFlight.has(name)) {
    log.warn({ job: name }, 'previous run still in flight, skipping');
    return;
  }
  inFlight.add(name);
  const t0 = Date.now();
  try {
    const result = await fn(log);
    recordJobRun(name, { ok: true, note: result?.note ?? null });
    log.info({ job: name, ms: Date.now() - t0 }, 'job ok');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    recordJobRun(name, { ok: false, note: msg });
    log.error({ job: name, err: msg, ms: Date.now() - t0 }, 'job failed');
  } finally {
    inFlight.delete(name);
  }
}

export function startScheduler(_db: Database, log: MiniLogger) {
  log.info('scheduler starting');

  cron.schedule('2 * * * *', () => void withGuard('catalog-crawl-incremental', log, runCatalogIncremental));
  cron.schedule('0 2 * * 0', () => void withGuard('catalog-crawl-full', log, runCatalogFull), {
    timezone: 'UTC',
  });
  cron.schedule('5,15,25,35,45,55 * * * *', () => void withGuard('live-ccu', log, runLiveCcu));
  cron.schedule('15 * * * *', () => void withGuard('hourly-rollup', log, runHourlyRollup));
  cron.schedule('30 0 * * *', () => void withGuard('daily-rollup-tier1', log, runDailyRollupTier1), {
    timezone: 'UTC',
  });
  cron.schedule('45 0 * * *', () => void withGuard('daily-rollup-tier2', log, runDailyRollupTier2), {
    timezone: 'UTC',
  });
  cron.schedule('0 1 * * 0', () => void withGuard('daily-rollup-tier3', log, runDailyRollupTier3), {
    timezone: 'UTC',
  });
  cron.schedule('30 * * * *', () => void withGuard('creator-rollup', log, runCreatorRollup));
  // Discovery: try to find popular islands among the unscored ones every 30 min
  // until the catalog is well-covered. Runs in addition to the regular rollups.
  cron.schedule('20,50 * * * *', () => void withGuard('discovery', log, (l) => runDiscovery(l, 500)));
  cron.schedule('0 3 * * *', () => void withGuard('prune', log, runPrune), { timezone: 'UTC' });

  void kickstart(log);
}

async function kickstart(log: MiniLogger) {
  const { getDb } = await import('../db/client.js');
  try {
    const row = getDb().prepare('SELECT COUNT(*) AS n FROM islands').get() as { n: number };
    if (row.n === 0) {
      log.info('catalog is empty; running first incremental crawl now');
      await withGuard('catalog-crawl-incremental', log, runCatalogIncremental);
      await withGuard('discovery', log, (l) => runDiscovery(l, 500));
      await withGuard('live-ccu', log, runLiveCcu);
      await withGuard('hourly-rollup', log, runHourlyRollup);
      await withGuard('creator-rollup', log, runCreatorRollup);
    }
  } catch (e) {
    // Migrations may not have created `islands` yet on the very first boot if
    // someone misorders the calls. Tolerate.
    log.warn({ err: e instanceof Error ? e.message : String(e) }, 'kickstart skipped');
  }
}

export const __runJob = withGuard;
