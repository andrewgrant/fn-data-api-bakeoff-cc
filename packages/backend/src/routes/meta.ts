import type { FastifyInstance } from 'fastify';

export async function metaRoutes(server: FastifyInstance) {
  server.get('/meta/tags', async () => ({ rows: [] }));
  server.get('/meta/modes', async () => ({ rows: [] }));
}
