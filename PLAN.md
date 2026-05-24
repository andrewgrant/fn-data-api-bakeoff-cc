# Fortnite Islands Ranking Site — Plan

## 1. Context

Build a website that shows rankings, stats, and history for Fortnite Islands, modelled on https://fortnite.gg/creative and matching/exceeding its feature set where the public data allows.

Two deliverables:
1. Local-run site + services (developer can `npm run dev` and use the site on `localhost:3100`).
2. Docker images / `docker-compose` stack that can be deployed.

Hard constraints (from the user):
- Ports **3100 = frontend**, **3101 = backend** (other agents on this machine use other ports).
- Tech stack is the author's choice.

---

## 2. Key research findings (informs every decision below)

### 2.1 Official Fortnite Data API (Epic Ecosystem v1)
- Base: `https://api.fortnite.com/ecosystem/v1` — **no auth required**.
- OpenAPI spec: `https://api.fortnite.com/ecosystem/v1/docs/openapi.yaml`.
- Endpoints (selected):
  - `GET /islands?size=…&after=…` — paginated list, **newest-first only**, opaque cursor.
  - `GET /islands/{code}` — title, tags, category, `createdIn`, `creatorCode`.
  - `GET /islands/{code}/metrics/{interval}/…` for `interval ∈ {minute, hour, day}` and metric ∈ `{peak-ccu, favorites, minutes-played, average-minutes-per-player, recommendations, unique-players, plays, retention}`. `from`/`to` ISO 8601.
- **Hard 7-day historical window.** Data older than 7 days is unrecoverable from the API.
- Bucket granularity: `minute` = 10-minute, `hour`, `day`. Avg-minutes/player only at day & hour; retention only at day.
- Values are `null` when a bucket has <5 unique players.
- Rate limit not published; Cloudflare-fronted. Plan for ~5 req/s with exponential backoff on 429.
- Pagination: cursor-based (`meta.page.nextCursor`).

### 2.2 What the official API does NOT provide
- **No thumbnail / image / video URLs.**
- **No description or tagline.**
- **No current/live CCU on the listing** (only per-island metric calls).
- **No popularity sort on listing** — only newest-first.
- **No creator display name** (only `creatorCode` slug).
- **No webhooks** — polling only.

The unofficial Epic Discovery/Links service can fill those gaps but requires Epic OAuth and is ToS-grey. **This plan does not depend on it for v1.** Thumbnails/descriptions will be left as graceful placeholders; we can revisit if needed.

### 2.3 fortnite.gg feature inventory (target to match)
- `/creative` directory: sortable by Players Now, All-Time Peak, Minutes Played, Favorites, 24h Plays, 24h Favorites, 24h Recommends, 24h Players, 24h Avg Playtime, 24h Retention.
- Filters: mode (Creative 1.0 / UEFN / Epic modes), tags (multi-select), release window.
- `/island/{code}`: hero image, code, creator link, description, tags, stat tiles (players now / 24h peak / all-time peak), interactive line chart with 1H/1D/1W toggles.
- `/creator/{name}`: all islands by creator, sortable.
- `/creators`: ranked creator leaderboard.
- `/player-count`: global concurrent + by-mode breakdown.
- Multi-language, dark theme, no login required, mobile-responsive.

---

## 3. Tech stack (chosen)

| Layer | Choice | Why |
|---|---|---|
| Repo layout | npm workspaces monorepo | Node 25 + npm 11 already on this machine; no extra tooling |
| Backend | **Node.js + TypeScript + Fastify** | Fast HTTP, schema-validated routes, mature; better-sqlite3 binds well |
| Scheduler | **node-cron** in the backend process | Simplest; one process, one DB connection, easy to dockerise |
| Database | **SQLite** via **better-sqlite3** | Embedded, zero setup, sufficient for tens of thousands of islands. Persisted in a Docker volume |
| Migrations | Hand-rolled SQL files + a tiny runner | Avoids adding a heavy ORM for a small schema |
| HTTP client | `undici` (built into Node) | Fast, native, has retry helpers |
| Frontend | **React + TypeScript + Vite** | Quick dev loop, tiny build, no Next.js complexity (we already split frontend/backend by port) |
| UI styling | **Tailwind CSS v4** | Fast iteration, dark-theme default |
| Charts | **uPlot** (with a thin React wrapper) | Tiny, very fast for time-series of thousands of points — what we need for CCU charts |
| Router | `react-router-dom` v7 | Standard SPA routing |
| Data fetching | **TanStack Query v5** | Caching, background refetch, fits server-driven directories |
| Tests | **vitest** for both packages | One runner, native ESM |
| Container | Multi-stage Dockerfiles + docker-compose | Per the brief |

