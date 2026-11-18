# Connection Guide (working title)

> **See your connection before you fly it.** Enter your two flights and watch it play out: your plane
> lands, the camera follows your walk through a 3D airport to the next gate, and a clear answer tells you
> how often this connection actually works.

Plan, 2026-11-18 (steps 1–3 done). Replaces the Flight Odds plan (same data, visual-first). Tailwind is paused, not
deleted.

## Who it's for and why

Anyone with a connecting flight, especially a tight one, a first time at a big hub, or travelling with kids.

Today you guess: the airline sold you 45 minutes, but is that enough at DFW? Do you change terminals?
Go back through security? Is that flight usually late?

**What's missing (researched 2026-11-17):**
- Layover tools only say "tight" or "comfortable" from rules of thumb.
- FlightQueue lists the longest walk inside each terminal, but not *your* walk.
- No free site gives one flight's long-term track record, and none puts it together with your actual walk.

## The experience (one page, a short animated sequence)

1. **Enter two flights,** for example `AA 1234 STL → DFW` then `AA 567 DFW → LAX`, with the date. Optional:
   your gates, if you already know them.
2. **The landing.** A 3D view of the connecting airport: terminals as extruded buildings, every gate
   marked. Your arriving plane's gate area lights up.
3. **The walk.** The camera follows a line from your arrival gate to your departure gate. It follows
   the concourses, rides the airport train if there is one (DFW Skylink, ATL Plane Train), and flags
   "security again" when terminals aren't connected. A clock counts the minutes as you go.
4. **The answer: "Will I make it?"** One big verdict, *"Comfortable: you'd have made it on 88 of the last
   92 days"*, shown as 92 small squares, one per day (made it or missed it). Below it:
   - minutes to spare on a typical day, and on a bad day
   - what usually goes wrong ("the inbound is often 20+ min late on Fridays")
   - what to do ("sit near the front; walk, don't wait for the train")
5. **Share it.** Every guide has its own link (`/c/AA1234-AA567-DFW`) to send to whoever you're
   travelling with.

The site has two kinds of pages: the guide, and an airport explorer (`/airport/DFW`) where you pick any two
gates and watch the walk.

## Visual direction

- **Map:** MapLibre with 3D building extrusion for terminals, an animated dashed route, a moving walker
  dot and a smooth camera fly-through. All already installed (pure JS / WebGL).
- **Motion:** GSAP for the sequence (land → walk → verdict), and big animated numbers.
- **Look:** dark, cinematic map with one bright route colour. Calm type for the verdict. No tables on the
  main page.

## Data

| Need | Source | Status |
|---|---|---|
| How every US airline flight actually ran (times, delays, cancellations, taxi-in) | BTS On-Time Performance | ✅ Done: June–August 2026, 2,042,600 flights, checked against BTS's published figures |
| Gates (positions, numbers) and terminal buildings | OpenStreetMap via Overpass, fetched once per airport and stored | Checked: ATL 201, ORD 211, DFW 168, DEN 176, CLT 124, LAX 148, JFK 136, STL 54 numbered gates |
| Airport trains, connectors, which terminals connect inside security, usual concourses for each airline | Hand-made table from airport websites, about 6 hubs to start | To do |
| Real gates on the day | Typed in by the traveller, from the airline app | Before travel: the airline's usual concourse, shown as a range |

## How "will I make it" is worked out

For each day in the data on which both flights operated:

> flight 1 reaches the gate + getting off the plane (about 5–10 min by seat) + the walk (+ security
> if needed) ≤ flight 2's **actual** departure − door closing (about 10–15 min)

The share of days that worked is the verdict. Cancelled days are shown separately.

## Build order

| # | Step | You'll see |
|---|---|---|
| 1 ✅ | BTS data imported and checked | (data only) |
| 2 ✅ | **3D airport map for DFW:** terminals extruded, gates from OSM, click any gate | The wow first: a 3D DFW you can spin |
| 3 ✅ | **Walk between two gates:** route along the concourses, Skylink, minutes, animated walker and camera | Pick A10 → C30 and watch the walk |
| 4 | **Connection verdict:** odds from BTS, the 92-squares view, minutes to spare | A real connection's answer |
| 5 | **The full guide sequence** (enter flights → land → walk → verdict), share links | The finished experience |
| 6 | **More hubs** (ATL, ORD, DEN, CLT, STL), mobile layout, polish | Ready for classmates' winter-break trips |

## What happens to existing work

- **Kept and reused:**
  - the monorepo, Postgres, the BTS importer (`apps/odds`) and its 2M flights
  - the Fastify API
  - React, MapLibre, three.js
  - the design rules (type-led, no "AI-looking" cards)
