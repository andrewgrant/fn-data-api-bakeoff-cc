import type { FastifyInstance } from 'fastify';

export async function islandsRoutes(server: FastifyInstance) {
  server.get('/islands', async () => ({ rows: [], total: 0, limit: 50, offset: 0 }));
  server.get('/islands/trending', async () => ({ rows: [] }));
  server.get('/islands/:code', async () => ({}));
  server.get('/islands/:code/history', async () => ({ points: [] }));
  server.get('/islands/:code/related', async () => ({ rows: [] }));
}