Single-process backend is fine for v1; if scheduler load grows we can split it out later.

---

## 4. Repository layout

```
fn-data-api-bakeoff-cc/
├── PLAN.md                       # this file
├── README.md                     # how to run locally + via docker
├── package.json                  # npm workspaces root
├── tsconfig.base.json
├── docker-compose.yml
├── .env.example
├── packages/
│   ├── shared/                   # shared TS types (Island, Metric, etc.) — used by both
│   │   ├── src/index.ts
│   │   └── package.json
│   ├── backend/
│   │   ├── src/
│   │   │   ├── index.ts          # Fastify bootstrap
│   │   │   ├── config.ts
│   │   │   ├── db/
│   │   │   │   ├── client.ts     # better-sqlite3 singleton
│   │   │   │   ├── migrate.ts    # SQL runner
│   │   │   │   └── migrations/   # *.sql files
│   │   │   ├── epic/
│   │   │   │   ├── client.ts     # typed Epic API client
│   │   │   │   └── types.ts
│   │   │   ├── ingest/
│   │   │   │   ├── catalogCrawler.ts
│   │   │   │   ├── dailyMetrics.ts
│   │   │   │   ├── hourlyMetrics.ts
│   │   │   │   └── scheduler.ts
│   │   │   ├── routes/
│   │   │   │   ├── islands.ts
│   │   │   │   ├── creators.ts
│   │   │   │   ├── stats.ts
│   │   │   │   └── meta.ts       # tags, modes
│   │   │   └── lib/
│   │   ├── Dockerfile
│   │   └── package.json
│   └── frontend/
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── api/client.ts     # typed fetch wrappers
│       │   ├── routes/
│       │   │   ├── IslandsList.tsx
│       │   │   ├── IslandDetail.tsx
│       │   │   ├── CreatorDetail.tsx
│       │   │   ├── CreatorsList.tsx
│       │   │   └── GlobalStats.tsx
│       │   ├── components/
│       │   │   ├── IslandsTable.tsx
│       │   │   ├── CCUChart.tsx
│       │   │   ├── StatTile.tsx
│       │   │   ├── TagFilter.tsx
│       │   │   └── Layout.tsx
│       │   └── styles.css
│       ├── index.html
│       ├── vite.config.ts        # dev server on :3100, proxies /api → :3101
│       ├── Dockerfile            # multi-stage; final image is nginx
│       ├── nginx.conf
│       └── package.json
└── data/                         # SQLite file lives here (mounted as Docker volume)
    └── .gitkeep
```

---

## 5. Database schema (SQLite)

