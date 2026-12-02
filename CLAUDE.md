# CLAUDE.md

Tailwind is a plane-spotting collection game (CSE2004 final project). **Read `SPEC.md` first** —
it is the source of truth for features, data model, and the weekly plan.

Set aside (decided 2026-11-30, back to Tailwind): Home Sky (commits `27de99f`–`31d4afb`, in history
only) and Connection Guide (branch `connection-guide`). Don't bring either back unless asked. The local
Postgres may still have their tables (`overflights`, `spotter_rules`, `ontime_flights`,
`ontime_imports`, `guide_airports`); Tailwind ignores them, and `npm run db:push` may offer to drop them.

## Repo
npm workspaces monorepo:
- `apps/collector` — worker polling adsb.lol → Redis + Postgres
- `apps/api` — Fastify REST + WebSocket (week 2)
- `apps/web` — React + Vite (week 2)
- `packages/db` — Drizzle schema + client (`@tw/db`)
- `packages/shared` — shared types + pure helpers (`@tw/shared`)

## Commands (run from repo root)
- `docker compose up -d` — start Postgres + Redis
- `npm run dev` — run collector + API (:3001) + web (:5173) together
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
- Dev laptop is Windows ARM64 with Smart App Control: unsigned native `.node` addons get blocked.
  Prefer pure-JS/WASM packages (that's why Tailwind is v3 and Rollup is `@rollup/wasm-node`).
- Keep changes small and match the week's scope in SPEC.md; update SPEC.md when a decision changes.
