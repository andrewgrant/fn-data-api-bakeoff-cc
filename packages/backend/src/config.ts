import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..', '..', '..');

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`env ${name} must be an integer`);
  return n;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === '1' || raw.toLowerCase() === 'true';
}

export const config = {
  port: envInt('PORT', 3101),
  host: process.env.HOST ?? '0.0.0.0',
  databasePath: process.env.DATABASE_PATH
    ? path.resolve(process.env.DATABASE_PATH)
    : path.join(repoRoot, 'data', 'app.sqlite'),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  nodeEnv: process.env.NODE_ENV ?? 'development',

  ingestEnabled: envBool('INGEST_ENABLED', true),
  epicConcurrency: envInt('EPIC_CONCURRENCY', 5),
  epicOauthToken: process.env.EPIC_OAUTH_TOKEN || null,
  epicBaseUrl: process.env.EPIC_BASE_URL ?? 'https://api.fortnite.com/ecosystem/v1',
} as const;

export type Config = typeof config;
