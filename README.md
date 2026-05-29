# FN Islands — Rankings & Stats

Live rankings, history, and creator stats for Fortnite Islands, powered by the
[official Fortnite Data API](https://dev.epicgames.com/documentation/en-us/fortnite/using-fortnite-data-api-in-fortnite).
Inspired by [fortnite.gg/creative](https://fortnite.gg/creative).

The official API only exposes 7 days of history per query, so this app runs its
own ingestion service that polls the API on a schedule and keeps a continuously
extending history in a local SQLite database.

---

## What you get

- **Directory** of all known islands, sortable by current players, 24h peak,
  all-time peak, 24h plays / players / minutes / favorites; filter by tag,
  search by title.
- **Island detail** with copyable code, creator link, tag chips, three stat
  tiles (Players Now / 24h Peak / All-Time Peak), a concurrent-players line
  chart with 1H / 1D / 1W / 30D toggles, a daily-plays secondary chart, and
  a related-islands rail.
- **Creator leaderboard** + per-creator page with their islands ranked.
- **Tags browse** page that links back into the filtered directory.
- **Trending strip** on the homepage — top islands at their relative 24h peak.
- **Global stats** page with totals and per-job ingest lag.
- **JSON read API** at `/api/*` — CORS-open, schema-validated, suitable for
  third-party consumers.

---

## Quickstart (local dev)

Requires Node ≥ 22 and the build tools your platform needs for `better-sqlite3`
(macOS: nothing extra; Linux: `python3 make g++`; Windows: `windows-build-tools`).

```bash
git clone <this-repo> && cd fn-data-api-bakeoff-cc
npm install
npm run db:migrate     # creates ./data/app.sqlite with the schema
npm run seed           # fills the DB with the catalog + top-island metrics
npm run dev            # frontend on :3100, backend on :3101
open http://localhost:3100
```

The very first `seed` takes ~5–10 minutes because it crawls the full Epic
island catalog (~200k entries) and fetches 7 days of metrics for the top
islands. Subsequent runs are incremental and finish in seconds.

Once `npm run dev` is running, the backend's cron scheduler keeps data fresh
in the background (catalog every hour, live CCU every 10 min, hourly metrics
hourly, daily metrics nightly).

### Useful scripts

```bash
npm run dev                      # both servers in parallel
npm run dev:backend              # backend only (tsx watch)
npm run dev:frontend             # frontend only (vite)
npm run db:migrate               # apply DB migrations
npm run seed                     # idempotent seed/refresh
npm run ingest:once -- <job>     # run a single ingest job now
npm run build                    # compile both packages
```

### Available ingest jobs

```bash
npm run ingest:once -- catalog-crawl-incremental
npm run ingest:once -- catalog-crawl-full
npm run ingest:once -- discovery
npm run ingest:once -- live-ccu
npm run ingest:once -- hourly-rollup
npm run ingest:once -- daily-rollup-tier1
npm run ingest:once -- daily-rollup-tier2
npm run ingest:once -- daily-rollup-tier3
npm run ingest:once -- creator-rollup
npm run ingest:once -- prune
```

---

## Quickstart (Docker)

Requires Docker ≥ 25 with Compose v2.

```bash
docker compose up --build -d
# wait ~3 minutes for the cold-start crawl + first metrics rollup
open http://localhost:3100
```

The backend runs migrations on boot, then bootstraps an empty database by
running `catalog-crawl-incremental → discovery → live-ccu → hourly-rollup →
creator-rollup` in sequence before the cron scheduler takes over.

To start completely fresh: `docker compose down -v && docker compose up --build`.

The SQLite database is stored in the named `app-data` Docker volume; it
survives `docker compose down` (without `-v`).

---

## Deploy to Railway (two services)

The repo ships per-service Railway configs that point at the existing
Dockerfiles. Both services build from the **repo root** (the Dockerfiles
`COPY` the workspace manifests), so leave each service's *Root Directory*
at `/`.

**1. Backend service**
- New service → deploy from this GitHub repo.
- Settings → *Config file path*: `railway.backend.json`.
- Variables: `PORT=3101` (pin it so the frontend can find it), optionally
  `EPIC_CONCURRENCY=5`.
- Add a **Volume** mounted at `/app/data` (persists the SQLite DB).
- Deploy. Note the generated public domain, e.g. `https://fn-backend-production.up.railway.app`.
- Healthcheck is `/api/health/live` (liveness — won't restart-loop on ingest lag).

**2. Frontend service**
- New service in the same project → same repo.
- Settings → *Config file path*: `railway.frontend.json`.
- Variables → **build-time**: `VITE_API_BASE=https://fn-backend-production.up.railway.app/api`
  (the backend's public domain + `/api`). This is inlined into the bundle at
  build time; the SPA then calls the backend directly (CORS is open), so no
  proxy wiring is needed between services.
- Leave `BACKEND_UPSTREAM` unset — the nginx `/api` proxy is only for
  docker-compose; on Railway the SPA uses the absolute `VITE_API_BASE`.
- Railway injects `PORT`; the frontend's entrypoint renders nginx to listen
  on it automatically.
- Deploy. Open the frontend's public domain.

If you change `VITE_API_BASE`, redeploy the frontend (Vite bakes env at build
time, not runtime).

> Why no railpack/start script? This is a Docker-first monorepo with two
> images. The `railway.*.json` files select the `DOCKERFILE` builder so
> Railway uses `packages/{backend,frontend}/Dockerfile` instead of trying to
> autodetect a Node start command at the repo root.

---

## HTTP API

All endpoints under `/api`. JSON in / JSON out. CORS open. Rate limited to
100 req/min/IP (health excepted). Schemas validated by Fastify.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/islands` | Sortable, filterable list. See query params below. |
| `GET` | `/api/islands/trending` | Top 24h gainers relative to all-time peak. |
| `GET` | `/api/islands/:code` | Single island. |
| `GET` | `/api/islands/:code/history` | Time-series for one metric (`ccu`, `plays`, `minutes`, `favorites`) over `1h` / `1d` / `1w` / `30d` / `all`. |
| `GET` | `/api/islands/:code/related` | Same-mode islands by current CCU. |
| `GET` | `/api/creators` | Sortable creator leaderboard. |
| `GET` | `/api/creators/:code` | Creator + their islands. |
| `GET` | `/api/stats/global` | Aggregates + per-job ingest state. |
| `GET` | `/api/meta/tags` | All tags with counts. |
| `GET` | `/api/meta/modes` | All `createdIn` values with counts. |
| `GET` | `/api/health` | `{ ok, db, ingest }`. Returns 503 if any job's lag exceeds 2× its cadence. Use for the deep readiness view. |
| `GET` | `/api/health/live` | Liveness — 200 while the process + DB are up, ignoring ingest lag. Use for platform healthchecks. |

`/api/islands` query params: `sort` (one of `players_now`, `peak_24h`,
`peak_alltime`, `minutes_24h`, `favorites_total`, `favorites_24h`, `plays_24h`,
`recommends_24h`, `players_24h`, `avg_playtime_24h`, `retention_24h`,
`first_seen`), `dir` (`asc` / `desc`), `created_in`, `tags` (comma-separated;
AND-semantics), `q` (title contains, case-insensitive), `since` (`day` /
`week` / `month` / `all`), `limit` (≤200), `offset`.

Example:

```bash
curl -s 'http://localhost:3101/api/islands?sort=players_now&limit=5' | jq '.rows[]|{code,title,currentCcu}'
```

---

## Architecture

```
                  ┌────────────────────────────┐
                  │   Epic Fortnite Data API   │
                  │ api.fortnite.com/.../v1    │
                  └─────────┬──────────────────┘
                            │ (cron jobs poll on a schedule)
                            ▼
       ┌─────────────────────────────────────────────┐
       │  Backend (Fastify + TypeScript, port 3101)  │
       │                                             │
       │  ingest/    catalogCrawler, discovery,      │
       │             liveCcu, hourly/dailyRollup,    │
       │             creatorRollup, prune,           │
       │             scheduler (node-cron)           │
       │  epic/      typed undici client w/ retry    │
       │  routes/    /islands, /creators, /stats,    │
       │             /meta, /health                  │
       │  db/        better-sqlite3 + WAL, SQL       │
       │             migrations                      │
       │                                             │
       │       ┌──────────────────────────────┐      │
       │       │  SQLite (data/app.sqlite)    │      │
       │       │  islands (denorm hot cols),  │      │
       │       │  ccu_snapshots, metrics_     │      │
       │       │  hourly, metrics_daily,      │      │
       │       │  creators, tags, state       │      │
       │       └──────────────────────────────┘      │
       └─────────────────────┬───────────────────────┘
                             │ JSON over HTTP
                             ▼
              ┌─────────────────────────────┐
              │  Frontend (React + Vite,    │
              │  port 3100)                 │
              │                             │
              │  routes/   IslandsList,     │
              │            IslandDetail,    │
              │            CreatorsList, …  │
              │  components/ IslandsTable,  │
              │            CCUChart (uPlot) │
              │  api/      TanStack Query   │
              └─────────────────────────────┘
```

### Data freshness

| Source | Cadence |
|---|---|
| Catalog (which islands exist) | hourly incremental + weekly full |
| Live CCU (top 500) | every 10 min |
| Hourly metrics (top 2000) | hourly |
| Daily metrics (tiered) | nightly UTC + weekly tier-3 |
| Creator aggregates | hourly |
| Discovery (find new popular islands) | every 30 min |

### Why SQLite

The whole app is a single read-heavy process. SQLite (WAL mode) handles the
write rate from the ingest jobs comfortably, gives us joins, and ships in one
file we can mount on a docker volume. If write pressure outgrows it later,
switching to Postgres is a contained change behind `db/client.ts` and the
migration files.

---

## Project layout

```
.
├── README.md
├── PLAN.md                # rationale, phased roadmap, schema notes
├── docker-compose.yml
├── package.json           # npm workspaces root
├── tsconfig.base.json
├── packages/
│   ├── shared/            # TS types used by both ends
│   ├── backend/
│   │   ├── src/
│   │   │   ├── config.ts
│   │   │   ├── server.ts            # Fastify bootstrap
│   │   │   ├── db/
│   │   │   │   ├── client.ts
│   │   │   │   ├── migrate.ts
│   │   │   │   └── migrations/*.sql
│   │   │   ├── epic/
│   │   │   │   ├── client.ts        # undici + retry/backoff
│   │   │   │   └── types.ts
│   │   │   ├── ingest/              # one file per job
│   │   │   ├── routes/              # one file per resource
│   │   │   ├── lib/                 # cache, serializers, logger
│   │   │   └── scripts/             # CLI entrypoints
│   │   └── Dockerfile
│   └── frontend/
│       ├── src/
│       │   ├── App.tsx              # router + ErrorBoundary
│       │   ├── api/client.ts        # typed fetch + TanStack Query
│       │   ├── components/
│       │   ├── routes/
│       │   └── styles.css
│       ├── vite.config.ts
│       ├── nginx.conf               # used inside the docker image
│       └── Dockerfile
└── data/                  # SQLite file (gitignored)
```

---

## Limits & honest caveats

- **No thumbnails or descriptions** — the official Data API doesn't expose
  them. We render gradient placeholders seeded by the island code. The
  unofficial Epic Discovery / Links service could fill this in but requires
  Epic OAuth and operates in a ToS-grey area; left out of v1.
- **No alltime history** — Epic's API only goes 7 days back. Anything older
  than the moment this app started ingesting is unavailable for those
  islands. The longer the app runs, the deeper the chart history.
- **Daily rollup is tiered** — covering every island in the 200k-strong
  catalog every day would exceed the polite rate budget for the API. Top
  2,000 islands get full metrics, next 18,000 get a slim subset, the long
  tail gets a weekly sample. See `PLAN.md` §6 for the rationale.
- **No image scraping, no user accounts, no notifications** in v1 — these
  are listed as deferred differentiators in `PLAN.md` §8.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Homepage shows "No islands match yet" | The first `npm run seed` is still running, or you skipped it entirely. Try `npm run seed`. |
| `/api/health` returns 503 | Some job is lagging more than 2× its cadence. Inspect `ingest` in the response for the failing job + its `note`. |
| Docker container marked `unhealthy` at boot | The cold-start catalog crawl takes ~40 s and may briefly block the event loop. `start_period: 180s` in compose covers this; if you trimmed it, raise it back. |
| `better-sqlite3` fails to install on Linux | `sudo apt-get install -y python3 make g++` then re-run `npm install`. |
| Rate limited by Epic (429s in logs) | Lower `EPIC_CONCURRENCY` (default 5). The client backs off automatically. |

---

## License

MIT. Data provided by Epic Games; not affiliated with or endorsed by Epic.
