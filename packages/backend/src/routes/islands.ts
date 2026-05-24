import type { FastifyInstance } from 'fastify';
import { getDb } from '../db/client.js';
import { rowToIsland, loadTagsFor } from '../lib/serialize.js';
import { TtlLruCache } from '../lib/cache.js';

const cache = new TtlLruCache<unknown>(256, 30_000);

// Maps the ?sort= API value to the SQL expression that backs it. The
// "players_now" sort falls back to peak_24h then peak_alltime so any island
// we've ever scored ranks above ones we've never touched — important while
// discovery is still catching up over the multi-hundred-thousand catalog.
const SORT_COLUMNS: Record<string, string> = {
  players_now: 'COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime)',
  peak_24h: 'COALESCE(peak_ccu_24h, peak_ccu_alltime)',
  peak_alltime: 'peak_ccu_alltime',
  minutes_24h: 'minutes_24h',
  favorites_total: 'favorites_total',
  favorites_24h: 'favorites_24h',
  plays_24h: 'plays_24h',
  recommends_24h: 'recommends_24h',
  players_24h: 'unique_players_24h',
  avg_playtime_24h: 'avg_playtime_24h',
  retention_24h: 'retention_24h',
  first_seen: 'first_seen_at',
};

const ISLAND_COLUMNS = `
  code, title, display_name, category, created_in, creator_code,
  first_seen_at, last_refreshed_at,
  current_ccu, current_ccu_ts,
  peak_ccu_24h, peak_ccu_alltime, peak_ccu_alltime_at,
  plays_24h, unique_players_24h, minutes_24h,
  favorites_24h, recommends_24h, avg_playtime_24h, retention_24h, favorites_total
`;

