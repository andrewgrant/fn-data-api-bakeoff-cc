import { buildServer } from './server.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { startScheduler } from './ingest/scheduler.js';
import { getDb, closeDb } from './db/client.js';
import { createLogger } from './lib/log.js';

async function main() {
  runMigrations();
  const db = getDb();

  const server = await buildServer();
  await server.listen({ port: config.port, host: config.host });
  server.log.info({ port: config.port }, 'backend listening');

  if (config.ingestEnabled) {
    startScheduler(db, createLogger());
  } else {
    server.log.warn('INGEST_ENABLED=false; cron scheduler disabled');
  }

  const shutdown = async (signal: string) => {
    server.log.info({ signal }, 'shutting down');
    await server.close();
    closeDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('fatal:', err);
  process.exit(1);
});
