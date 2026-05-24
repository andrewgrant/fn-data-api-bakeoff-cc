import { request } from 'undici';
import { config } from '../config.js';
import type {
  IslandsListResponse,
  IslandDetail,
  SingleMetricResponse,
  CombinedMetricsResponse,
  Interval,
  SingleMetric,
} from './types.js';

const USER_AGENT = 'fn-islands-bakeoff/0.1 (+https://github.com/andrewgrant/fn-data-api-bakeoff-cc)';

export class EpicApiError extends Error {
  constructor(public status: number, public path: string, public bodySnippet: string) {
    super(`epic api ${status} ${path}: ${bodySnippet.slice(0, 200)}`);
  }
}

interface RetryOpts {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
}

function jitter(ms: number): number {
  return ms / 2 + Math.random() * (ms / 2);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// Token bucket / concurrency limiter shared across all callers in a process.
// undici handles connection pooling; we just cap concurrent in-flight requests.
class ConcurrencyGate {
  private current = 0;
  private waiters: Array<() => void> = [];
  constructor(private max: number) {}

  async acquire() {
    if (this.current < this.max) {
      this.current++;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.current++;
  }

  release() {
    this.current--;
    const next = this.waiters.shift();
    if (next) next();
  }
}

const gate = new ConcurrencyGate(config.epicConcurrency);

async function get<T>(path: string, opts: RetryOpts = {}): Promise<T> {
  const retries = opts.retries ?? 5;
  const baseDelay = opts.baseDelayMs ?? 500;
  const maxDelay = opts.maxDelayMs ?? 60_000;
  const url = `${config.epicBaseUrl}${path}`;
  let attempt = 0;
  // Acquire once per call (not per retry) — retries are still a "single op"
  // from the caller's perspective and we don't want backoff to also block.
  await gate.acquire();
  try {
    while (true) {
      attempt++;
      try {
        const headers: Record<string, string> = {
          accept: 'application/json',
          'user-agent': USER_AGENT,
        };
        if (config.epicOauthToken) {
          headers.authorization = `Bearer ${config.epicOauthToken}`;
        }
        const res = await request(url, { method: 'GET', headers });
        const status = res.statusCode;
        if (status >= 200 && status < 300) {
          return (await res.body.json()) as T;
        }
        const text = await res.body.text();
        const retryable = status === 429 || (status >= 500 && status < 600);
        if (!retryable || attempt > retries) {
          throw new EpicApiError(status, path, text);
        }
        const retryAfter = Number(res.headers['retry-after']);
        const delay = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, maxDelay)
          : Math.min(jitter(baseDelay * 2 ** (attempt - 1)), maxDelay);
        await sleep(delay);
        continue;
      } catch (err) {
        if (err instanceof EpicApiError) throw err;
        if (attempt > retries) throw err;
        const delay = Math.min(jitter(baseDelay * 2 ** (attempt - 1)), maxDelay);
        await sleep(delay);
      }
    }
  } finally {
    gate.release();
  }
}

function isoNoMs(d: Date): string {
  // Epic accepts ISO 8601 with or without ms; trim to keep URLs shorter.
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export const epic = {
  listIslands(opts: { size?: number; after?: string | null } = {}) {
    const params = new URLSearchParams();
    params.set('size', String(opts.size ?? 1000));
    if (opts.after) params.set('after', opts.after);
    return get<IslandsListResponse>(`/islands?${params.toString()}`);
  },

  getIsland(code: string) {
    return get<IslandDetail>(`/islands/${encodeURIComponent(code)}`);
  },

  getCombinedMetrics(code: string, interval: Interval, from: Date, to: Date) {
    const p = new URLSearchParams({ from: isoNoMs(from), to: isoNoMs(to) });
    return get<CombinedMetricsResponse>(
      `/islands/${encodeURIComponent(code)}/metrics/${interval}?${p.toString()}`,
    );
  },

  getSingleMetric(
    code: string,
    interval: Interval,
    metric: SingleMetric,
    from: Date,
    to: Date,
  ) {
    const p = new URLSearchParams({ from: isoNoMs(from), to: isoNoMs(to) });
    return get<SingleMetricResponse>(
      `/islands/${encodeURIComponent(code)}/metrics/${interval}/${metric}?${p.toString()}`,
    );
  },
};

export const __test = { get, ConcurrencyGate };
