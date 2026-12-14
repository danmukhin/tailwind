# Tailwind ✈️

A plane-spotting collection game that uses real, live flights. When an airliner flies over your
area you catch it by winning a quick minigame, then collect it in your hangar. Rarer planes give
more XP. Compete with friends on the leaderboard. CSE2004 final project; [SPEC.md](SPEC.md) is the
full design and has the reasons behind each decision.

## Running it

There are three ways to open it. If the live site doesn't load, use option 2 or 3. Both run the
whole app on your own computer, with live planes. You don't need accounts, API keys or a `.env` file.

### 1. The live site
Open the link submitted with the project. It runs from this repository on a small server.

### 2. With Docker only (no Node.js needed)
You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), open and running.

```bash
git clone https://github.com/danmukhin/tailwind.git
cd tailwind
docker compose -f docker-compose.standalone.yml up --build
```

The first run builds the app (a few minutes). Then open **http://localhost:8080**. The same image
runs the live site.
- Stop with **Ctrl+C**.
- `docker compose -f docker-compose.standalone.yml down -v` also removes its data.

### 3. For development (Node.js + Docker)
You need [Node.js](https://nodejs.org) **22 or newer** (check with `node --version`) and Docker
Desktop, open and running. Docker runs the database (Postgres) and cache (Redis), so you don't
install either.

```bash
git clone https://github.com/danmukhin/tailwind.git
cd tailwind
npm install
npm run dev
```

Then open **http://localhost:5173**.
- Warnings during `npm install` are normal.
- The first `npm run dev` starts Postgres and Redis in Docker (about a minute) and creates the
  tables. After that it starts in seconds.
- If Docker isn't installed or isn't open, `npm run dev` says so and stops. Open Docker Desktop
  and run it again.
- Stop with **Ctrl+C**. `docker compose down` also stops the database (your data is kept).

If a port is already in use (8080 for option 2; 5173, 3001, 5432 or 6379 for option 3), close the
program using it and try again.

## Things to try

1. **Welcome:** a four-step intro on your first visit. Pick a pilot name.
2. **Radar** (home): allow location, or pick your home on the map. The airliners near you appear
   within a few seconds, rarest first. If it's quiet (late at night, or far from airports), pick a
   home near a big airport such as St. Louis (STL) or Chicago (ORD).
3. **Catch a plane:** a plane inside one of your zones can be caught. Press **Catch** and win its
   minigame (there are 20, from Radar lock to Baggage claim). Three misses and it gets away. Rarer
   planes have harder games and give more XP.
4. **Map:** every plane around you, colored by rarity, plus your zones. You get more zones as you
   level up.
5. **Ride along in 3D:** the button on a selected plane's card flies with that plane over real map
   imagery.
6. **Hangar:** a trading card for each plane type you've caught, on a 3D carousel. Click the front
   card to flip it to its blueprint.
7. **Leaderboard:** today, this week or all time, set as an airport departures board.
8. **Profile menu** (your pilot badge in the header):
   - your level, rank and XP;
   - the **daily challenge**;
   - **Practice**, to play any of the 20 games at any rarity (nothing is saved);
   - **Play on your phone**, to sign in on a second device with a one-time code or QR.
9. **Chat** (speech-bubble icon): one chat for everyone. Share a catch with a funny line. Each
   message lasts 6 hours.

## How it works

```
adsb.fi / adsb.lol ─► collector (every 10 s) ─► Redis (live planes) ─► API + WebSocket ─► React site
                                   └─► Postgres (sightings, pilots, catches, zones, chat)
```

- `apps/collector`: polls the free flight-tracking feeds, stores one sighting per plane per day,
  and looks up routes and photos.
- `apps/api`: Fastify REST + WebSocket on :3001. It checks every catch on the server: the plane
  must be live and inside one of your zones, and XP is capped. In production it also serves the
  built website.
- `apps/web`: React + Vite + Tailwind CSS. The minigames are canvas and GSAP; the map is MapLibre.
- `packages/db`: the Drizzle schema (`packages/db/src/schema.ts`).
- `packages/shared`: types and game rules shared by the API and the site.

TypeScript everywhere, run with `tsx` (no build step in development).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | **Run everything** (collector + API + website), then open http://localhost:5173 |
| `npm run setup` | Only the database part of the first run: start Postgres + Redis, create the tables |
| `npm run collector:dry` | Fetch live airliners once and print them (no database needed) |
| `npm run typecheck` | Type-check every package |
| `npm run db:studio` | Browse the database in your browser |
| `npm run registry:import` | Load the FAA aircraft registry, for plane ages (see SPEC.md for the download) |
| `npm run share` | Share your running app with friends through a Cloudflare link (below) |
| `docker compose down` | Stop Postgres + Redis (data is kept) |

Settings are optional: copy `.env.example` to `.env` to change them (for example the region).
Plane photos come from Planespotters, which needs a contact in each request. By default that's this
project's GitHub link; `PLANESPOTTERS_USER_AGENT` in `.env` changes it (empty turns photos off).

## Play with friends from your computer

`npm run share` gives a free `https://` link to the app running on your computer (no account needed).
1. Install the tunnel tool once: `winget install --id Cloudflare.cloudflared`, then open a new terminal.
2. Start the app: `npm run dev`.
3. In a second terminal: `npm run share`.
4. In the app, open the profile menu and choose **Invite friends** for the link and a QR code.

The link stops working when you press Ctrl+C or your computer sleeps.

## Deploy (Coolify)

The live site runs `docker-compose.prod.yml` on [Coolify](https://coolify.io):
- `app`: the API on port 3001, which also serves the built website;
- `collector`;
- Postgres and Redis.

The `Dockerfile` builds one image for both `app` and `collector`.
1. In Coolify: **New Resource**, then this GitHub repo. Pick the **Docker Compose** build pack, with
   the compose file `/docker-compose.prod.yml`.
2. Under **Domains**, give the `app` service a domain on port 3001
   (e.g. `https://tailwind.example.com:3001`).
3. Coolify generates `SERVICE_PASSWORD_POSTGRES`. The region (`REGION_LAT`, `REGION_LON`,
   `REGION_RADIUS_NM`, `REGION_TZ`) defaults to St. Louis.
4. **Deploy.** The app creates the tables when it starts. The collector starts once the app is
   healthy, and its logs show planes within a minute.

## Data sources

- **Live positions:** [adsb.fi](https://adsb.fi) open data, with [adsb.lol](https://adsb.lol) (ODbL) as fallback.
- **Routes:** [adsbdb](https://www.adsbdb.com).
- **Photos:** [Planespotters.net](https://www.planespotters.net) (photographer credit required).
- **Aircraft age:** the FAA aircraft registry.
- **Airports and runways:** [OurAirports](https://ourairports.com/data/) (public domain).
- **Landmarks:** Wikipedia.
- **Ride Along imagery:** Esri World Imagery, and NASA Black Marble for city lights.
