// Container entrypoint: run migrations idempotently, then start the server.
// Kept as plain JS so it works against the compiled dist/ without TS at runtime.
import('../db/migrate.js').then(async ({ runMigrations }) => {
  try {
    const { applied } = runMigrations();
    if (applied.length) {
      console.log(`boot: applied ${applied.length} migration(s): ${applied.join(', ')}`);
    } else {
      console.log('boot: schema up to date');
    }
  } catch (e) {
    console.error('boot: migration failed', e);
    process.exit(1);
  }
  await import('../index.js');
});