```sql
-- Catalog. Denormalized "current" columns make the homepage sort (Players Now)
-- a single indexed scan instead of a join over snapshots.
CREATE TABLE islands (
  code               TEXT PRIMARY KEY,                -- "3049-9687-1064"
  title              TEXT NOT NULL,
  display_name       TEXT,
  category           TEXT,                            -- "LEGO", "BR", etc.
  created_in         TEXT,                            -- "UEFN", "CREATIVE_1_0"
  creator_code       TEXT,                            -- "ferins"
  first_seen_at      INTEGER NOT NULL,                -- unix seconds, when WE first saw it
  last_refreshed_at  INTEGER NOT NULL,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,

  -- Denormalized "hot" columns updated transactionally by ingestion jobs
  current_ccu        INTEGER,                         -- latest 10-min peak-ccu bucket
  current_ccu_ts     INTEGER,                         -- when current_ccu was sampled
  peak_ccu_24h       INTEGER,                         -- from hourly rollup over last 24h
  peak_ccu_alltime   INTEGER,                         -- monotone max we've ever seen
  peak_ccu_alltime_at INTEGER,
  plays_24h          INTEGER,
  unique_players_24h INTEGER,
  minutes_24h        INTEGER,
  favorites_24h      INTEGER,
  recommends_24h     INTEGER,
  avg_playtime_24h   REAL,
  retention_24h      INTEGER,                         -- d1 from yesterday's day bucket
  favorites_total    INTEGER                          -- running sum we maintain
);
CREATE INDEX islands_creator        ON islands(creator_code);
CREATE INDEX islands_category       ON islands(category);
CREATE INDEX islands_current_ccu    ON islands(current_ccu DESC);
CREATE INDEX islands_peak_24h       ON islands(peak_ccu_24h DESC);
CREATE INDEX islands_peak_alltime   ON islands(peak_ccu_alltime DESC);
CREATE INDEX islands_minutes_24h    ON islands(minutes_24h DESC);
CREATE INDEX islands_favorites_24h  ON islands(favorites_24h DESC);
CREATE INDEX islands_first_seen     ON islands(first_seen_at DESC);
CREATE INDEX islands_title_nocase   ON islands(title COLLATE NOCASE);

CREATE TABLE island_tags (
  code TEXT NOT NULL,
  tag  TEXT NOT NULL,
  PRIMARY KEY (code, tag)
);
CREATE INDEX island_tags_tag ON island_tags(tag);

-- Creators (built up from islands.creator_code as we crawl)
CREATE TABLE creators (
  creator_code        TEXT PRIMARY KEY,
  first_seen_at       INTEGER NOT NULL,
  -- Denormalized aggregates updated by a per-creator rollup job
  island_count        INTEGER NOT NULL DEFAULT 0,
  total_minutes_24h   INTEGER,
  total_players_24h   INTEGER,
  total_ccu_now       INTEGER,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX creators_minutes_24h ON creators(total_minutes_24h DESC);
CREATE INDEX creators_players_24h ON creators(total_players_24h DESC);
CREATE INDEX creators_ccu_now     ON creators(total_ccu_now DESC);

-- Daily rollups (kept forever)
CREATE TABLE island_metrics_daily (
  code                    TEXT NOT NULL,
  day_epoch               INTEGER NOT NULL,           -- unix seconds, midnight UTC
  peak_ccu                INTEGER,
  unique_players          INTEGER,
  plays                   INTEGER,
  minutes_played          INTEGER,
  avg_minutes_per_player  REAL,
  favorites               INTEGER,
  recommendations         INTEGER,
  d1_retention            INTEGER,
  d7_retention            INTEGER,
  PRIMARY KEY (code, day_epoch)
);
CREATE INDEX imd_day  ON island_metrics_daily(day_epoch);
CREATE INDEX imd_peak ON island_metrics_daily(peak_ccu DESC);

-- Hourly buckets. Kept forever for Tier-1 (top 2k); older rows for tail pruned.
CREATE TABLE island_metrics_hourly (
  code            TEXT NOT NULL,
  hour            INTEGER NOT NULL,                  -- unix seconds, hour-aligned
  peak_ccu        INTEGER,
  unique_players  INTEGER,
  plays           INTEGER,
  minutes_played  INTEGER,
  favorites       INTEGER,
  recommendations INTEGER,
  PRIMARY KEY (code, hour)
);
CREATE INDEX imh_hour ON island_metrics_hourly(hour);

-- 10-minute snapshots for the live "current players" chart. Kept 30 days for
-- tracked islands; pruned for tail.
CREATE TABLE island_ccu_snapshots (
  code TEXT NOT NULL,
  ts   INTEGER NOT NULL,                             -- unix seconds, 10-min aligned
  ccu  INTEGER NOT NULL,
  PRIMARY KEY (code, ts)
);
CREATE INDEX iccu_ts ON island_ccu_snapshots(ts);

-- Per-job ingestion state (cursors, last-run timestamps, ok/error flag)
CREATE TABLE ingest_state (
  job        TEXT PRIMARY KEY,
  cursor     TEXT,
  updated_at INTEGER NOT NULL,
  last_ok_at INTEGER,
  ok         INTEGER NOT NULL DEFAULT 1,
  note       TEXT
);
```

