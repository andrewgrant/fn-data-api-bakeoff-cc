import { getDb } from '../db/client.js';

export type JobName =
  | 'catalog-crawl-incremental'
  | 'catalog-crawl-full'
  | 'live-ccu'
  | 'hourly-rollup'
  | 'daily-rollup-tier1'
  | 'daily-rollup-tier2'
  | 'daily-rollup-tier3'
  | 'creator-rollup'
  | 'discovery'
  | 'prune';

// Expected interval between successful runs, in seconds. Used by /api/health
// to compute lag and mark the service degraded when something stops ticking.
export const JOB_CADENCE_SECONDS: Record<string, number> = {
  'catalog-crawl-incremental': 3600,
  'catalog-crawl-full': 7 * 24 * 3600,
  'live-ccu': 600,
  'hourly-rollup': 3600,
  'daily-rollup-tier1': 24 * 3600,
  'daily-rollup-tier2': 24 * 3600,
  'daily-rollup-tier3': 7 * 24 * 3600,
  'creator-rollup': 3600,
  discovery: 3600,
  prune: 24 * 3600,
};

export interface JobStatus {
  job: string;
  cursor: string | null;
  lastRunAt: number | null;
  ok: boolean;
  note: string | null;
}

export function readAllJobStatus(): JobStatus[] {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT job, cursor, last_ok_at AS lastRunAt, ok, note FROM ingest_state ORDER BY job',
    )
    .all() as { job: string; cursor: string | null; lastRunAt: number | null; ok: number; note: string | null }[];
  return rows.map((r) => ({
    job: r.job,
    cursor: r.cursor,
    lastRunAt: r.lastRunAt,
    ok: r.ok === 1,
    note: r.note,
  }));
}

export function readJobStatus(job: string): JobStatus | null {
  const db = getDb();
  const row = db
    .prepare(
      'SELECT job, cursor, last_ok_at AS lastRunAt, ok, note FROM ingest_state WHERE job = ?',
    )
    .get(job) as
    | { job: string; cursor: string | null; lastRunAt: number | null; ok: number; note: string | null }
    | undefined;
  if (!row) return null;
  return {
    job: row.job,
    cursor: row.cursor,
    lastRunAt: row.lastRunAt,
    ok: row.ok === 1,
    note: row.note,
  };
}

export function recordJobRun(
  job: string,
  opts: { ok: boolean; cursor?: string | null; note?: string | null },
) {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  db.prepare(
    `INSERT INTO ingest_state(job, cursor, updated_at, last_ok_at, ok, note)
     VALUES (@job, @cursor, @updated_at, @last_ok_at, @ok, @note)
     ON CONFLICT(job) DO UPDATE SET
       cursor = excluded.cursor,
       updated_at = excluded.updated_at,
       last_ok_at = CASE WHEN excluded.ok = 1 THEN excluded.updated_at ELSE ingest_state.last_ok_at END,
       ok = excluded.ok,
       note = excluded.note`,
  ).run({
    job,
    cursor: opts.cursor ?? null,
    updated_at: now,
    last_ok_at: opts.ok ? now : null,
    ok: opts.ok ? 1 : 0,
    note: opts.note ?? null,
  });
}

export function jobLagSeconds(lastRunAt: number | null): number | null {
  if (lastRunAt === null) return null;
  return Math.floor(Date.now() / 1000) - lastRunAt;
}
