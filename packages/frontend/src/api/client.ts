import { useQuery } from '@tanstack/react-query';
import type {
  Island,
  IslandsListResponse,
  HistoryResponse,
  HistoryWindow,
  HistoryMetric,
  IslandSort,
  CreatorsListResponse,
  CreatorSort,
  Creator,
  GlobalStats,
  HealthResponse,
  TagCount,
  ModeCount,
  SortDir,
} from '@fn/shared';

// In local dev and docker-compose, the frontend is served behind a proxy that
// forwards /api to the backend, so a relative base works. On split hosting
// (e.g. two Railway services) set VITE_API_BASE at build time to the backend's
// public origin, e.g. "https://fn-backend.up.railway.app/api". CORS is open.
const BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') || '/api';

async function get<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = new URL(path, window.location.origin);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url.toString(), { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json() as Promise<T>;
}

export interface IslandsQuery {
  sort?: IslandSort;
  dir?: SortDir;
  mode?: string;
  createdIn?: string;
  tags?: string;
  q?: string;
  since?: 'day' | 'week' | 'month' | 'all';
  limit?: number;
  offset?: number;
}

export function useIslands(q: IslandsQuery) {
  return useQuery({
    queryKey: ['islands', q],
    queryFn: () =>
      get<IslandsListResponse>(`${BASE}/islands`, {
        sort: q.sort,
        dir: q.dir,
        mode: q.mode,
        created_in: q.createdIn,
        tags: q.tags,
        q: q.q,
        since: q.since,
        limit: q.limit,
        offset: q.offset,
      }),
  });
}

export function useTrending(limit = 5) {
  return useQuery({
    queryKey: ['trending', limit],
    queryFn: () => get<{ rows: Island[] }>(`${BASE}/islands/trending`, { window: '24h', limit }),
  });
}

export function useIsland(code: string | undefined) {
  return useQuery({
    queryKey: ['island', code],
    enabled: !!code,
    queryFn: () => get<Island & { history24h?: number | null }>(`${BASE}/islands/${code}`),
  });
}

export function useIslandHistory(code: string | undefined, window: HistoryWindow, metric: HistoryMetric = 'ccu') {
  return useQuery({
    queryKey: ['island-history', code, window, metric],
    enabled: !!code,
    queryFn: () => get<HistoryResponse>(`${BASE}/islands/${code}/history`, { window, metric }),
  });
}

export function useRelatedIslands(code: string | undefined, limit = 6) {
  return useQuery({
    queryKey: ['island-related', code, limit],
    enabled: !!code,
    queryFn: () => get<{ rows: Island[] }>(`${BASE}/islands/${code}/related`, { limit }),
  });
}

export function useCreators(opts: { sort?: CreatorSort; limit?: number; offset?: number }) {
  return useQuery({
    queryKey: ['creators', opts],
    queryFn: () => get<CreatorsListResponse>(`${BASE}/creators`, opts),
  });
}

export function useCreator(code: string | undefined) {
  return useQuery({
    queryKey: ['creator', code],
    enabled: !!code,
    queryFn: () => get<{ creator: Creator; islands: Island[] }>(`${BASE}/creators/${code}`),
  });
}

export function useGlobalStats() {
  return useQuery({
    queryKey: ['global-stats'],
    queryFn: () => get<GlobalStats>(`${BASE}/stats/global`),
    refetchInterval: 60_000,
  });
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => get<HealthResponse>(`${BASE}/health`),
    refetchInterval: 30_000,
  });
}

export function useTags() {
  return useQuery({
    queryKey: ['tags'],
    queryFn: () => get<{ rows: TagCount[] }>(`${BASE}/meta/tags`),
  });
}

export function useModes() {
  return useQuery({
    queryKey: ['modes'],
    queryFn: () => get<{ rows: ModeCount[] }>(`${BASE}/meta/modes`),
  });
}
