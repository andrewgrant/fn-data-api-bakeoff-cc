// Shared types used by both backend and frontend. Kept deliberately minimal:
// the source of truth for shapes is the backend's JSON-schema route validation.

export type SortDir = 'asc' | 'desc';

export type IslandSort =
  | 'players_now'
  | 'peak_24h'
  | 'peak_alltime'
  | 'minutes_24h'
  | 'favorites_total'
  | 'favorites_24h'
  | 'plays_24h'
  | 'recommends_24h'
  | 'players_24h'
  | 'avg_playtime_24h'
  | 'retention_24h'
  | 'gain_24h_pct'
  | 'first_seen';

export type CreatorSort =
  | 'total_minutes_24h'
  | 'total_players_24h'
  | 'total_ccu_now'
  | 'island_count';

export type HistoryWindow = '1h' | '1d' | '1w' | '30d' | 'all';
export type HistoryMetric = 'ccu' | 'plays' | 'minutes' | 'favorites';

export interface Island {
  code: string;
  title: string;
  category: string | null;
  createdIn: string | null;
  creatorCode: string | null;
  tags: string[];
  firstSeenAt: number;
  lastRefreshedAt: number;

  currentCcu: number | null;
  currentCcuTs: number | null;
  peakCcu24h: number | null;
  peakCcuAlltime: number | null;
  peakCcuAlltimeAt: number | null;
  plays24h: number | null;
  uniquePlayers24h: number | null;
  minutes24h: number | null;
  favorites24h: number | null;
  recommends24h: number | null;
  avgPlaytime24h: number | null;
  retention24h: number | null;
  favoritesTotal: number | null;
}

export interface IslandsListResponse {
  rows: Island[];
  total: number;
  limit: number;
  offset: number;
}

export interface Creator {
  creatorCode: string;
  islandCount: number;
  totalMinutes24h: number | null;
  totalPlayers24h: number | null;
  totalCcuNow: number | null;
  firstSeenAt: number;
  updatedAt: number;
}

export interface CreatorsListResponse {
  rows: Creator[];
  total: number;
  limit: number;
  offset: number;
}

export interface HistoryPoint {
  ts: number;
  value: number | null;
}

export interface HistoryResponse {
  code: string;
  metric: HistoryMetric;
  window: HistoryWindow;
  points: HistoryPoint[];
}

export interface IngestJobStatus {
  job: string;
  lastRunAt: number | null;
  ok: boolean;
  lagSeconds: number | null;
  note: string | null;
}

export interface GlobalStats {
  totalIslands: number;
  totalCreators: number;
  totalCcuNow: number;
  totalMinutes24h: number;
  jobs: IngestJobStatus[];
  generatedAt: number;
}

export interface HealthResponse {
  ok: boolean;
  db: 'ok' | 'fail';
  ingest: Record<string, IngestJobStatus>;
}

export interface TagCount {
  tag: string;
  count: number;
}

export interface ModeCount {
  mode: string;
  count: number;
}
