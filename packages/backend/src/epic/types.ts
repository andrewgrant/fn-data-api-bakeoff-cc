// Shapes returned by api.fortnite.com/ecosystem/v1 — confirmed empirically.

export interface IslandListItem {
  code: string;
  creatorCode: string | null;
  title: string;
  createdIn: string | null;
  tags: string[];
  meta?: { page?: { cursor?: string } };
}

export interface IslandsListResponse {
  links: { next: string | null; prev: string | null };
  meta: { count: number; page: { nextCursor: string | null; prevCursor: string | null } };
  data: IslandListItem[];
}

export interface IslandDetail {
  code: string;
  creatorCode: string | null;
  title: string;
  displayName?: string | null;
  category?: string | null;
  createdIn: string | null;
  tags: string[];
}

export interface MetricValue {
  value: number | null;
  timestamp: string;
}

export interface SingleMetricResponse {
  intervals: MetricValue[];
}

// Returned by /metrics/{interval} without a specific metric path segment.
// Keys are the same names listed in OpenAPI; we deliberately mirror them
// here in camelCase to match what the API actually emits.
export interface CombinedMetricsResponse {
  averageMinutesPerPlayer?: MetricValue[];
  peakCCU?: MetricValue[];
  favorites?: MetricValue[];
  minutesPlayed?: MetricValue[];
  recommendations?: MetricValue[];
  plays?: MetricValue[];
  uniquePlayers?: MetricValue[];
  retention?: { d1: number | null; d7: number | null; timestamp: string }[];
}

export type Interval = 'minute' | 'hour' | 'day';
export type SingleMetric =
  | 'peak-ccu'
  | 'favorites'
  | 'minutes-played'
  | 'average-minutes-per-player'
  | 'recommendations'
  | 'unique-players'
  | 'plays'
  | 'retention';
