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
-- Catalog
CREATE TABLE islands (
  code              TEXT PRIMARY KEY,                -- "3049-9687-1064"
  title             TEXT NOT NULL,
  display_name      TEXT,
  category          TEXT,                            -- "LEGO", "BR", etc.
  created_in        TEXT,                            -- "UEFN", "CREATIVE_1_0"
  creator_code      TEXT,                            -- "ferins"
  first_seen_at     INTEGER NOT NULL,                -- unix seconds, when WE first saw it
  last_refreshed_at INTEGER NOT NULL
);
CREATE INDEX islands_creator   ON islands(creator_code);
CREATE INDEX islands_category  ON islands(category);

CREATE TABLE island_tags (
  code TEXT NOT NULL,
  tag  TEXT NOT NULL,
  PRIMARY KEY (code, tag)
);
CREATE INDEX island_tags_tag ON island_tags(tag);

-- Creators (built up from islands.creator_code as we crawl)
CREATE TABLE creators (
  creator_code  TEXT PRIMARY KEY,
  first_seen_at INTEGER NOT NULL
);

-- Daily rollups (kept forever)
CREATE TABLE island_metrics_daily (
  code                    TEXT NOT NULL,
  day                     TEXT NOT NULL,             -- ISO date "YYYY-MM-DD" UTC
  peak_ccu                INTEGER,
  unique_players          INTEGER,
  plays                   INTEGER,
  minutes_played          INTEGER,
  avg_minutes_per_player  REAL,
  favorites               INTEGER,
  recommendations         INTEGER,
  d1_retention            INTEGER,
  d7_retention            INTEGER,
  PRIMARY KEY (code, day)
);
CREATE INDEX imd_day ON island_metrics_daily(day);

-- Hourly buckets (kept forever for ranked islands; pruned for tail to save space)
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

-- 10-minute snapshots for the live "current players" chart (top N only, pruned > 30d)
CREATE TABLE island_ccu_snapshots (
  code TEXT NOT NULL,
  ts   INTEGER NOT NULL,                             -- unix seconds, 10-min aligned
  ccu  INTEGER NOT NULL,
  PRIMARY KEY (code, ts)
);

