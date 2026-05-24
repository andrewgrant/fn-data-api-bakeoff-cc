// One-off bulk discovery. Use to score the catalog quickly.
//   tsx src/scripts/bulk-discover.ts [totalCodes] [batchSize]
// Defaults to 10000 codes in batches of 1000.
import { runMigrations } from '../db/migrate.js';
import { closeDb } from '../db/client.js';
import { runDiscovery } from '../ingest/discovery.js';
import { recordJobRun } from '../ingest/state.js';
import { createLogger } from '../lib/log.js';

const total = Number(process.argv[2] ?? 10000);
const batch = Number(process.argv[3] ?? 1000);
const log = createLogger();

(async () => {
  runMigrations();
  let scored = 0;
  let withCcu = 0;
  let i = 0;
  while (scored < total) {
    const t0 = Date.now();
    const r = await runDiscovery(log, batch);
    recordJobRun('discovery', { ok: true, note: r.note ?? null });
    // Parse the note crudely to extract progress; not load-bearing.
    const m = /codes=(\d+) ok=(\d+) withCcu=(\d+)/.exec(r.note ?? '');
    const cs = m ? Number(m[1]) : batch;
    const wc = m ? Number(m[3]) : 0;
    scored += cs;
    withCcu += wc;
    i++;
    log.info(
      { iter: i, batchMs: Date.now() - t0, cumulativeScored: scored, cumulativeWithCcu: withCcu },
      'bulk discovery iter',
    );
    if (cs === 0) {
      log.info('no more unscored codes; stopping');
      break;
    }
  }
  log.info({ scored, withCcu }, 'bulk discovery done');
  closeDb();
})().catch((e) => {
  log.error({ err: e instanceof Error ? e.message : String(e) }, 'bulk discovery failed');
  process.exit(1);
});