export async function islandsRoutes(server: FastifyInstance) {
  server.get(
    '/islands',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            sort: { type: 'string', enum: Object.keys(SORT_COLUMNS).concat(['gain_24h_pct']) },
            dir: { type: 'string', enum: ['asc', 'desc'] },
            mode: { type: 'string' },
            created_in: { type: 'string' },
            tags: { type: 'string' },
            q: { type: 'string' },
            since: { type: 'string', enum: ['day', 'week', 'month', 'all'] },
            limit: { type: 'integer', minimum: 1, maximum: 200 },
            offset: { type: 'integer', minimum: 0 },
            scored: { type: 'string', enum: ['true', 'false'] },
          },
        },
      },
    },
    async (req) => {
      const q = req.query as Record<string, string | undefined>;
      const cacheKey = req.url;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const sort = q.sort ?? 'players_now';
      const dir = (q.dir ?? 'desc') === 'asc' ? 'ASC' : 'DESC';
      const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
      const offset = Math.max(0, Number(q.offset) || 0);

      const where: string[] = [];
      const params: (string | number)[] = [];
      // Hide islands we've never scored OR confirmed dead, unless caller
      // opts in explicitly. Without this the homepage lists 200k+ blank
      // rows while discovery is still catching up.
      const showOnlyScored = q.scored !== 'false';
      if (showOnlyScored) {
        where.push(
          '(current_ccu > 0 OR peak_ccu_24h > 0 OR peak_ccu_alltime > 0)',
        );
      }
      if (q.mode) {
        where.push('category = ?');
        params.push(q.mode);
      }
      if (q.created_in) {
        where.push('created_in = ?');
        params.push(q.created_in);
      }
      if (q.q) {
        where.push('title LIKE ? COLLATE NOCASE');
        params.push(`%${q.q}%`);
      }
      if (q.since && q.since !== 'all') {
        const now = Math.floor(Date.now() / 1000);
        const cutoff =
          q.since === 'day' ? now - 86400 : q.since === 'week' ? now - 7 * 86400 : now - 30 * 86400;
        where.push('first_seen_at >= ?');
        params.push(cutoff);
      }
      if (q.tags) {
        const tagList = q.tags.split(',').map((t) => t.trim()).filter(Boolean);
        if (tagList.length > 0) {
          const placeholders = tagList.map(() => '?').join(',');
          where.push(
            `code IN (SELECT code FROM island_tags WHERE tag IN (${placeholders}) GROUP BY code HAVING COUNT(DISTINCT tag) = ?)`,
          );
          params.push(...tagList, tagList.length);
        }
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const orderCol = SORT_COLUMNS[sort] ?? 'current_ccu';

      const db = getDb();
      const total = (db
        .prepare(`SELECT COUNT(*) AS n FROM islands ${whereSql}`)
        .get(...params) as { n: number }).n;
      const rows = db
        .prepare(
          `SELECT ${ISLAND_COLUMNS}
           FROM islands ${whereSql}
           ORDER BY ${orderCol} ${dir} NULLS LAST, first_seen_at DESC
           LIMIT ? OFFSET ?`,
        )
        .all(...params, limit, offset) as Parameters<typeof rowToIsland>[0][];

      const tagMap = loadTagsFor(rows.map((r) => r.code));
      const out = {
        rows: rows.map((r) => rowToIsland(r, tagMap.get(r.code) ?? [])),
        total,
        limit,
        offset,
      };
      cache.set(cacheKey, out);
      return out;
    },
  );

  server.get(
    '/islands/trending',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            window: { type: 'string', enum: ['24h'] },
            limit: { type: 'integer', minimum: 1, maximum: 50 },
          },
        },
      },
    },
    async (req) => {
      const q = req.query as { limit?: number };
      const limit = Math.min(50, Math.max(1, Number(q.limit) || 10));
      const cacheKey = req.url;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      // Trending = highest absolute peak in last 24h relative to alltime peak.
      // Avoids picking islands with 1 -> 2 player jumps showing 100% gain.
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT ${ISLAND_COLUMNS}
           FROM islands
           WHERE peak_ccu_24h IS NOT NULL AND peak_ccu_24h > 0
           ORDER BY (CAST(peak_ccu_24h AS REAL) / NULLIF(COALESCE(peak_ccu_alltime, peak_ccu_24h), 0)) DESC,
                    peak_ccu_24h DESC
           LIMIT ?`,
        )
        .all(limit) as Parameters<typeof rowToIsland>[0][];
      const tagMap = loadTagsFor(rows.map((r) => r.code));
      const out = { rows: rows.map((r) => rowToIsland(r, tagMap.get(r.code) ?? [])) };
      cache.set(cacheKey, out);
      return out;
    },
  );

  server.get(
    '/islands/:code',
    {
      schema: {
        params: {
          type: 'object',
          required: ['code'],
          properties: { code: { type: 'string', pattern: '^[A-Za-z0-9_-]+(-[A-Za-z0-9_-]+){2}$' } },
        },
      },
    },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const db = getDb();
      const row = db
        .prepare(`SELECT ${ISLAND_COLUMNS} FROM islands WHERE code = ?`)
        .get(code) as Parameters<typeof rowToIsland>[0] | undefined;
      if (!row) {
        reply.code(404);
        return { error: 'not_found', code };
      }
      const tagMap = loadTagsFor([code]);
      return rowToIsland(row, tagMap.get(code) ?? []);
    },
  );

  server.get(
    '/islands/:code/history',
    {
      schema: {
        params: {
          type: 'object',
          required: ['code'],
          properties: { code: { type: 'string' } },
        },
        querystring: {
          type: 'object',
          properties: {
            window: { type: 'string', enum: ['1h', '1d', '1w', '30d', 'all'] },
            metric: { type: 'string', enum: ['ccu', 'plays', 'minutes', 'favorites'] },
          },
        },
      },
    },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const q = req.query as { window?: string; metric?: string };
      const win = (q.window ?? '1d') as '1h' | '1d' | '1w' | '30d' | 'all';
      const metric = (q.metric ?? 'ccu') as 'ccu' | 'plays' | 'minutes' | 'favorites';

      const cacheKey = req.url;
      const cached = cache.get(cacheKey);
      if (cached) return cached;

      const db = getDb();
      const exists = db.prepare('SELECT 1 FROM islands WHERE code = ?').get(code);
      if (!exists) {
        reply.code(404);
        return { error: 'not_found', code };
      }

      const now = Math.floor(Date.now() / 1000);
      let points: { ts: number; value: number | null }[] = [];

      // For 1h windows, use 10-min snapshots; for 1d / 1w, hourly buckets;
      // for 30d / all, daily buckets.
      if (win === '1h' && metric === 'ccu') {
        const since = now - 60 * 60;
        const rows = db
          .prepare(
            'SELECT ts, ccu AS value FROM island_ccu_snapshots WHERE code = ? AND ts >= ? ORDER BY ts ASC',
          )
          .all(code, since) as { ts: number; value: number }[];
        points = rows.map((r) => ({ ts: r.ts, value: r.value }));
      } else if (win === '1d' || win === '1w' || (win === '1h' && metric !== 'ccu')) {
        const hoursBack = win === '1w' ? 7 * 24 : 24;
        const since = now - hoursBack * 3600;
        const col =
          metric === 'ccu' ? 'peak_ccu' : metric === 'plays' ? 'plays' : metric === 'minutes' ? 'minutes_played' : 'favorites';
        const rows = db
          .prepare(
            `SELECT hour AS ts, ${col} AS value FROM island_metrics_hourly
             WHERE code = ? AND hour >= ? ORDER BY hour ASC`,
          )
          .all(code, since) as { ts: number; value: number | null }[];
        points = rows;
      } else {
        const daysBack = win === '30d' ? 30 : 365 * 5;
        const since = now - daysBack * 86400;
        const col =
          metric === 'ccu' ? 'peak_ccu' : metric === 'plays' ? 'plays' : metric === 'minutes' ? 'minutes_played' : 'favorites';
        const rows = db
          .prepare(
            `SELECT day_epoch AS ts, ${col} AS value FROM island_metrics_daily
             WHERE code = ? AND day_epoch >= ? ORDER BY day_epoch ASC`,
          )
          .all(code, since) as { ts: number; value: number | null }[];
        points = rows;
      }

      const out = { code, metric, window: win, points };
      cache.set(cacheKey, out);
      return out;
    },
  );

  server.get(
    '/islands/:code/related',
    {
      schema: {
        params: { type: 'object', required: ['code'], properties: { code: { type: 'string' } } },
        querystring: {
          type: 'object',
          properties: { limit: { type: 'integer', minimum: 1, maximum: 24 } },
        },
      },
    },
    async (req, reply) => {
      const { code } = req.params as { code: string };
      const q = req.query as { limit?: number };
      const limit = Math.min(24, Math.max(1, Number(q.limit) || 6));
      const db = getDb();
      const island = db
        .prepare('SELECT created_in, creator_code FROM islands WHERE code = ?')
        .get(code) as { created_in: string | null; creator_code: string | null } | undefined;
      if (!island) {
        reply.code(404);
        return { error: 'not_found', code };
      }
      // Same createdIn, ranked by current_ccu, excluding self.
      const rows = db
        .prepare(
          `SELECT ${ISLAND_COLUMNS}
           FROM islands
           WHERE code != ?
             AND (created_in = ? OR (? IS NULL AND created_in IS NULL))
             AND (peak_ccu_24h IS NOT NULL OR current_ccu IS NOT NULL)
           ORDER BY COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC
           LIMIT ?`,
        )
        .all(code, island.created_in, island.created_in, limit) as Parameters<typeof rowToIsland>[0][];
      const tagMap = loadTagsFor(rows.map((r) => r.code));
      return { rows: rows.map((r) => rowToIsland(r, tagMap.get(r.code) ?? [])) };
    },
  );
}
