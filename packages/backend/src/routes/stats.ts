import type { FastifyInstance } from 'fastify';

export async function statsRoutes(server: FastifyInstance) {
  server.get('/stats/global', async () => ({
    totalIslands: 0,
    totalCreators: 0,
    totalCcuNow: 0,
    totalMinutes24h: 0,
    jobs: [],
    generatedAt: Math.floor(Date.now() / 1000),
  }));
}
