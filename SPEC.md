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
12 levels by total XP (`RANKS` in progression.ts): Cadet 0, Student Pilot 100, Private Pilot 300,
Instrument Rated 700, Commercial Pilot 1,400, First Officer 2,300, Senior First Officer 3,600,
Captain 5,500, Senior Captain 8,000, Chief Pilot 11,500, Sky Ace 16,000, Tailwind Legend 22,000.
(A 25-level ladder was tried and felt like too many.) Every level-up pays a boost (Quick settle every
5th level, otherwise Lure and Tailwind in turn; saved once as `level:<n>`). Badges in
`apps/web/src/lib/badges.ts`. The Profile page (`/profile`) shows level, XP, every level's
unlocks, badges, the aircraft type collection, stats and the logbook.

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
"Incoming" list with countdowns on the Radar page, and a header bell with on/off + minimum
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

### Ride Along (immersive 3D)
`/ride/:hex` (full screen, `apps/web/src/ride/`): follows one live plane in 3D. Esri World
Imagery (no 3D terrain: the free elevation tiles had spike artifacts), NASA Black Marble city
lights faded in after dark, MapLibre sky colored by the real sun position (SunCalc), and a
screen-space haze pass that thickens with the air between camera and ground (MapLibre only fogs
terrain). A procedural three.js airliner (`planeModel.ts`: lofted fuselage, airfoil wings with
sweep/dihedral, nacelles, a painted livery texture from `liveries.ts` with the airline name,
lit cabin windows and tail logo light at night) is drawn by a MapLibre custom layer that shares
the map camera and depth (`planeLayer.ts`), with sky reflections, banking from turn rate, pitch
from climb rate, soft contrails above 26,000 ft, and nav/strobe/beacon lights.
`FlightTracker` dead-reckons between 5 s polls and blends corrections (no snapping). Cameras:
chase (drag/scroll), window seat (cabin frame, wider lens, over the wing), orbit, and from the
ground at your spot (horizon kept in frame, a reticle marks the plane, model scaled up when far).
A Daylight toggle shows the flight in afternoon light. Glass-cockpit HUD (speed/altitude tapes, heading ribbon, route bar),
Wikipedia landmark narration via `GET /api/landmarks` (cached per ~2 km cell for 7 days,
ranked by article length), and a synthesized Web Audio engine. Boarding-card intro with a
GSAP camera swoop; camera cuts dip to black. Render loop is rAF only and pauses when hidden.

### Plane details
Selecting a plane shows `GET /api/aircraft/:hex`: route with airport names and % flown (only
when the route is confirmed: plane airborne, within 8% + 40 km of the direct route, and its
track within 40° of the bearing to the destination; unconfirmed routes are never shown), a ~30 min track (collector keeps
`trail:{hex}` lists in Redis), an altitude chart, and sighting history from `sightings`.

### Home location
- Home comes from browser geolocation (`watchPosition`; only moves of 1 km or more update it, so
  the map never jumps). It's stored rounded to ~1 km (`users.home_lat/home_lon`) and cached in
  the browser. The scope and map center on it; it's the one "you" marker on the map.
- No preset spots and no made-up fallback: if permission is denied, the app says so and offers
  "Use my location" again or picking home on the map. A home picked on the map can change once
  per 12 h (`HOME_CHANGE_COOLDOWN_MS`); GPS can update it any time. Catches from a hand-picked
  home are flagged `isRemote`.
- Panning the map never changes home; "My location" brings the map back.

### Catching: lock, then the catch roll
- Each plane has one of three lock games, picked from its hex (`gameFor` in `apps/web/src/games/`),
  so a plane always plays the same game; the target card names it. All end the same way: lock on
  (then the catch roll) or three misses (it gets away). Rarer planes make each a little harder:
  - Radar lock: tap when the sweep is in the coral zone (below).
  - Tune in: drag the needle (or hold ← →) into a drifting coral band until the lock meter fills; the
    waveform clears as you get close. A miss: the meter drains to empty, or 12 s runs out. Band
    17% of the dial (common) down to 10% (legendary); it drains faster than it fills.
  - Waypoints: tap numbered points in order before the timer ends; they drift on epic+. A wrong tap
    or running out of time is a miss (time-out deals a new set).
  `/practice` (from the profile menu) plays all three at any rarity; nothing is saved.
  (Squawk, a memory game, was tried and dropped.)
