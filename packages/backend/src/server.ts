import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { config } from './config.js';
import { registerRoutes } from './routes/index.js';

export async function buildServer() {
  const server = Fastify({
    logger: {
      level: config.logLevel,
      transport:
        config.nodeEnv === 'development'
          ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss.l', singleLine: true } }
          : undefined,
    },
    trustProxy: true,
  });

  await server.register(helmet, {
    contentSecurityPolicy: false,
  });
  await server.register(cors, {
    origin: true,
    methods: ['GET', 'OPTIONS'],
  });
  await server.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    allowList: (req) => req.url === '/api/health',
  });

  await registerRoutes(server);

  return server;
}
