# Tailwind — Product & Technical Spec

> Catch the airliners flying over you, discover which ones are actually rare in your
> area, and get alerted when something special is coming.

CSE2004 final project · solo · ~4 weeks · React + Node/TypeScript

---

## 1. Concept

Flightradar24 is a *tool* ("where is flight X?"). Tailwind is a *game and personal record*
("what have I caught, and what's special in my sky?"). The live data is the input; the
product is the **collection**, the **rarity engine**, and **alerts**.

### Core loop
1. Open the app → **Nearby** shows airliners within catch range, sorted by rarity.
2. Tap a plane → photo, airline, type, route, rarity tier, "you've caught this N×".
3. Tap **Catch** → earn XP, fill in your Collection ("Dex"), unlock badges.
4. Get alerted when a rare plane will pass near you soon.
5. Read the daily **Sky Report** for your region.

### Catching: radar lock mini-game
Tapping Catch opens a radar (`apps/web/src/components/RadarLock.tsx`, animated with GSAP).
Tap / click / Space while the sweep line is inside the magenta zone around the plane.
Difficulty by tier lives in `apps/web/src/lib/radarLock.ts`:

| Tier | Locks needed | Sweep (s/rev) | Zone width | Zone drift |
|---|---|---|---|---|
| Common | 1 | 3.0 | 60° | none |
| Uncommon | 2 | 2.4 | 44° | none |
| Rare | 3 | 2.0 | 34° | none |
| Epic | 3 | 1.7 | 28° | ±25° |
| Legendary | 4 | 1.4 | 22° | ±40° |

After each lock the sweep reverses and gets 15% faster. 3 misses = "lost contact" (retry
allowed). Zero misses = ×1.5 XP clean lock bonus.

### Catching rules
- A plane is catchable when it is within **15 km** (horizontal) of the user's location.
- Location comes from browser geolocation.
- **Remote mode:** user picks a spotting location (e.g. KSTL). Remote catches are flagged
  `isRemote = true` and shown separately so they don't count as "real" catches.

### Rarity
Based on how often a **type + airline** combo (e.g. `B738 / SWA`) appears in the region over
the last **30 days** of `sightings` (distinct aircraft-days).

| Tier | Approx. share of combos (by frequency rank) | XP |
|---|---|---|
| Common | most frequent 50% | 10 |
| Uncommon | next 30% | 25 |
| Rare | next 15% | 60 |
| Epic | next 4% | 150 |
| Legendary | rarest 1%, or never seen before | 400 |

Bonuses: first time catching a type (+50), airline (+50), airframe (+10).
**Cold start fallback** (before enough data): widebodies, cargo airlines, and foreign
airlines start at Rare or higher.

---

### Visual design
Based on FAA VFR sectional charts and ATC flight progress strips. Chart paper `#F3F6EE`,
lowland green `#DCE9D3`, airspace blue `#2253A3` for structure, chart magenta `#B0247A`
for actions and the catch zone, black text. Archivo (condensed cut for headings), IBM Plex
Mono only for strip codes. Square corners, no shadows, no pill shapes, no 3-up card grids.
Planes are listed as flight strips in a rack beside a chart-style radar scope.

## 2. Pages

| Route | Purpose |
|---|---|
| `/` Nearby | Home. Cards of catchable planes sorted by rarity, mini radar, Catch button |
| `/map` | Live map (MapLibre), planes colored by rarity tier |
| `/aircraft/:hex` | Photo, type, airline, route, rarity, local frequency, your catches |
| `/collection` | "Dex": completion grid by type & airline, badges, XP & level |
| `/report` | Daily Sky Report |
| `/settings` | Home location, alert prefs, remote mode |

---

## 3. Architecture

```
adsb.lol ──► collector (every 10s) ──► Redis (live snapshot) ──► API WebSocket ──► React
                  │
                  ├──► Postgres: aircraft, sightings (1 row / aircraft / day)
                  └──► enrichment queue (adsbdb routes, Planespotters photos) → cached in DB

Scheduled jobs (in collector process):
  • rarity engine   — hourly, recomputes rarity_stats from sightings
  • alert scanner   — each poll, dead-reckons rare planes toward users' locations
  • sky report      — nightly, writes sky_reports row
```

