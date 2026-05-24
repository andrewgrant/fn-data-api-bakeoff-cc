import { runMigrations } from '../db/migrate.js';
import { closeDb, getDb } from '../db/client.js';
import { runCatalogIncremental } from '../ingest/catalogCrawler.js';
import { runDiscovery } from '../ingest/discovery.js';
import { runLiveCcu } from '../ingest/liveCcu.js';
import { runHourlyRollup } from '../ingest/hourlyRollup.js';
import { runCreatorRollup } from '../ingest/creatorRollup.js';
import { recordJobRun } from '../ingest/state.js';
import { createLogger } from '../lib/log.js';

const log = createLogger();

async function step(name: string, fn: () => Promise<{ note?: string }>) {
  log.info({ step: name }, 'seed step starting');
  const t0 = Date.now();
  try {
    const r = await fn();
    recordJobRun(name, { ok: true, note: r?.note ?? null });
    log.info({ step: name, ms: Date.now() - t0, note: r?.note }, 'seed step ok');
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    recordJobRun(name, { ok: false, note: msg });
    log.error({ step: name, err: msg }, 'seed step failed');
    throw e;
  }
}

async function main() {
  log.info('seed: starting');
  runMigrations();
  const db = getDb();

  // Idempotency: if we already have a catalog, skip the expensive crawl —
  // the scheduler will keep it fresh. The discovery / live-ccu / rollup
  // steps are cheap enough to always rerun.
  const catalogSize =
    (db.prepare('SELECT COUNT(*) AS n FROM islands').get() as { n: number }).n;
  if (catalogSize < 10_000) {
    await step('catalog-crawl-incremental', () => runCatalogIncremental(log));
  } else {
    log.info({ catalogSize }, 'catalog already populated; skipping crawl');
  }

  await step('discovery', () => runDiscovery(log, 500));
  await step('live-ccu', () => runLiveCcu(log));
  await step('hourly-rollup', () => runHourlyRollup(log));
  await step('creator-rollup', () => runCreatorRollup(log));

  const ccuSeeded =
    (db.prepare('SELECT COUNT(*) AS n FROM islands WHERE current_ccu IS NOT NULL').get() as {
      n: number;
    }).n;
  log.info({ islands: catalogSize, withCurrentCcu: ccuSeeded }, 'seed: done');

  closeDb();
}

main().catch((e) => {
  log.error({ err: e instanceof Error ? e.message : String(e) }, 'seed failed');
  process.exit(1);
});