- Radar lock difficulty is gentle and rises a little with rarity (common/uncommon 1 lock, rare and
  epic 2, legendary 3; slightly narrower and drifting targets for epic+), see `radarLock.ts`.
- After a lock the server rolls the catch (`catchChance` in shared): common 95%, uncommon 85%, rare
  70%, epic 55%, legendary 45%, +15 points for a clean lock (cap 97%). One roll per plane:
  if it fails, the plane breaks free and gets away (Redis `escaped:*`, 30 min), so it's off limits
  until it leaves your zones and comes back. No second tries.
- The roll is shown, not hidden: the plane is reeled in to the middle of the scope (a line pulls it,
  it fights back harder the rarer it is), and a ring around it shows the real odds as a coral arc.
  A marker spins until the server answers, then slows and stops inside the arc (caught: burst,
  rising XP, "Caught!" stamp) or in the gap (the line snaps and it flies off the scope: "Got away"). The animation only
  displays the server's result (`landingAngle` in `radarLock.ts`).
- While a catch is open, the Radar page pins that plane as the target so a rarer arrival can't
  close the game mid-roll.

### Rare-plane alerts
Forecast per zone with `etaIntoCircle`: the countdown is the time until the plane enters your zone
("In your zone now" once inside). The bell's badge counts alerts you haven't seen; opening it clears it.

### Live coverage areas
- The collector always watches the home region (250 nm around STL). Each pilot's home falls in a
  coverage area: the home region or an existing area if its center is within 150 km, otherwise a
  new 250 nm area centered near the home (rounded to 0.25°) is created (`coverage_areas`).
