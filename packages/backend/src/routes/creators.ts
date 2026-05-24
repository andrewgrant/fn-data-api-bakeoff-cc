import type { FastifyInstance } from 'fastify';

export async function creatorsRoutes(server: FastifyInstance) {
  server.get('/creators', async () => ({ rows: [], total: 0, limit: 50, offset: 0 }));
  server.get('/creators/:code', async () => ({}));
}
