# CLAUDE.md

Tailwind is a plane-spotting collection game (CSE2004 final project). **Read `SPEC.md` first** —
it is the source of truth for features, data model, and the weekly plan.

## Repo
npm workspaces monorepo:
- `apps/collector` — worker polling adsb.lol → Redis + Postgres
- `apps/api` — Fastify REST + WebSocket (week 2)
- `apps/web` — React + Vite (week 2)
- `packages/db` — Drizzle schema + client (`@tw/db`)
- `packages/shared` — shared types + pure helpers (`@tw/shared`)

## Commands (run from repo root)
- `docker compose up -d` — start Postgres + Redis
- `npm install`
- `npm run db:push` — sync Drizzle schema to the DB
- `npm run collector` — run the collector
- `npm run collector:dry` — fetch + print airliners, no DB/Redis needed
- `npm run typecheck`

## Conventions
- TypeScript everywhere, ESM, strict mode. Run with `tsx` (no build step in dev).
- Workspace packages export TS source directly (`"exports": "./src/index.ts"`).
- Shared types and pure logic go in `packages/shared`; DB tables only in `packages/db/src/schema.ts`.
- Config comes from `.env` at the repo root (see `.env.example`), validated with zod.
- Never call external APIs from the browser; the backend calls them and caches results.
- Be polite to free APIs: rate-limit, cache, and set a descriptive User-Agent.
- Keep changes small and match the week's scope in SPEC.md; update SPEC.md when a decision changes.
