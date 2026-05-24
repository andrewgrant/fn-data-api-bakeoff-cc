import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { TtlLruCache } from '../lib/cache.js';

const cache = new TtlLruCache<unknown>(8, 5 * 60_000);

export async function metaRoutes(server: FastifyInstance) {
  server.get('/meta/tags', async () => {
    const cached = cache.get('tags');
    if (cached) return cached;
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT tag, COUNT(*) AS count FROM island_tags
         GROUP BY tag
         ORDER BY count DESC, tag ASC
         LIMIT 500`,
      )
      .all() as { tag: string; count: number }[];
    const out = { rows };
    cache.set('tags', out);
    return out;
  });

  server.get('/meta/modes', async () => {
    const cached = cache.get('modes');
    if (cached) return cached;
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT COALESCE(created_in, 'unknown') AS mode, COUNT(*) AS count FROM islands
         GROUP BY created_in ORDER BY count DESC`,
      )
      .all() as { mode: string; count: number }[];
    const out = { rows };
    cache.set('modes', out);
    return out;
  });
}
