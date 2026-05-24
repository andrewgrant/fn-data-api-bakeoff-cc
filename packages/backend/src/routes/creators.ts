import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { rowToCreator, rowToIsland, loadTagsFor } from '../lib/serialize.js';
import { TtlLruCache } from '../lib/cache.js';

const cache = new TtlLruCache<unknown>(128, 30_000);

const SORT_COLUMNS: Record<string, string> = {
  total_minutes_24h: 'total_minutes_24h',
  total_players_24h: 'total_players_24h',
  total_ccu_now: 'total_ccu_now',
  island_count: 'island_count',
};

const CREATOR_COLUMNS = `
  creator_code, island_count, total_minutes_24h, total_players_24h,
  total_ccu_now, first_seen_at, updated_at
`;

const ISLAND_COLUMNS = `
  code, title, display_name, category, created_in, creator_code,
  first_seen_at, last_refreshed_at,
  current_ccu, current_ccu_ts,
  peak_ccu_24h, peak_ccu_alltime, peak_ccu_alltime_at,
  plays_24h, unique_players_24h, minutes_24h,
  favorites_24h, recommends_24h, avg_playtime_24h, retention_24h, favorites_total
`;

export async function creatorsRoutes(server: FastifyInstance) {
  server.get(
    '/creators',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            sort: { type: 'string', enum: Object.keys(SORT_COLUMNS) },
            limit: { type: 'integer', minimum: 1, maximum: 200 },
            offset: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
    async (req) => {
      const q = req.query as Record<string, string | undefined>;
      const cacheKey = req.url;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const sort = q.sort ?? 'total_ccu_now';
      const orderCol = SORT_COLUMNS[sort] ?? 'total_ccu_now';
      const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
      const offset = Math.max(0, Number(q.offset) || 0);

      const db = getDb();
      const total = (db.prepare('SELECT COUNT(*) AS n FROM creators').get() as { n: number }).n;
      const rows = db
        .prepare(
          `SELECT ${CREATOR_COLUMNS}
           FROM creators
           WHERE ${orderCol} IS NOT NULL AND ${orderCol} > 0
           ORDER BY ${orderCol} DESC NULLS LAST
           LIMIT ? OFFSET ?`,
        )
        .all(limit, offset) as Parameters<typeof rowToCreator>[0][];

      const out = { rows: rows.map(rowToCreator), total, limit, offset };
      cache.set(cacheKey, out);
      return out;
    },
  );

  server.get(
    '/creators/:code',
    {
      schema: {
        params: {
          type: 'object',
          required: ['code'],
          properties: { code: { type: 'string', minLength: 1 } },
        },
      },
    },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const db = getDb();
      const cRow = db
        .prepare(`SELECT ${CREATOR_COLUMNS} FROM creators WHERE creator_code = ?`)
        .get(code) as Parameters<typeof rowToCreator>[0] | undefined;
      if (!cRow) {
        reply.code(404);
        return { error: 'not_found', code };
      }
      const iRows = db
        .prepare(
          `SELECT ${ISLAND_COLUMNS} FROM islands
           WHERE creator_code = ?
           ORDER BY COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC
           LIMIT 200`,
        )
        .all(code) as Parameters<typeof rowToIsland>[0][];
      const tagMap = loadTagsFor(iRows.map((r) => r.code));
      return {
        creator: rowToCreator(cRow),
        islands: iRows.map((r) => rowToIsland(r, tagMap.get(r.code) ?? [])),
      };
    },
  );
}
