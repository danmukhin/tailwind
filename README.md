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

## Data sources
Live positions: [adsb.fi](https://adsb.fi) open data, with [adsb.lol](https://adsb.lol) (ODbL) as
fallback · Routes: [adsbdb](https://www.adsbdb.com) · Photos: [Planespotters.net](https://www.planespotters.net)
(photographer credit required) · Aircraft age: FAA aircraft registry · Airports and runways:
[OurAirports](https://ourairports.com/data/) (public domain) · Landmarks: Wikipedia ·
Ride Along imagery: Esri World Imagery, NASA Black Marble (city lights).
