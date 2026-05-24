import type { FastifyInstance } from 'fastify';
import { healthRoutes } from './health.js';
import { islandsRoutes } from './islands.js';
import { creatorsRoutes } from './creators.js';
import { statsRoutes } from './stats.js';
import { metaRoutes } from './meta.js';

export async function registerRoutes(server: FastifyInstance) {
  await server.register(healthRoutes, { prefix: '/api' });
  await server.register(islandsRoutes, { prefix: '/api' });
  await server.register(creatorsRoutes, { prefix: '/api' });
  await server.register(statsRoutes, { prefix: '/api' });
  await server.register(metaRoutes, { prefix: '/api' });
}