Notes:
- Timestamps are unix seconds (`INTEGER`) throughout — consistent and range-scannable. Day-bucketed rows use a midnight-UTC epoch.
- The `islands` table carries denormalized "hot" columns so the homepage's `ORDER BY current_ccu DESC` is an indexed range scan, not a join over snapshots.
- `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;` set in the DB client; significant write throughput win for snapshot inserts.
- Updates to the denormalized columns happen in the *same transaction* as the underlying snapshot/metric insert.

---

## 6. Ingestion design

### 6.1 Jobs (all driven by `node-cron` inside the backend process)

| Job | Cadence | Action |
|---|---|---|
| `catalog-crawl-incremental` | every 1 h | Paginate `/islands?size=1000`. Continue until **3 consecutive pages** contain zero new codes (≈3000 islands deep). Persist `nextCursor` to `ingest_state` so a partial run resumes. Newest-first means most runs return after 1 page. |
| `catalog-crawl-full` | every Sunday 02:00 UTC | Walk the **entire** catalog cursor → exhaustion. Backfills any rows the incremental crawler skipped (renames, late inserts). Resumable. |
| `live-ccu` | every 10 min, :05 | For top **N=500** islands (selection rule below), call `/islands/{code}/metrics/minute/peak-ccu?from=now-20m&to=now`. Insert latest bucket into `island_ccu_snapshots`. Update `islands.current_ccu/current_ccu_ts` in the same tx. |
| `hourly-rollup` | every 1 h, :15 | For Tier-1 (top 2000 by peak_24h ∪ peak_alltime), fetch all metrics at `interval=hour` for the last 2 hours; upsert into `island_metrics_hourly`. Also recompute `islands.peak_ccu_24h` and the other 24h columns from this table. |
| `daily-rollup` | every day 00:30 UTC | Tiered (see §6.2). Always populates `island_metrics_daily` for that day. Also bumps `islands.peak_ccu_alltime` if exceeded. |
| `creator-rollup` | every 1 h, :30 | Recompute `creators.island_count`, `total_minutes_24h`, `total_players_24h`, `total_ccu_now` from `islands` aggregates. |
| `prune` | every day 03:00 UTC | Delete `island_ccu_snapshots` older than 30 days. Delete `island_metrics_hourly` older than 90 days for islands outside Tier-1. |

### 6.2 Daily-rollup tiers (rate-budget realistic)

Catalog is large (potentially 100k+ islands) and we're capped around ~5 req/s. Tiered:

- **Tier 1 — top 2,000** (by 7-day peak CCU ∪ current CCU): full daily metrics (all 9 series). ~2000 × 1 combined `metrics/day` call = 2000 req → ~7 min at 5 req/s.
- **Tier 2 — next 18,000**: only `peak-ccu`, `plays`, `favorites` daily. ~18,000 req → ~1 hour.
- **Tier 3 — long tail**: weekly sample. On Sunday, fetch `peak-ccu` for tail using `interval=day&from=now-7d&to=now` so each call returns 7 buckets at once. Splits across the week if needed.

Each tier is a separate cron job with its own budget; the scheduler refuses to start a tier whose previous run is still in flight.

### 6.3 Bootstrapping (cold start)

The selection rule for "top N" is undefined until ingestion has been running for >24h. Explicit cold-start path:

1. `npm run seed` (idempotent, resumable, ~5–10 min):
   - Runs `catalog-crawl-incremental` once.
   - Picks the first **200** islands returned (newest 200 — proxy for "active" since dead islands rarely get new) **and** any island whose `/islands/{code}/metrics/day/peak-ccu?from=now-7d` returns a non-null max.
   - Pulls 7 days of `interval=day` and 48 hours of `interval=hour` metrics for them.
   - Populates the denormalized columns on `islands`.
2. After seed, `live-ccu`'s "top N" is well-defined as: `islands` ordered by `COALESCE(current_ccu, peak_ccu_24h, peak_ccu_alltime, 0) DESC LIMIT 500`.