- The collector polls every area used in the last 7 days, ~1.1 s apart (adsb.fi's limit), and
  merges the planes. Sightings (and so rarity) only record the home region.
- Zones must fit inside your coverage area. If you move and a zone ends up outside your new area,
  it stops catching (and alerting) and is flagged "Outside your coverage, move it" until you move
  it. Fairness airport data covers airline airports worldwide.

### Detection zones (catching rules)
A plane is catchable only inside one of your **active** zones (15 km circles). The server checks
this on every catch (`POST /api/catches`), so a client can't fake a location.
- Level → zones (levels 1–12): 1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7. Level → reach (max distance
  from home to a zone's center): 30, 60, 100, 150, 200, 275, 350, 380, 410, 440, 440, 440 km. Every
  level up to 11 adds a zone or reach; no XP total gets less than the original 8 levels gave. Levels for zones use server-verified XP.
- The first zone is placed on your home when it's first set and is active at once. New or moved
  zones activate after 5 minutes (`ZONE_SETTLE_MS`), so zones can't chase planes.
- Overlap with your own zones: XP × (1 − overlap share); more than 40% is refused. A plane in
  several zones counts once, at the best zone's factor.
- Edit on the map (Zones panel): place, move, remove; settling zones are dashed, overlaps stack
  darker, and a proposed placement is drawn in its fairness color with the reach ring.

### Geographic fairness (`apps/api/src/fairness/`)
Every placement gets a rating (low / moderate / high penalty, or not allowed), an XP multiplier
and reasons, each tagged with where it comes from:
- **Verified** (OurAirports, public domain; `npm run airports:build -w @tw/api` builds
  `airports.json` from `data/ourairports/*.csv`): airports with airline service near coverage and
  their runway ends. Zone centers within 5 km (large) / 3 km (medium) of a runway are refused.
- **Estimated**: approach/departure corridors along each runway's extended centerline, sized by the
  airport's measured traffic (average planes below 10,000 ft within 20 km): 18 km + 10 km × √traffic,
  up to 50 km, far half-width 3–8 km (e.g. ORD 50 km, STL ~32 km, small airports 18 km); a default by
  size until measured. Weighted 1 at the runway fading to 0.5 at the far end (parallel runways grouped). Corridor km inside the zone lower the multiplier for planes below
  10,000 ft only (`lowMultiplier`), since those are the ones flying approaches and departures.
- **Measured**: the collector counts airborne airliners per 0.05° cell every poll
  (`traffic_cells`, seeded from Redis trails on first run). Expected planes in the zone vs. the
  average spot in coverage → factor (ratio^−½, 0.45–1.25): busy areas pay less, quiet areas up to
  +25%. Not scored until 15 minutes of data exist.
- Map layers (toggle): protection zones, corridors, traffic heatmap
  (`GET /api/fairness/zones`, `GET /api/fairness/density`).

### Hangar (`/hangar`)
One page for you and your planes (`/profile` redirects here, keeping its `#section`). Always on
top: photo (upload, cropped to a 128 px JPEG in the browser and stored in `users.avatar`, or a
plane-themed default), name, level and rank, XP with a bar to the next level, and the next unlock
in words ("97 more XP to level 2, which unlocks zone 2 and zones up to 60 km from home").
Tabs, selected by URL hash: Overview (figures, zones/badges/collection shortcuts with their state,
recent catches), Progression (`#progression`: every level with what it unlocks and the exact XP
still needed), Boosts (`#boosts`: each boost, how many you hold, when to use it, a Use button,
how to earn more, and the bonuses running today), Badges (earned first, then what each one takes), Collection, Stats (XP chart,
metrics, records, logbook) and Settings (name, home, rare-plane alerts). Old anchors map over
(`#unlocks` to Progression; `#progress`, `#records`, `#logbook` to Stats).

Header: your photo in the XP ring opens a menu (keyboard: arrows, Escape) with your level, XP to
the next unlock, and links to each tab, the zones panel on the map, and the leaderboard.

### States, help and feedback
- One way to show whether something works (`StateTag`): Active, Pending, Inactive, Locked,
  Available, always an icon plus words, never color alone. Locked things always say what unlocks
  them ("Unlocks at level 3 (Private Pilot): earn 297 more XP").
- Zones panel lists every slot: your zones (active / pending with countdown / inactive outside
  coverage), empty slots you can place, and locked slots with their level and XP.
- Info tips (`InfoTip`, text in `lib/help.ts`, numbers read from the shared constants) explain zones,
  settling, overlap, fairness, catching, XP and levels, coverage and alerts where they come up.
- Feedback: toasts for zone placed/moved (active or pending), a zone turning active, home set, and
  level up with what it unlocked (`lib/milestones.tsx`).
- Map status strip: zones active, catchable now (opens the list; catchable planes get a coral ring
  on the map) and the next unlock. Radar page: the same zone status line.

### Goals: sets, boosts and events (`packages/shared/src/goals.ts`, `apps/api/src/routes/goals.ts`)
Longer goals on top of catching. Rules are shared; everything that changes XP or odds is decided by
the server.
- **Collection sets** (10): groups of types or airlines (A320 family, 737 generations, regional jets,
  the big four, low-cost carriers, cargo haulers, Boeing and Airbus twin-aisles, five foreign
  airlines, queens of the sky). Completing one pays bonus XP and a boost, once.
- **Boosts** (held in `pilot_boosts`, running ones in Redis with a 30 min TTL): Lure (+15 points
  catch chance), Tailwind (×1.5 XP), Quick settle (pending zones start now). Earned from sets, every
  3 days in a row with a catch, and a welcome kit (Lure + Tailwind) on the first catch.
  Timed boosts don't stack.
- **Events**: rush hour (one hour a day between 8 am and 9 pm local solar time, picked by date hash,
  ×1.5), set of the week (×1.5 for its planes, rotates Monday 00:00 UTC), bounties (legendary planes
  in your coverage, ×2). Bonuses multiply, capped at ×3. The client shows the same numbers with
  `xpBonuses`; the server applies them after capping the claimed base XP.
- Each reward is saved once in `pilot_awards` (`set:<id>`, `streak:<date>`,
  `welcome`), and its XP is added to that catch's `xp_earned`, so levels and the leaderboard agree.
- API: `GET /pilots/:id/progress`, `POST /boosts/activate`, `GET /events/bounties`; `POST /catches`
  now returns `bonuses` and `awards`.
- UI: one "right now" line at the top of the Radar page, shown only when something is on: rush
  hour, or a bounty that's in or heading into your zones. Boosts are used in Hangar → Boosts; the
  ones running show beside the scope ("Lure on, 23 min left").
  Bonus lines on the target card and in the catch game, rewards in the catch result and as toasts,
  a rush-hour toast. Profile → Collection has two views: Aircraft types (a tile per type: photo,
  name, how many caught) and Sets (progress pips, members ticked, reward, set of the week first).
- Type mastery was tried and dropped: too many overlapping ideas in the collection.

### Radar and target, linked
The selected plane gets its callsign tag on the scope; the target card opens with the same tag,
a bearing arrow and "N km NW of you". On desktop a dashed leader line joins the two tags and follows
the plane (`TargetLink`).

### Page tours (first-visit onboarding)
No permanent instruction blocks: each page explains itself once, with a walkthrough over the real
interface (`lib/tour.tsx`, `components/TourOverlay.tsx`, steps in `lib/tours.ts`). Tours: Radar
(location, scope, zones, catching, incoming, level ring, alerts, help), Map (live sky, zones,
catchable now, next unlock, my location, layers), Profile, Progression, Settings and Leaderboard.
- A page registers its tour with `usePageTour`; elements are marked `data-tour="…"`. A step whose
  element isn't on the page is skipped; late-rendering elements join as they appear.
- The rest of the screen dims, a coral-framed spotlight follows the element (scrolling it into
  view), and a small pop-up sits beside it without covering it, kept on screen on desktop and
  mobile. Step N of M with a progress bar, Back / Next / Done, Skip tutorial; arrow keys and Escape.
  Clicks outside the spotlight are blocked; a step can let clicks through (map Layers). Toasts wait
  while a tour runs.
- Finishing or skipping is saved per page in this browser (`tailwind.tours.v1`), so a tour starts
  by itself only on the first visit. The header's ? button replays the current page's tour;
  Settings can show all of them again.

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
Light pastel "clear sky" theme. Background `#F3F6FC`, deep indigo ink `#1E2A4A`, hairline rules
`#DCE3F5`, soft coral `#FF8E72` as the one action color (Catch, catch ring, XP progress). Each rarity
has pastel / solid / ink steps; the solid steps (common neutral, uncommon `#1BAF7A`, rare
`#2A78D6`, epic `#E87BA4`, legendary `#EDA100`) pass the dataviz skill's validate_palette.js in
light mode (contrast WARN, so charts always carry text labels). Rarity shows as a small square in
the solid color plus the name in the ink step (no chips).

Type: Barlow (text) and Barlow Semi Condensed (headings, numbers, airport codes, callsigns), a
family drawn from highway signage that suits flight data. Structure comes from type, spacing and
thin rules, not boxes: page sections and list rows sit directly on the background; only layers
that float (map panel, popovers, toasts, the catch dialog) get a white surface and `shadow-float`.
Motion only where it means something (radar sweep, in-range pulse, the XP bar filling, opening and
closing things); no page or list entrance animations.

Buttons: one `Button` / `Segmented` component (`apps/web/src/components/Button.tsx`): flat
variants primary (coral) / secondary (white, outlined) / dark / ghost, sizes 32 / 40 / 48 px,
hover / pressed / focus / disabled / loading states. `Segmented` and the main navigation share one
selection style: plain labels, the selected one in ink with a short rule under it. Icons only where
they help (Catch, Ride along, mobile tabs). Actions use `Button`; a raw `<button>` is only for
text-link style controls and compound rows (status items, list rows, info tips).
Navigation (since Home Sky step 6): Sky, Report, Map, Spotter, Play, as text tabs after the wordmark on desktop and as icon
plus label in a bottom tab bar on mobile. Radar page:
radar with sweep + pulsing in-range planes beside the target (photo, route as large airport codes,
Catch button), incoming rare planes, and Nearby traffic as one
departures-board table (airborne only): "In your zones" with Catch buttons first, then "Outside your
zones"; the same columns throughout (flight, aircraft and route, altitude, distance, action), the
current target highlighted. The data freshness reads "Sky as of 3:08:08 PM" with a hairline that
fills until the next 10 s update. Scrolling is smoothed with Lenis (wheel and trackpad; touch stays
native) and sections and rows fade up as they come into view; both are off under reduced motion.
Plane gliding runs inside the scope component so only the scope re-renders each second.
Planes you caught today are marked the same way everywhere: faded with a green tick on the scope
and the map (and listed in the map legend), a green "Caught today" tag in the traffic list, map
panel and incoming list, and a badge on the card photo. They don't count as catchable, so they
leave the "catchable" counts, the flip queue and the map's coral rings.
The leader line from the scope to the card shows for a moment after you pick a plane, and while
you hover the scope or the card; otherwise it's hidden so it doesn't cross the scope.
The scope fits every zone you've placed ("All zones (150 km)"), with "Close up (60 km)" to zoom in;
zones are numbered. The live fetch follows the range; the traffic list stays within 60 km plus
anything in your zones. Flipping targets: the card header lists the planes in your zones as
callsign tags (click one), or swipe the photo, or press ← →. The photo wipes in from the side you
flipped towards and the details slide after it; on the scope a lock-on ring sweeps from the old
plane to the new one and the selection pops in.

## 2. Pages

| Route | Purpose |
|---|---|
| `/` Sky | Home (Home Sky, section 7): what's over your home now, today, recent passes |
| `/radar` | The game's radar: catchable planes, scope, Catch button (was `/`) |
| `/map` | Live map (MapLibre), planes colored by rarity tier |
| `/aircraft/:hex` | Photo, type, airline, route, rarity, local frequency, your catches |
| `/hangar` | Level and XP, next unlock; tabs: overview, progression, boosts, badges, collection, stats, settings |
| `/practice` | Play the catch minigames at any rarity, nothing saved |
| `/leaderboard` | Weekly / all-time ranking, pilot name |
| `/report` | Daily Sky Report |
| `/settings` | Home location, alert prefs, remote mode |

---

## 3. Architecture

```
adsb.fi / adsb.lol ──► collector (every 10s) ──► Redis (live snapshot) ──► API WebSocket ──► React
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
  collector/   Node worker: polls adsb.fi (adsb.lol fallback), writes Redis + Postgres, runs jobs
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

### Leaderboard
Last 7 days or all time. A podium for the top three (photos, first in the middle with a crown;
empty steps invite a friend), a line on where you stand ("You're 2nd. 38 XP more passes Alex."),
then every pilot: photo, overall level and rank, catches, aircraft types, best catch with its
rarity, and an XP bar against the leader. Beside it, the period's records: rarest catch, biggest
single catch, most catches, most types. `GET /leaderboard` returns all of this (`above`, `records`).

### Location
"My location" (map, Radar) asks the device for a fresh position every time: a quick network fix,
then high accuracy if that fails, and flies there; a "you are here" dot shows the live position.
When it can't, it says why and what to do: blocked permission, Windows location services off,
timeout, or a plain http page (browsers only share location over https; use the share link).

### Playing with friends
Everything runs on one laptop. `npm run share` (`apps/api/scripts/share.ts`) checks the app is up,
starts a Cloudflare quick tunnel to it, and stores the public link in Redis (`share:url`, removed
on exit); `GET /api/share` returns it. "Invite friends" (profile menu and Leaderboard) shows the
link with Copy, Share and a QR code, or how to start sharing when it's off; opened through the
tunnel, it shows that page's own address. Vite allows `.trycloudflare.com` hosts. A new pilot's
first screen asks for a pilot name before location.

### Plane photos
Planespotters, looked up by the collector one at a time. Airframes someone is viewing go first: the
API pushes unchecked hexes onto Redis `photo:priority` (once per 10 min each). No photo under the
transponder code: try the registration. "No photo" results are rechecked after 14 days. Until an
airframe has its own photo, the API lends one of the same type (and airline when possible), marked
`similar`; the card says "Similar plane".

### External APIs
| Data | Source | Notes |
|---|---|---|
| Live positions | `https://opendata.adsb.fi/api/v2/lat/{lat}/lon/{lon}/dist/{nm}` (primary) | Free, no key, ~1 req/s. readsb JSON under `aircraft`: hex, callsign, reg (`r`), type (`t`) |
| Live positions | `https://api.adsb.lol/v2/point/{lat}/{lon}/{radiusNm}` (fallback) | Free, no key, but **500 requests/day** per IP; same format under `ac`. A source that errors or rate-limits is skipped until its cool-down (`x-ratelimit-reset`) ends |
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

---

## 7. Next: Home Sky (approved 2026-11-16; steps 1–7 built)

> **Know your sky.** See every plane over your home, when it gets busy, what changed, and how to
> be heard.

Why: the game is too close to Skycards. Research in `wiki/strategy/product-directions.md` found
an open gap between one-click noise-complaint buttons (Airnoise) and airport-side portals
(WebTrak): nothing helps a resident *understand and document* what flies over their home. Most of
Tailwind's parts (live feed, home location, radar, map, rarity, alerts) carry over.

### What it does
1. **Overhead now:** the plane over you right now, and the last few that passed, in plain words
   ("Southwest 737, 3,200 ft, 0.6 km away, landing at STL").
2. **Your sky report:** for a day, week or month: passes by hour, night passes (22:00–07:00), the
   lowest passes, the most common types and airlines, busiest hour.
3. **What changed:** compare two periods (for example the last 2 weeks against the 4 weeks before)
   and flag real changes: more passes, lower passes, new hours, a new direction. Runway direction
   flips with the wind, so changes are shown split by direction and only flagged when they last.
4. **A report you can send:** a printable page with the numbers, the method and the data source,
   to send to the airport's noise office or an elected official. Tailwind never files complaints
   for you (the FAA ignores automated ones).
5. **Display mode:** full-screen "what's overhead" for a spare tablet or TV, screen kept awake.
6. **Spotter mode:** alert rules ("any 747", "any Lufthansa", "anything Rare or better") using the
   existing rarity engine and in-app alerts.

Catching, XP, levels and the Hangar stay, but become an optional "Play" section.

### Data: the overflight log (new)
Today `sightings` keeps one row per plane per day, measured to the region center, so it can't
answer "what flew over *my* home". New table `overflights`, written by the collector:

| Column | Meaning |
|---|---|
| `cell` | Home cell: home lat/lon rounded to 0.01° (~1 km). Shared by everyone in that cell; never an address |
| `hex`, `callsign`, `airline_icao`, `type_code` | The plane |
| `started_at`, `ended_at` | First and last poll it was within range |
| `closest_m` | Closest horizontal distance to the cell center |
| `alt_at_closest_ft` | Altitude at that point (the number that matters for noise) |
| `track_deg` | Heading at that point (gives runway direction) |

- **Range:** a pass is recorded when a plane comes within 5 km of a cell; reports call ≤2 km
  "overhead" and 2–5 km "nearby". (Defaults, set in `packages/shared`.)
- **One row per pass:** the open pass for each cell+plane lives in Redis
  (`pass:{cell}:{hex}`, 10 min TTL); when it expires, the next sighting starts a new row.
- **Which cells:** every pilot's home cell (reloaded each minute). Homes already sit inside
  watched coverage areas, so this adds **no extra API requests**, only maths on each poll.
- **Keep for 13 months** so a year-on-year comparison works; prune older rows nightly.
- **Airliners only, for now:** the collector keeps only airliners (callsign with an airline
  code), so helicopters and private planes aren't logged yet. Residents care about those too;
  widening the filter is a later step.
- Code: `apps/collector/src/sky.ts` (logging and prune), `packages/shared/src/sky.ts` (ranges, cell
  helper). The collector log line shows how many planes were near homes each poll.
- No loudness or decibel claims: the app reports distance, altitude and aircraft type, and says so.

### Data source
adsb.fi (today's primary) is "personal, non-commercial use only". For anything beyond a class
project, make **adsb.lol primary** (ODbL, free API key, paid tiers from €20/month) and adsb.fi
the fallback, and credit both in the footer. This needs an adsb.lol key that you create.

### Pages
| Route | Purpose |
|---|---|
| `/` Sky (`/sky` redirects here) | Overhead now, the last passes, today's count by hour, mini radar |
| `/sky/report` | Day / week / 30-day report with earlier/later; hour chart (overhead vs nearby, night shaded, table view), by-day table, lowest passes, top types and airlines, method note. Period in the URL (`?period=week&end=YYYY-MM-DD`). "Print or save as PDF": paper adds period, area and date, an exact hourly table, long by-day tables in 2–3 columns, and hides app chrome; any period fits 2 pages. Days before logging began are left out (unknown, not zero) |
| `/sky/changes` | Before/after comparison and flagged changes |
| `/display` | Full-screen overhead display, no app chrome: clock, the plane overhead in large type, a compass showing where to look, today's counts. Keeps the screen on (Screen Wake Lock, re-requested when the tab returns; says so when the browser refuses). Controls and cursor fade after 4 s idle; dark theme from 10 pm to 7 am. Opened from "Display mode" on the Sky page |
| `/spotter` | Alert rules (type code or its start like B74, airline, rarity, registration; 25/50/100/200 km from home; up to 20) and planes matching now, with a forecast of when they pass within 5 km. Matches pop up anywhere in the app while it's open (more than 2 at once become one summary); no push |
| `/map`, `/aircraft/:hex` | Kept as they are |
| Play: `/radar`, `/hangar`, `/leaderboard`, `/practice` | The game, optional. A "Play" tab row under the header links the four pages |

### API (new)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/sky/now` | Plane overhead now plus the last 10 passes for your cell |
| GET | `/api/sky/report?pilotId&from&to` | Local dates, inclusive, up to 93 days: totals (overhead, night, lowest and median overhead altitude), by hour, by day, 10 lowest overhead passes, top types and airlines, and when logging began |
| GET | `/api/sky/changes?before=from,to&after=from,to` | Two periods compared, with flags |
| GET | `/api/spotter?pilotId` | Your rules (with labels) and live planes matching them near home |
| POST / DELETE | `/api/spotter/rules`, `/api/spotter/rules/:id` | Add (same rule again updates its distance) or remove a rule |
| GET | `/api/spotter/airlines` | Airlines seen in the region, for the rule picker |

### Build order
Step 1 ships first because change detection needs weeks of history.

| # | Step | Size | Done when |
|---|---|---|---|
| 1 ✅ | `overflights` table + collector pass logging + nightly prune | M | After an hour of polling, rows for a test home match planes seen passing on the map |
| 2 ✅ | `/api/sky/now` + Sky page (overhead now, recent passes) | M | A plane flying over the test home shows within one poll |
| 3 ✅ | `/api/sky/report` + report page (hour chart, night count, lowest) | M | Totals match a hand-run SQL count for the same day |
| 4 ✅ | Printable report (print stylesheet, method and source notes) | S | Prints to a clean 1–2 page PDF from the browser |
| 5 ✅ | Display mode (`/display`, Wake Lock) | S | Runs on a phone for 30 min without the screen sleeping |
| 6 ✅ | Navigation: Sky first, game under "Play"; rewrite page tours | S | New visitor lands on Sky; the game is one click away |
| 7 ✅ | Spotter rules + matches through the existing alert toasts | M | A rule for a common type fires within one poll |
| 8 | Change detection (`/api/sky/changes` + page) | M | Fake data with a shifted path is flagged; normal days are not |
| 9 | adsb.lol primary with key, attribution footer | S | Collector logs adsb.lol as source; footer credits both |

### Not in scope
Decibel estimates, automatic complaint filing, web push (stays out, as before), paid plans.
