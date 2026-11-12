# Tailwind ✈️

Catch the airliners flying over you, discover which ones are actually rare in your area,
and get alerted when something special is coming. See [SPEC.md](SPEC.md) for the full plan.

## Setup (first time)

1. Install **Node.js 22+** and **Docker Desktop** (https://www.docker.com/products/docker-desktop/).
2. From this folder:

   ```bash
   cp .env.example .env      # then edit if you like
   npm install
   docker compose up -d      # starts Postgres + Redis
   npm run db:push           # creates the tables
   ```

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | **Run everything** (collector + API + website), then open http://localhost:5173 |
| `npm run registry:import` | Load the FAA aircraft registry (see SPEC.md for the download step) |
| `npm run collector:dry` | Fetch live airliners once and print them (no database needed) |
| `npm run collector` | Run the collector: polls every 10s and stores sightings |
| `npm run db:studio` | Browse the database in your browser |
| `npm run typecheck` | Type-check every package |
| `docker compose down` | Stop Postgres + Redis (data is kept) |

## Data sources
Live positions: [adsb.fi](https://adsb.fi) open data, with [adsb.lol](https://adsb.lol) (ODbL) as
fallback · Routes: [adsbdb](https://www.adsbdb.com) · Photos: [Planespotters.net](https://www.planespotters.net)
(photographer credit required) · Aircraft age: FAA aircraft registry · Airports and runways:
[OurAirports](https://ourairports.com/data/) (public domain) · Landmarks: Wikipedia ·
Ride Along imagery: Esri World Imagery, NASA Black Marble (city lights).