### 6.4 Epic client

A small wrapper around `undici.request` with:
- Concurrency cap (default 5 in-flight; configurable per job).
- Exponential backoff on 429/5xx (max 6 retries, jitter, max delay 60 s). Honors `Retry-After` if present.
- Optional bearer token (env `EPIC_OAUTH_TOKEN`) — passed through if set, not required today.
- Response types generated from the OpenAPI doc via `openapi-typescript` (one-line `npm run gen:api` build step; prevents drift).

### 6.5 What we display when fields are missing
- Thumbnail: deterministic gradient placeholder (colour seeded by hashing the island code) with the island code text overlaid. No external image fetch in v1.
- Description: tag chips and "No description available from API" caption.
- Creator display name: show `creatorCode` slug.

---

## 7. Backend HTTP API

All under `/api`. JSON in/out. No auth. CORS open (`*`). Fastify-native JSON schema validation on every route. Pino request logging. Rate-limit via `@fastify/rate-limit` at 100 req/min/IP. Security headers via `@fastify/helmet`.

| Method | Path | Query | Returns |
|---|---|---|---|
| GET | `/api/islands` | `sort` (`players_now`, `peak_24h`, `peak_alltime`, `minutes_24h`, `favorites_total`, `favorites_24h`, `plays_24h`, `recommends_24h`, `players_24h`, `avg_playtime_24h`, `retention_24h`, `gain_24h_pct`), `dir` (`asc`/`desc`), `mode` (category), `created_in`, `tags` (csv), `q` (title contains, NOCASE), `since` (`day`/`week`/`month`/`all`), `limit` (default 50, max 200), `offset` | `{ rows: Island[], total: number }` |
| GET | `/api/islands/:code` | — | full island record + latest metrics + 24h peak + alltime peak |
| GET | `/api/islands/:code/history` | `window` (`1h`/`1d`/`1w`/`30d`/`all`), `metric` (default `ccu`, also `plays`/`minutes`/`favorites`) | `{ points: { ts, value }[] }` |
| GET | `/api/islands/:code/related` | `limit` (default 6) | Same-category islands by current_ccu desc |
| GET | `/api/islands/trending` | `window` (default `24h`), `limit` | Top gainers by % CCU change |
| GET | `/api/creators` | `sort` (`total_minutes_24h`, `total_players_24h`, `total_ccu_now`, `island_count`), `limit`, `offset` | `{ rows: Creator[], total }` |
| GET | `/api/creators/:code` | — | creator record + list of islands |
| GET | `/api/stats/global` | — | total islands, total creators, total CCU now, total minutes 24h, last refresh times per job |
| GET | `/api/meta/tags` | — | all known tags with counts |
| GET | `/api/meta/modes` | — | all known categories with counts |
| GET | `/api/health` | — | `{ ok, db, ingest: { jobName: { lastRunAt, ok, lagSeconds } } }`. Returns **503** when any job's lag exceeds 2× its cadence. |

Cache: each list response gets a 30-second in-memory LRU keyed by full URL. The `/api/health` endpoint is uncached.

---

## 8. Frontend pages

| Route | Page | Notes |
|---|---|---|
| `/` | Islands directory | Sortable table; click column header to sort. Filter sidebar (tags, mode, search). Pagination. Default sort: `players_now desc`. Above the table: "Trending now" strip — top 5 by 24h CCU gain (cheap given denormalized columns). |
| `/island/:code` | Island detail | Header (placeholder thumb, title, code w/ copy button, creator link, tag chips). Three stat tiles: Players Now / 24h Peak / All-Time Peak. CCU line chart with 1H/1D/1W/30D toggles. Secondary chart for Plays (daily). "Related islands" rail (same category). |
| `/creator/:code` | Creator page | List of islands by creator using same table component as `/`. |
| `/creators` | Creators leaderboard | Sortable creator table. |
| `/tags` | Tags browse | Grid of all tags with counts, click → filtered directory. |
| `/stats` | Global stats | Last ingest timestamps, totals, top-mode counts. |
| `*` | NotFound | Friendly 404. |
| (global) | ErrorBoundary | Catches render errors, shows "something went wrong" + reload. |
| (global) | Empty state | "Fresh database, still ingesting…" panel on directory when row count is below threshold. |