- **New:** an `apps/guide` web app (React + Vite), with its API routes added to `apps/api`.
- **Tailwind (the game, Home Sky, Spotter):** left exactly as it is, committed, and not developed further.
  Nothing is deleted.

## How it's built (so far)

- **Run it:** `npm run api` (API on :3001) and `npm run guide` (site on http://localhost:5175, opens
  `/airport/DFW`).
- **Airport maps:** `GET /api/guide/airports/:iata` (`apps/api/src/routes/guide.ts`) builds the map from
  OpenStreetMap the first time (`apps/api/src/guide/osm.ts`), which takes about a minute, then serves it from
  Postgres (`guide_airports`) in under a second. It refreshes after 30 days.
- **Conversion details:**
  - Multi-piece terminal outlines are stitched together.
  - Each gate gets its terminal from its number ("E24A" belongs to E), then from the building it's in.
  - City light rail is left out; airside trains (DFW Skylink) are kept.
  - A backup Overpass server is used if the main one is busy.
- **DFW (checked):** terminals A–E with 29 / 42 / 21 / 32 / 44 gates (168 in all, every gate assigned),
  3 bridges, Skylink.
- **Site:** `apps/guide` (React + Vite + Tailwind v3 + MapLibre).
  - Dark CARTO basemap, extruded terminals (heights × 2.4 for drama), gate dots and labels.
  - Fly-in then a slow orbit until you touch the map.
  - Terminal list flies to each terminal.
  - Click two gates to watch the walk (step 3, below).
  - Our layer ids are prefixed `ap-` because the basemap already has a layer called `rail`.
- **Walking routes (step 3):** `packages/shared/src/guide.ts`, shared so the API can reuse them for odds.
  - Inside a terminal: walk along a chain linking neighbouring gates (a minimum spanning tree of that
    terminal's gates), at 1.25 m/s (75 m a minute) plus 15% for turns.
  - Between terminals: walk to the nearest airport-train station (+1 min to reach the platform), wait half
    a headway, ride along the real track, then walk to the gate.
  - Train speed is set from the airport's own figures in `AIRPORT_RULES`. DFW (dfwairport.com/skylinkfaqs):
    every 2 min, longest ride 9 min. That gives rides averaging 4.9 min; DFW says about 5.
  - Gate names: combined map labels are split ("C19 / C20" → C20), and a bare number matches a lettered
    gate ("E38" → E38A).
  - Not used yet: terminal-to-terminal bridges. It's unconfirmed whether DFW's are inside security, so
    Skylink is the only way between terminals.
- **Walk animation:** `apps/guide/src/map/walkAnimation.ts` (GSAP).
  - Plays in 6–16 s depending on trip length, with a camera that follows and turns smoothly.
  - Closer while walking, higher while on the train.
  - A trip clock in the corner, then the whole route at the end.
  - Dragging or scrolling hands the camera back to you.
- **Checked routes at DFW:**
  - C2 → C4 0.7 min walk
  - A8 → A21 7.5 min walk
  - E2 → C20 12.5 min (2.8 min Skylink)
  - C2 → D25 18 min (9 min Skylink, round the north end)
- **When Overpass is down:** build an airport from a saved Overpass file with
  `npm run guide:seed -- DFW ../../data/osm/dfw.json` (paths relative to `apps/api`; avoid absolute paths with
  spaces on Windows). The API marks maps with an ETag, so a rebuilt map shows up straight away.

## Limits to say up front

- US airlines only. The data is June–August 2026 (summer is delay-heavy). More months can be added.
- Walk times are estimates from gate positions, checked against walk times airports publish.
- Gates are only known on the day. Before then, the guide shows the airline's usual concourse as a range.
- It doesn't predict whether the airline will hold your flight or rebook you.

## Sources

- [BTS On-Time Performance](https://transtats.bts.gov/DatabaseInfo.asp?QO_VQ=EFD), [BTS on-time figures](https://www.transtats.bts.gov/OT_Delay/)
- [OpenStreetMap gate tagging](https://wiki.openstreetmap.org/wiki/Tag:aeroway%3Dgate)
- [FlightQueue terminal maps](https://flightqueue.com/hartsfield-jackson-atlanta-international-airport-terminal-map), [layover tool](https://longhaulist.pages.dev/tools/layover-feasibility)
- Rescreening between terminals: [Islands](https://www.islands.com/1832307/connecting-flights-tsa-security-checks-requirements/), [PHL checkpoints](https://phl.org/flights/security-information/checkpoint-hours)
