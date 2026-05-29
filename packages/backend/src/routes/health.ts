import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { readAllJobStatus, jobLagSeconds, JOB_CADENCE_SECONDS } from '../ingest/state.js';

export async function healthRoutes(server: FastifyInstance) {
  // Liveness: 200 as long as the process is up and the DB is reachable.
  // Does NOT factor in job lag, so platform healthchecks won't restart-loop
  // the container just because ingestion is behind. Use this for Railway /
  // k8s liveness probes; use /health for the deep readiness view.
  server.get('/health/live', async (_req, reply) => {
    try {
      getDb().prepare('SELECT 1').get();
      return { ok: true };
    } catch {
      reply.code(503);
      return { ok: false };
    }
  });

  server.get('/health', async (_req, reply) => {
    let dbOk: 'ok' | 'fail' = 'ok';
    try {
      getDb().prepare('SELECT 1').get();
    } catch {
      dbOk = 'fail';
    }

    const jobs = readAllJobStatus();
    const ingest: Record<string, ReturnType<typeof toIngestEntry>> = {};
    let degraded = false;
    for (const j of jobs) {
      const cadence = JOB_CADENCE_SECONDS[j.job] ?? null;
      const lag = jobLagSeconds(j.lastRunAt);
      if (cadence && lag !== null && lag > cadence * 2) degraded = true;
      ingest[j.job] = toIngestEntry(j.job, j.lastRunAt, j.ok, lag, j.note);
    }

    const ok = dbOk === 'ok' && !degraded;
    if (!ok) reply.code(503);
    return { ok, db: dbOk, ingest };
  });
}

function toIngestEntry(
  job: string,
  lastRunAt: number | null,
  ok: boolean,
  lagSeconds: number | null,
  note: string | null,
) {
  return { job, lastRunAt, ok, lagSeconds, note };
}