-- Per-job ingestion state
CREATE TABLE ingest_state (
  job        TEXT PRIMARY KEY,
  cursor     TEXT,
  updated_at INTEGER NOT NULL,
  ok         INTEGER NOT NULL DEFAULT 1,
  note       TEXT
);
```

Notes:
- All timestamps stored as unix seconds (`INTEGER`) or ISO date strings (`TEXT`), to dodge SQLite's lack of a real datetime type.
- We compute "current players" as the most recent `island_ccu_snapshots.ccu` for that island (peak in the latest 10-min bucket). Acceptable approximation: it's exactly what the Ecosystem API gives us.

---

## 6. Ingestion design

### 6.1 Jobs (all driven by `node-cron` inside the backend process)

| Job | Cadence | Action |
|---|---|---|
| `catalog-crawl` | every 1 h | Paginate `/islands?size=1000` until we hit a code we already have. Upsert new rows. |
| `live-ccu` | every 10 min | For top **500** islands by latest CCU, GET `/islands/{code}/metrics/minute/peak-ccu?from=now-20m&to=now`. Insert latest bucket into `island_ccu_snapshots`. |
| `hourly-metrics` | every 1 h, :15 | For top **2000** islands, fetch all metrics at `interval=hour` for the last 2 hours; upsert into `island_metrics_hourly`. |
| `daily-rollup` | every day 00:30 UTC | For *all* known islands, fetch all metrics at `interval=day` for yesterday → today. Upsert into `island_metrics_daily`. Batched at ~3 req/s. |
| `prune-snapshots` | every day 03:00 UTC | Delete `island_ccu_snapshots` rows older than 30 days; delete `island_metrics_hourly` rows older than 90 days for islands outside top 2000. |

Bootstrapping a new database: on first run, populate **up to 7 days of hourly/daily history for top islands** by ranging back through the official metrics endpoints (this is the most history the API will give us). After that, our own snapshots take over.

### 6.2 Epic client

A small wrapper around `undici.request` with:
- Concurrency cap (default 5 in-flight).
- Exponential backoff on 429/5xx (max 6 retries, jitter).
- Optional bearer token (env `EPIC_OAUTH_TOKEN`) — passed through if set, not required.
- Strongly-typed responses generated by hand from the OpenAPI doc (small set, not worth full codegen).

### 6.3 What we display when fields are missing
- Thumbnail: deterministic placeholder image generated from a colour seeded by the island code, with the code text overlaid. No external image fetch in v1.
- Description: tag chips and "No description available from API" caption.
- Creator display name: show `creatorCode` slug.

---

## 7. Backend HTTP API

All under `/api`. JSON in/out. No auth.

| Method | Path | Query | Returns |
|---|---|---|---|
| GET | `/api/islands` | `sort` (`players_now`, `peak_24h`, `peak_alltime`, `minutes_24h`, `favorites_alltime`, `favorites_24h`, `plays_24h`, `recommends_24h`, `players_24h`, `avg_playtime_24h`, `retention_24h`), `dir` (`asc`/`desc`), `mode` (category), `created_in`, `tags` (csv), `q` (title contains), `since` (`day`/`week`/`month`/`all`), `limit` (default 50, max 200), `offset` | `{ rows: Island[], total: number }` |
| GET | `/api/islands/:code` | — | full island record + latest metrics + 24h peak + alltime peak |
| GET | `/api/islands/:code/history` | `window` (`1h`/`1d`/`1w`/`30d`/`all`), `metric` (default `ccu`) | `{ points: { ts, value }[] }` |
| GET | `/api/creators` | `sort` (`total_minutes_24h`, `total_players_24h`, `island_count`), `limit`, `offset` | `{ rows: Creator[], total }` |
| GET | `/api/creators/:code` | — | creator record + list of islands |
| GET | `/api/stats/global` | — | total islands, total creators, total minutes 24h, last refresh times |
| GET | `/api/meta/tags` | — | all known tags with counts |
| GET | `/api/meta/modes` | — | all known categories with counts |
| GET | `/api/health` | — | `{ ok: true, db: 'ok', lastJobs: {...} }` |

Cache: each list response gets a 30-second in-memory LRU keyed by full URL.

---

## 8. Frontend pages

| Route | Page | Notes |
|---|---|---|
| `/` | Islands directory | Sortable table; click column header to sort. Filters in left sidebar (tags, mode, search). Pagination (Prev/Next + jump). Default sort: `players_now desc`. |
| `/island/:code` | Island detail | Header (placeholder thumb, title, code w/ copy button, creator link, tag chips). Three stat tiles: Players Now / 24h Peak / All-Time Peak. CCU line chart with 1H/1D/1W/30D toggles. Below the chart: secondary chart for Minutes Played (daily). |
| `/creator/:code` | Creator page | List of islands by creator using same table component as `/`. |
| `/creators` | Creators leaderboard | Sortable creator table. |
| `/stats` | Global stats | Last ingest timestamps, totals, top-mode pie. |
| `/about` | About | Describes data sources + freshness. |

Cross-cutting:
- Dark-theme by default; light-theme toggle in header.
- Responsive (table collapses to cards on mobile).
- All numeric values formatted with locale separators.
- "Last updated" footer pulled from `/api/stats/global`.

### Differentiators over fortnite.gg (cheap to ship)
- **CSV export** button on every table view (`?format=csv` on the API).
- **Compare islands** view: pick up to 4 codes, overlay their CCU charts.
- **JSON read API**: our own `/api/…` is already CORS-open, with a documented `/about` section — gives third parties what fortnite.gg doesn't.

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
- Stage 2: `node:25-alpine` — copy `dist/`, `node_modules/`, run as non-root.
- Volume: `/app/data` (SQLite file).
- Exposes 3101.

### `packages/frontend/Dockerfile`
- Stage 1: `node:25-alpine` — `vite build` → `dist/`.
- Stage 2: `nginx:alpine` — copy `dist/` into `/usr/share/nginx/html`, custom `nginx.conf` that proxies `/api/*` to `backend:3101`.
- Exposes 3100.

### `docker-compose.yml`
```yaml
services:
  backend:
    build: ./packages/backend
    environment:
      - DATABASE_PATH=/app/data/app.sqlite
      - PORT=3101
    volumes:
      - app-data:/app/data
    ports:
      - "3101:3101"
    restart: unless-stopped

  frontend:
    build: ./packages/frontend
    ports:
      - "3100:3100"
    depends_on:
      - backend
    restart: unless-stopped

volumes:
  app-data:
```

`docker compose up --build` → site on `localhost:3100`, API on `localhost:3101`.

---

## 11. Execution phases

Each phase ends with a commit. Phases run roughly in order; some are parallelisable via subagents.

| Phase | Goal | Done when |
|---|---|---|
| **P0 — Scaffold** | npm workspaces, tsconfig, lint, Vite, Fastify hello world | `npm run dev` boots both servers, frontend shows "hello" pulled from backend |
| **P1 — DB + migrations** | Schema + migration runner + better-sqlite3 wiring | `npm run db:migrate` produces a populated schema |
| **P2 — Epic client** | Typed wrapper with retry/backoff + integration test against real API | Can fetch a real island and its hourly metrics from a script |
| **P3 — Ingestion jobs** | Catalog crawl + daily rollup + hourly + live-ccu, all schedulable | A `node packages/backend/dist/scripts/oneshot.js` populates DB; cron starts inside backend process |
| **P4 — Backend API** | All routes in §7 with validation + CSV export | `curl localhost:3101/api/islands?sort=players_now` returns ranked list |
| **P5 — Frontend shell** | Layout, router, theme, nav, API client | All pages render with placeholder content |
| **P6 — Islands directory** | Sortable table + filters + pagination | Matches feature set of fortnite.gg /creative |
| **P7 — Island detail + chart** | uPlot chart with window toggles + stat tiles | Mirrors fortnite.gg/island/{code} |
| **P8 — Creators + global stats** | `/creators`, `/creator/:code`, `/stats` | All routes work |
| **P9 — Compare view + CSV** | Differentiator features | Compare overlays multiple islands |
| **P10 — Docker** | Both Dockerfiles + compose, smoke-test end-to-end | `docker compose up --build` serves the site |
| **P11 — README + about page + final polish** | Docs, screenshots, run instructions, data-source notes | README has working quickstart, screenshots, troubleshooting |

If during execution a phase reveals new work (e.g., a missing API field we have to compensate for), open a new phase rather than expanding an existing one.

---

## 12. Verification (end-to-end)

After P10:
1. `npm install && npm run db:migrate && npm run seed && npm run dev` — open `http://localhost:3100`, confirm:
   - Directory shows islands sorted by current players, default desc.
   - Sort by 24h Peak — order changes.
   - Filter by tag — list filters.
   - Click an island — detail page loads, chart renders, time-window toggle works.
   - Click creator link — creator page shows their islands.
   - `/creators` leaderboard sorts.
   - `/stats` shows ingest timestamps within the last hour.
2. `docker compose up --build -d` — same checks against the dockerised stack.
3. `curl -s localhost:3101/api/health` returns `{ok: true, ...}`.
4. `curl -s 'localhost:3101/api/islands?sort=players_now&limit=5'` returns 5 rows.
5. Wait 10 min; refresh — newest CCU snapshots have appeared.

---

## 13. Out of scope (v1)

- User accounts, favourites, notifications (would need a session store; can add cheaply later via cookies).
- Item shop, cosmetics, in-game map (fortnite.gg has these — different data sources, not needed to compete on Islands).
- Multi-language UI (English only).
- Real thumbnails / descriptions (requires unofficial Epic endpoints — leave out for now, render placeholders).
- Production deployment (auth on admin endpoints, HTTPS termination) — Docker stack is the boundary; the user can put any reverse proxy in front.