Cross-cutting:
- Dark theme only in v1 (light toggle deferred — see §13).
- Responsive (table collapses to cards on mobile).
- All numeric values formatted with locale separators.
- "Last updated" footer pulled from `/api/stats/global`.

### Differentiators over fortnite.gg (in scope for v1)
- **Trending strip** on the homepage — top 24h gainers, surfaced front-and-centre.
- **JSON read API**: `/api/…` is CORS-open, schema-validated, documented in the README.

### Deferred differentiators (v2)
- **Compare islands** view (overlay multiple CCU charts).
- **CSV export** (`?format=csv` on the API).
- **OG-image thumbnails** scraped from public island share pages.

---

## 9. Local run (developer experience)

```bash
cp .env.example .env                   # optional; works with no env at all
npm install                            # workspaces install
npm run db:migrate                     # creates ./data/app.sqlite
npm run dev                            # concurrently: backend on :3101, frontend on :3100
# open http://localhost:3100
```

`npm run dev` uses `npm-run-all -p dev:*`:
- `dev:backend` → `tsx watch packages/backend/src/index.ts`
- `dev:frontend` → `vite --port 3100`

Frontend Vite config proxies `/api/*` to `http://localhost:3101` so the same code works in dev and behind a reverse proxy.

A one-shot **seed** task (`npm run seed`) primes the DB with the last 24 h for the top 100 islands so the app isn't empty on first launch.

---

## 10. Docker

Two images, one compose stack.

### `packages/backend/Dockerfile`
- Stage 1: `node:25-alpine` — install + `tsc` build.
- Stage 2: `node:25-alpine` — copy `dist/`, `node_modules/`, run as non-root user (`node`).
- Volume: `/app/data` (SQLite file).
- `CMD ["node", "dist/scripts/boot.js"]` — `boot.js` runs migrations idempotently, then starts Fastify. This guarantees a fresh volume comes up healthy.
- Healthcheck: `wget -qO- http://localhost:3101/api/health || exit 1` every 30 s.
- Exposes 3101.

### `packages/frontend/Dockerfile`
- Stage 1: `node:25-alpine` — `vite build` → `dist/`.
- Stage 2: `nginx:alpine` — copy `dist/` into `/usr/share/nginx/html`, custom `nginx.conf` that:
  - Listens on `3100`.
  - Serves the SPA (`try_files $uri /index.html`).
  - Proxies `/api/*` to `http://backend:3101`.
- Healthcheck: `wget -qO- http://localhost:3100/ || exit 1`.
- Exposes 3100.

### `docker-compose.yml`
```yaml
services:
  backend:
    build: ./packages/backend
    environment:
      - DATABASE_PATH=/app/data/app.sqlite
      - PORT=3101
      - NODE_ENV=production
    volumes:
      - app-data:/app/data
    ports:
      - "3101:3101"
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3101/api/health"]
      interval: 30s
      timeout: 5s
      retries: 5
      start_period: 30s

  frontend:
    build: ./packages/frontend
    ports:
      - "3100:3100"
    depends_on:
      backend:
        condition: service_healthy
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:3100/"]
      interval: 30s
      timeout: 5s
      retries: 5

volumes:
  app-data:
```

`docker compose up --build` → site on `localhost:3100`, API on `localhost:3101`. Migrations run automatically; first request may serve "still ingesting" until `seed` completes (the backend kicks off a synchronous mini-seed on first boot if the catalog is empty).

---

## 11. Execution phases

Each phase ends with a commit. Phases run in order; the seed step (P3.5) is the key gate that lets frontend work proceed against real data.

