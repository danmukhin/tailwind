# Tailwind ✈️

Catch the airliners flying over you, discover which ones are actually rare in your area,
and get alerted when something special is coming. See [SPEC.md](SPEC.md) for the full plan.

## Quick start (for graders)

**You need:**
- [Node.js](https://nodejs.org) **22 or newer**, which includes npm. Check with `node --version`.
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), **open and running**. It runs
  the database (Postgres) and cache (Redis), so you don't install either yourself.
- An internet connection: planes come live from free flight-tracking feeds.

**You don't need:** accounts, API keys or a `.env` file.

```bash
git clone <this repository's URL>
cd <the cloned folder>
npm install
npm run dev
```

Then open **http://localhost:5173**.
- Warnings during `npm install` are normal.
- The first `npm run dev` starts Postgres and Redis in Docker (downloading them takes about a
  minute) and creates the tables. After that it starts in seconds.
- If Docker isn't installed or isn't open, `npm run dev` says so and stops. Open Docker Desktop
  and run it again.
- Stop with **Ctrl+C**. `docker compose down` stops the database too (your data is kept).

**Things to try:**
- **Radar** (home page): pick a pilot name, then allow location or pick your home on the map. The
  airliners flying near you appear within a few seconds, rarest first.
- **Catch a plane:** press **Catch**, then tap or press Space while the sweep is inside the zone.
  Rarer planes need more locks.
- **Map:** every plane around you, colored by rarity.
- **Ride along in 3D** (bottom corner of a plane's photo): fly with that plane.
- **Hangar:** your pilot's licence, rank, collection, sets and logbook.
- **Leaderboard**, and **Practice** (profile menu) to play the catch game at any rarity.
- First visits show a short tour of each page; the **?** button replays it.

If planes are scarce (late at night, or somewhere quiet), pick a home near a big airport on the map.

## Setup notes

- `npm run setup` does the database part of the first run on its own (start Postgres + Redis,
  create the tables) without starting the app.
- Settings are optional: copy `.env.example` to `.env` to change them.
- Plane photos come from Planespotters, which needs a contact in each request. By default that's
  this project's GitHub link; `PLANESPOTTERS_USER_AGENT` in `.env` changes it (empty turns photos off).

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | **Run everything** (collector + API + website), then open http://localhost:5173 |
| `npm run registry:import` | Load the FAA aircraft registry (see SPEC.md for the download step) |
| `npm run collector:dry` | Fetch live airliners once and print them (no database needed) |
| `npm run collector` | Run the collector: polls every 10s and stores sightings |
| `npm run db:studio` | Browse the database in your browser |
| `npm run share` | Share the running app with friends (see below) |
| `npm run typecheck` | Type-check every package |
| `docker compose down` | Stop Postgres + Redis (data is kept) |

## Play with friends

Everything runs on your computer, so friends connect to it while it's running.

**Anywhere (recommended): `npm run share`.** Free, no account, gives an `https://` link, so
location works on friends' phones.

1. Install the tunnel tool once: `winget install --id Cloudflare.cloudflared` (then open a new terminal)
2. Start the app as usual: `npm run dev`
3. In a second terminal: `npm run share`
4. In the app, open your profile menu (or the Leaderboard) and choose **Invite friends**: it shows
   the link with Copy, Share and a QR code friends can scan with their phone camera.

The link changes every time you start sharing, and stops working when you press Ctrl+C, close the
window, or your computer sleeps.

**Same Wi-Fi only:** `npm run dev -w @tw/web -- --host`, then friends open
`http://<your computer's IP>:5173`. Browsers only share location over https, so on this link
friends set their home with "Pick my home on the map".

Each browser gets its own pilot automatically (name it in Hangar, Settings), and everyone shares
the leaderboard. Friends who live far away get their own live coverage area, which adds polling
of the free flight-data API; a handful of friends is fine.

## Deploy (Coolify)

The repo has a production setup that runs on any server with Docker, set up for
[Coolify](https://coolify.io). It doesn't change local development: `npm run dev` works as before.

- `Dockerfile`: one image that installs everything, builds the website, and runs TypeScript with tsx.
- `docker-compose.prod.yml`: `app` (API on port 3001, which also serves the built website),
  `collector`, Postgres and Redis.

1. In Coolify: **New Resource**, then your GitHub repo. Pick the **Docker Compose** build pack and set the
   compose file to `/docker-compose.prod.yml`.
2. Under **Domains**, give the `app` service a domain with port 3001, e.g.
   `https://tailwind.example.com:3001` (people still visit it on the normal https port).
3. Environment variables: Coolify generates `SERVICE_PASSWORD_POSTGRES` for the database. The
   region (`REGION_LAT`, `REGION_LON`, `REGION_RADIUS_NM`, `REGION_TZ`) defaults to St. Louis.
4. **Deploy.** The app creates the database tables when it starts; the collector starts once
   the app is healthy. Its logs should show planes within a minute.
5. Optional, for aircraft ages: the FAA registry isn't in git (`data/` is ignored). Copy
   `data/faa/extracted/` to the server and run `npm run registry:import` in the collector container.

Catches live in each visitor's browser, so the deployed site starts fresh for everyone; your local
progress stays on your computer. To try the production build locally:
`docker compose -p tailwind-prodtest -f docker-compose.prod.yml up --build` (give it a
`SERVICE_PASSWORD_POSTGRES` and a port mapping first).

## Data sources
Live positions: [adsb.fi](https://adsb.fi) open data, with [adsb.lol](https://adsb.lol) (ODbL) as
fallback · Routes: [adsbdb](https://www.adsbdb.com) · Photos: [Planespotters.net](https://www.planespotters.net)
(photographer credit required) · Aircraft age: FAA aircraft registry · Airports and runways:
[OurAirports](https://ourairports.com/data/) (public domain) · Landmarks: Wikipedia ·
Ride Along imagery: Esri World Imagery, NASA Black Marble (city lights).
