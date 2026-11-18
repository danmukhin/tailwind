# CLAUDE.md

CSE2004 final project. **Current focus: Connection Guide — read `CONNECTION_GUIDE_PLAN.md` first.**
Tailwind (the plane-spotting game, `SPEC.md`) is paused: keep it working, don't extend it.

## Repo
npm workspaces monorepo:
- `apps/collector` — worker polling adsb.lol → Redis + Postgres
- `apps/api` — Fastify REST + WebSocket (week 2)
- `apps/web` — React + Vite (week 2)
- `apps/odds` — BTS on-time data importer for Connection Guide (see `CONNECTION_GUIDE_PLAN.md`)
- `apps/guide` — Connection Guide website (React + Vite + MapLibre), port 5175
- `packages/db` — Drizzle schema + client (`@tw/db`)
- `packages/shared` — shared types + pure helpers (`@tw/shared`)

## Commands (run from repo root)
- `docker compose up -d` — start Postgres + Redis
- `npm run dev` — run collector + API (:3001) + web (:5173) together
- `npm install`
- `npm run db:push` — sync Drizzle schema to the DB
- `npm run collector` — run the collector
- `npm run collector:dry` — fetch + print airliners, no DB/Redis needed
- `npm run odds:import` — load downloaded BTS months (data/bts/) into Postgres
- `npm run api` + `npm run guide` — run Connection Guide (http://localhost:5175)
- `npm run typecheck`

## Conventions
- TypeScript everywhere, ESM, strict mode. Run with `tsx` (no build step in dev).
- Workspace packages export TS source directly (`"exports": "./src/index.ts"`).
- Shared types and pure logic go in `packages/shared`; DB tables only in `packages/db/src/schema.ts`.
- Config comes from `.env` at the repo root (see `.env.example`), validated with zod.
- Never call external APIs from the browser; the backend calls them and caches results.
- Be polite to free APIs: rate-limit, cache, and set a descriptive User-Agent.
- Dev laptop is Windows ARM64 with Smart App Control: unsigned native `.node` addons get blocked.
  Prefer pure-JS/WASM packages (that's why Tailwind is v3 and Rollup is `@rollup/wasm-node`).
- Keep changes small and match the week's scope in SPEC.md; update SPEC.md when a decision changes.