| Phase | Goal | Done when |
|---|---|---|
| **P0 — Scaffold** | npm workspaces, tsconfig, lint, Vite + Fastify hello world, shared package | `npm run dev` boots both servers; frontend shows a string pulled from the backend |
| **P1 — DB + migrations** | Schema (§5) + migration runner + better-sqlite3 client with WAL pragmas | `npm run db:migrate` produces a populated schema |
| **P2 — Epic client** | Typed wrapper with retry/backoff, `openapi-typescript` codegen of response types | A script can fetch one island + its hourly metrics |
| **P3 — Ingestion jobs** | Catalog crawl (incremental + full), tiered daily rollup, hourly rollup, live-ccu, creator rollup, prune — all schedulable via node-cron and individually runnable as one-shots | `npm run ingest:once -- <job>` runs each job to completion |
| **P3.5 — Seed fixture** | `npm run seed`: idempotent, resumable, populates top ~200 islands with 7d daily + 48h hourly history so the rest of the build has real data to work against | Seed completes in <10 min on a fresh DB and re-runs without re-fetching unchanged data |
| **P4 — Backend API** | All routes in §7 with JSON-schema validation, CORS, helmet, rate-limit, pino, 30s LRU, deep `/api/health` | All routes return correct shapes for seeded data |
| **P5 — Frontend shell** | Layout, router, dark theme, nav, typed API client, NotFound, ErrorBoundary, empty state | All routes render scaffolding |
| **P6 — Islands directory** | Sortable table + tag/mode filters + search + pagination + trending strip | Matches fortnite.gg /creative for the columns we have |
| **P7 — Island detail + chart** | uPlot chart with 1H/1D/1W/30D toggles + stat tiles + related rail + secondary daily-plays chart | Mirrors fortnite.gg/island/{code} for available fields |
| **P8 — Creators + tags + global stats** | `/creators`, `/creator/:code`, `/tags`, `/stats` | All routes work end-to-end |
| **P9 — Docker + smoke test** | Both Dockerfiles + compose with healthchecks, migrations on boot, smoke test fresh-volume cold start | `docker compose up --build` from a clean volume serves the site within 60 s |
| **P10 — README + polish** | Run instructions, screenshots, data-source notes, troubleshooting, license | README contains a working 5-step quickstart |

**Cut from v1 (deferred to a v2 phase):** Compare view, CSV export, light theme toggle, OG-image thumbnail scraping, `/about` page. These are listed in §8 "Deferred differentiators".

If during execution a phase reveals new work (e.g., a missing API field we must compensate for), open a new phase rather than expanding an existing one.

---

## 12. Verification (end-to-end)

After P9:
1. `npm install && npm run db:migrate && npm run seed && npm run dev` — open `http://localhost:3100`, confirm:
   - Directory shows islands sorted by current players, default desc.
   - Sort by 24h Peak — order changes.
   - Filter by tag — list filters.
   - Click an island — detail page loads, chart renders, time-window toggle works.
   - Click creator link — creator page shows their islands.
   - `/creators` leaderboard sorts.
   - `/stats` shows ingest timestamps within the last hour.
   - "Trending" strip on `/` populated.
2. `npm run ingest:once -- live-ccu` — force a tick; refresh detail page; chart extends.
3. **Cold-start Docker test**: `docker compose down -v && docker compose up --build -d` — wait for healthchecks to go green; `curl -s localhost:3101/api/health` returns `{ok: true, ...}`; open `localhost:3100`.
4. `curl -s 'localhost:3101/api/islands?sort=players_now&limit=5'` returns 5 rows.
5. `curl -s 'localhost:3101/api/islands/trending?window=24h&limit=5'` returns 5 gainers.
6. CORS smoke: `curl -i -H 'Origin: http://example.com' localhost:3101/api/health` — header `Access-Control-Allow-Origin: *` present.

---

## 13. Out of scope (v1)

- User accounts, favourites, notifications (would need a session store; can add cheaply later via cookies).
- Item shop, cosmetics, in-game map (fortnite.gg has these — different data sources, not needed to compete on Islands).
- Multi-language UI (English only).
- Real thumbnails / descriptions (requires unofficial Epic endpoints; placeholders only in v1).
- Compare-islands view, CSV export, light theme toggle (deferred to v2 — see §8).
- Production hardening (auth on admin endpoints, HTTPS termination, secrets management) — Docker stack is the boundary; the user can put any reverse proxy in front.