**Key design choice:** we do NOT store every position. Live positions live in Redis only.
Postgres stores one `sightings` row per aircraft per local day. This keeps the DB small and
rarity queries fast.

### Monorepo layout (npm workspaces)
```
apps/
  collector/   Node worker: polls adsb.lol, writes Redis + Postgres, runs jobs
  api/         Fastify REST + WebSocket server            (week 2)
  web/         React + Vite frontend                       (week 2)
packages/
  db/          Drizzle schema, DB client, migrations
  shared/      Shared types + pure helpers (geo, callsign parsing)
```

### Stack
- **Frontend:** React, Vite, TypeScript, Tailwind CSS **v3**, MapLibre GL (CARTO dark tiles),
  TanStack Query, React Router. Windows Smart App Control on the dev laptop blocks unsigned
  native `.node` binaries, so: Tailwind v3 (pure JS, not v4) and Rollup via `@rollup/wasm-node`
  (`overrides` in root package.json). Avoid adding deps that need native binaries.
- **Backend:** Node 24, Fastify, TypeScript, Drizzle ORM, PostgreSQL 16, Redis, WebSockets.
  No PostGIS: the dev laptop is ARM64 and the PostGIS image is amd64-only; distance math lives
  in `packages/shared/src/geo.ts` instead.
- **Auth:** Clerk
- **Local dev:** Docker Compose (Postgres + Redis)
- **Deploy:** Railway (api, collector, Postgres, Redis) + Vercel (web)

### External APIs
| Data | Source | Notes |
|---|---|---|
| Live positions | `https://api.adsb.lol/v2/point/{lat}/{lon}/{radiusNm}` | Free, no key. Gives hex, callsign, reg (`r`), type (`t`) |
| Route + airline | `https://api.adsbdb.com/v0/callsign/{callsign}` | Free. Cache in `routes` table. **Often the wrong leg** (airlines reuse flight numbers) — only display a route when `isRouteConsistent()` says the plane is actually between origin and destination |
| Photos | `https://api.planespotters.net/pub/photos/hex/{hex}` | User-Agent must include contact URL/email. Must show photographer credit |

---

## 4. Data model (see `packages/db/src/schema.ts`)

- **Reference:** `aircraft_types`, `airlines`, `routes` (cached callsign → origin/dest)
- **Collected:** `aircraft` (hex, reg, type, airline, photo), `sightings` (hex, local date,
  callsign, first/last seen, closest distance to region center, max altitude)
- **Computed:** `rarity_stats` (type+airline → count, tier), `sky_reports`
- **User:** `users` (Clerk id), `catches`, `user_badges`, alert prefs on `users`

---

## 5. API (planned, week 2+)

| Method | Path | Purpose |
|---|---|---|
| GET | `/live?lat&lon&radiusKm` | Live airliners near a point, with rarity |
| GET | `/aircraft/:hex` | Aircraft detail |
| POST | `/catches` | Catch a plane (server re-checks distance) |
| GET | `/me/collection` | Dex progress, badges, XP |
| GET | `/reports/:date` | Sky Report |
| WS | `/ws` | Live snapshot pushes + alerts |

The server — not the client — validates catches (distance check against the live Redis
snapshot) so users can't fake catches.

---

## 6. Plan

**Status (2026-11-11):** week 1 done. First draft of week 2 done: API (`/api/live`, `/api/stats`),
Nearby page (radar, cards, catch button), Map page. Catches are **localStorage only** (draft);
rarity uses the cold-start rules in `packages/shared/src/rarity.ts`; live updates use 5s polling,
not WebSockets yet. No auth yet.

| Week | Build | Done when… |
|---|---|---|
| 1 | Monorepo, Docker, schema, collector, enrichment. **Deploy collector early** | Real STL sightings accumulating in a hosted DB |
| 2 | Auth, API, Nearby screen, live map, aircraft page, WebSocket | See real nearby planes moving live with photos |
| 3 | Catching, rarity engine, Collection/Dex, XP & badges | Full game loop works |
| 4 | Alerts, Sky Report, polish, mobile, remote/demo mode, deploy | Demo-ready |

### Stretch
Web push notifications, friends/leaderboard, replay, aircraft ID quiz.
