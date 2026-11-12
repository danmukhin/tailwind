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
| Common | 1 | 1.6 | 40° | none |
| Uncommon | 2 | 1.35 | 32° | none |
| Rare | 3 | 1.15 | 26° | ±12° |
| Epic | 3 | 1.0 | 20° | ±28° |
| Legendary | 4 | 0.85 | 16° | ±42° |

After each lock the sweep reverses and gets 12% faster. 3 misses = "Lost contact": the plane
flies off the scope and **escapes**. An escaped plane can't be tried again until it has left your
15 km zone and come back (`apps/web/src/lib/escapes.ts`, per browser; cleared after 3 h). Zero
misses = ×1.5 XP no-miss bonus.

### Fair-catch rules (airports)
Living next to an airport would mean endless easy catches, so (`packages/shared/src/progression.ts`):
- Planes on the ground can't be caught (API sets `catchable: false`).
- Below 3,000 ft (taking off / landing): ×0.5 XP.
- Same airline + type caught again the same day: ×0.5 for the 2nd, ×0.25 for the 3rd+.

### Progression
Pilot ranks by total XP: Cadet 0, Student Pilot 100, Private Pilot 300, Instrument Rated 700,
Commercial Pilot 1,500, First Officer 3,000, Captain 6,000, Chief Pilot 12,000. Badges in
`apps/web/src/lib/badges.ts`. The Hangar page (`/hangar`) shows rank, badges, the aircraft
type collection, and the logbook.

### Competition
Leaderboard (`/leaderboard`, last 7 days or all time). DRAFT identity: the browser generates a
pilot id and display name (`POST /api/pilots`). Every catch is also sent to `POST /api/catches`,
which checks it against the live snapshot (plane live, airborne, within 15 km + 3 km slack of the
claimed spot, not already caught today) and caps XP at the fair-catch value × 1.5. Week 3 swaps
the random id for real accounts.

### Rare-plane alerts (in-app toasts)
`GET /api/alerts/incoming?lat&lon&minTier` dead-reckons every plane within 320 km 20 minutes
ahead (`predictApproach` in `packages/shared/src/geo.ts`, 15 s steps) and returns rare-enough
planes whose closest approach is still ahead and inside the 15 km catch zone. The web app polls it
every 10 s and shows a toast once per plane ("Show on map" deep-links to `/map?plane=hex`), an
"Incoming" list with countdowns on the Scope page, and a header bell with on/off + minimum
rarity (stored per browser). No web push, so nothing is sent to browser push services.
The collector also drops business jets by operator and by type (`isBusinessJetType`).

### Aircraft age and background (FAA registry)
`npm run registry:import` loads the FAA's free ReleasableAircraft.zip (download from
registry.faa.gov/database/ReleasableAircraft.zip, extract into `data/faa/extracted/`, which is
git-ignored) into the `registry` table: multi-engine airplanes only, keyed by Mode S hex, so it
joins directly to our aircraft. Owner names are stored only for organizations (airlines, lessors,
governments), never individuals. Re-run to refresh (FAA updates daily). The app shows age on the
target card and rows, an "About this aircraft" section (build year, model, serial, seats, owner,
registered since), oldest catch / average age in Hangar stats, and Vintage (25+ yrs) and
Fresh off the line (2 yrs or newer) badges. Planes registered outside the US have no record.

### Plane details
Selecting a plane shows `GET /api/aircraft/:hex`: route with airport names and % flown (only
when the route is confirmed: plane airborne, within 8% + 40 km of the direct route, and its
track within 40° of the bearing to the destination; unconfirmed routes are never shown), a ~30 min track (collector keeps
`trail:{hex}` lists in Redis), an altitude chart, and sighting history from `sightings`.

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
Light pastel "clear sky" theme: ui-ux-pro-max Soft UI Evolution style with its Educational App
palette as the base. Background `#F3F6FC`, white cards, periwinkle `#E8EDFA` panels, deep indigo
ink `#1E2A4A`, soft coral `#FF8E72` as the one action color (Catch, catch ring, XP). Each rarity
has pastel / solid / ink steps; the solid steps (common neutral, uncommon `#1BAF7A`, rare
`#2A78D6`, epic `#E87BA4`, legendary `#EDA100`) pass the dataviz skill's validate_palette.js in
light mode (contrast WARN, so charts always carry text labels). Outfit + Work Sans.

Buttons: one `Button` / `Segmented` component (`apps/web/src/components/Button.tsx`) following the
design-system skill's button spec: variants primary (coral) / secondary (white) / dark / ghost,
sizes 32 / 40 / 48 px, hover / pressed / focus / disabled / loading states. Tactile press: a 3px
darker "lip" under the face that disappears as the button drops when pressed. Lucide icons.
Never write a raw `<button>` outside that file. Navigation: centered icon tabs on desktop, a
bottom tab bar on mobile. Scope page: radar with sweep + pulsing in-range planes beside a target
card (photo, route, big Catch button, flip through planes in range), traffic list below.

## 2. Pages

| Route | Purpose |
|---|---|
| `/` Nearby | Home. Cards of catchable planes sorted by rarity, mini radar, Catch button |
| `/map` | Live map (MapLibre), planes colored by rarity tier |
| `/aircraft/:hex` | Photo, type, airline, route, rarity, local frequency, your catches |
| `/hangar` | Rank and XP, metrics (tiles + charts), rank ladder, badges, type collection, logbook |
| `/leaderboard` | Weekly / all-time ranking, pilot name |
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
