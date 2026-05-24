import { runMigrations } from '../db/migrate.js';
import { closeDb } from '../db/client.js';

const { applied } = runMigrations();
if (applied.length === 0) {
  console.log('migrations: nothing to apply');
} else {
  console.log(`migrations: applied ${applied.length}`);
  for (const f of applied) console.log(`  - ${f}`);
}
closeDb();
