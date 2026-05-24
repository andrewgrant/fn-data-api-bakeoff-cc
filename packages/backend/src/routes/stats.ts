import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { readAllJobStatus, jobLagSeconds, JOB_CADENCE_SECONDS } from '../ingest/state.js';
import type { GlobalStats, IngestJobStatus } from '@fn/shared';

export async function statsRoutes(server: FastifyInstance) {
  server.get('/stats/global', async (): Promise<GlobalStats> => {
    const db = getDb();
    const islands = (db.prepare('SELECT COUNT(*) AS n FROM islands').get() as { n: number }).n;
    const creators = (db.prepare('SELECT COUNT(*) AS n FROM creators').get() as { n: number }).n;
    const ccuRow = db
      .prepare('SELECT COALESCE(SUM(current_ccu), 0) AS s FROM islands WHERE current_ccu IS NOT NULL')
      .get() as { s: number };
    const minutesRow = db
      .prepare('SELECT COALESCE(SUM(minutes_24h), 0) AS s FROM islands WHERE minutes_24h IS NOT NULL')
      .get() as { s: number };

    const jobs: IngestJobStatus[] = readAllJobStatus().map((j) => ({
      job: j.job,
      lastRunAt: j.lastRunAt,
      ok: j.ok,
      lagSeconds: jobLagSeconds(j.lastRunAt),
      note: j.note,
    }));

    return {
      totalIslands: islands,
      totalCreators: creators,
      totalCcuNow: ccuRow.s,
      totalMinutes24h: minutesRow.s,
      jobs,
      generatedAt: Math.floor(Date.now() / 1000),
    };
  });

  server.get('/stats/cadence', async () => ({ cadenceSeconds: JOB_CADENCE_SECONDS }));
}
