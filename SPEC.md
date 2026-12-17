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
2. Tap a plane → photo, airline, type, rarity tier, "you've caught this N×".
3. Tap **Catch** → earn XP, fill in your Collection ("Dex"), unlock badges.
4. Get alerted when a rare plane will pass near you soon.
5. Read the daily **Sky Report** for your region.

### Catching: radar lock mini-game
Tapping Catch opens a radar (`apps/web/src/components/RadarLock.tsx`, animated with GSAP). The game is
held at the top of the app (`lib/catchHost.tsx`), not inside the row or card that started it, so the
catch animation always plays to the end even when that row goes away (2026-12-12).
Tap / click / Space while the sweep line is inside the magenta zone around the plane.
Phones (2026-12-14, the user: "you like accidentally select text when doing different games"): the
catch dialog, the Practice game box and the welcome's game are a `.game-surface` (`lib/gameTouch.ts`):
no text selection, long-press callout or menu, tap flash or double-tap zoom, and the game area itself
never scrolls the page. A press that starts in a game clears any selection and turns selection off on
the whole page until the finger lifts, so dragging off the edge selects nothing.
A Space or Enter held when any game ends can't press anything (`lib/gameKeys.ts`, 2026-12-14, the
user: winning while holding Space reopened the catch, already caught): each game stops listening as it
ends, and the held key's repeats and release used to land on the focused Catch button behind the
dialog. Keys pressed during play are now swallowed until let go, in catches and Practice.
Every way to lock counts the moment it's pressed: the scope and the **Lock on** button on pointer
down, Space/Enter on key down (held keys don't repeat). The button used to lock on click, which fires
when you let go, 80–150 ms after the press on a window only 75–150 ms wide, so good taps came out
"Late" (fixed 2026-12-14, the user: "i feel like the radar lock doesnt work").
Difficulty by tier lives in `apps/web/src/lib/radarLock.ts`:

| Tier | Locks needed | Sweep (s/rev) | Zone width | Zone drift |
|---|---|---|---|---|
| Common | 1 | 1.52 | 35° | none |
| Uncommon | 2 | 1.45 | 33° | none |
| Rare | 2 | 1.35 | 29° | ±6° |
| Epic | 3 | 1.25 | 25° | ±10° |
| Legendary | 3 | 1.17 | 23° | ±14° |

After each lock the sweep reverses and gets 6% faster. 3 misses = "Lost contact": the plane
flies off the scope and **escapes**. An escaped plane can't be tried again until it has left your
15 km zone and come back (`apps/web/src/lib/escapes.ts`, per browser; cleared after 3 h). Zero
misses = ×1.5 XP no-miss bonus. After a catch the dialog is just the scope ("Caught!" and the XP) and a
Done button; the game's instructions hide, and a line shows only if the catch failed to save.
Opening a catch dims the page to dark navy (blurred). The catch moment (picked 2026-12-12, radar ping
+ contrail XP; it replaced the lock-on tunnel and the spark burst): pings in the plane's rarity colour
ripple out from the scope across the dark room and the dialog gives one heartbeat; then the plane
loops round the scope drawing a contrail in its rarity colour (a new random ribbon every catch since
2026-12-12: it spirals out, sweeps 320–540° either way with a gentle wobble, and spirals home) and lands in the middle, where the XP
pops up and counts up, and the "Caught!" stamp lands. Bigger planes get a grander catch (2026-12-12),
graded 0 to 1 by wingspan from `TYPE_SPECS` (regional jet ~70 ft = 0, A380 262 ft = 1, unknown 0.3):
2 to 5 pings that glow brighter, a flash of the rarity colour over the room and a shake for the big
ones, a wider loop, a thicker contrail, a bigger plane and XP, and a harder thump.
Catch sounds (2026-12-12, `lib/catchSound.ts`, synthesized with Web Audio, no files), each on its beat:
a snap as the brackets close, a sonar ping per ring (deeper for bigger planes, with an echo), a whoosh
that follows the plane round its loop and pans with it (plus a jet rumble for big planes), ticks rising
as the XP counts up, and a thump with a chime when "Caught!" lands (2 to 6 notes by rarity, a sparkle
for legendary). On by default; a speaker button in the catch window and a Settings switch turn them
off (`tailwind.sound.v1`). With reduced motion only the chime plays.
Game sounds (2026-12-12, the user: "can the games also have sounds with their respective
animations"; `lib/gameSound.ts`, same engine and the same switch, now called "Sounds"): every game
has its own sounds on its own moments (pops, beeps, thuds, whooshes, and loops like an engine or a
pump while you hold), and all share a low "bwomp" on a miss and three rising notes on the win
(played by a wrapper in `games/all.ts`, so a game only adds its own). Radar locks ring higher each
time. Loops are silent at idle and only sound while you're doing something (holding, steering,
a gust, a filling meter); the constant belt hums were dropped after the user heard "a continuous
sound", and the engine is a soft rush of air over a low sine rather than a sawtooth ("the buzzing
sound ... its not pleasant"); `stopAllLoops` runs when any game unmounts or the tab is hidden.
Vibration (2026-12-13, the user: "add vibrations for the games and catching that are satisfying";
`lib/haptics.ts`, its own Settings switch, works with sound off): the game one-shots buzz with them
(tap 8 ms, good move 14–24 ms, thud by weight, miss two dull knocks, win a rising roll; beeps and
whooshes don't), and the catch screen has a snap then one pulse per sonar ring, and a heavy
"Caught!" thump with a flutter that's longer for rarer planes. Pulses closer than 35 ms are
dropped so fast taps don't rattle. Android uses the Vibration API; iPhone Safari has none, so on
iOS 18+ a hidden `switch` checkbox gives a light tick per pulse. iOS allows that only while handling
a tap, and for touch that's when the finger lifts, while most games react on touch-down, so on
iPhone a tick waits for the next pointerup/touchend/click (within 700 ms) and plays then (fixed
2026-12-13: "the vibration doesnt work on my iphone"). Needs System Haptics on in iOS Settings.
iOS 26.5 then blocked the programmatic `label.click()` tick altogether ("Still nothing"); only a
real tap on a label wired to a switch still ticks. So every game, and the catch radar, sits inside
`HapticArea`: on iPhone a `display: contents` label for one hidden full-size switch
(`#tw-haptic-switch`: fixed, opacity 0, no pointer events). A tick asked for during a tap there
waits for that tap's click; the label lets the click flip the switch if one was asked for and
cancels it otherwise. One light tick per tap, no patterns, nothing outside taps (the "Caught!"
thump and the lock pulses are Android only, or older iOS). Taps on buttons inside a game don't
reach the label. While reeling in,
nothing shows under the scope; "Lost contact" leaves one retry line and Done.
While playing, it's the plane, one how-to line under its name, the game, then the XP on offer
and the misses on one row; the line under that is only for feedback (misses, locks, reeling).

### Fair-catch rules (airports)
Living next to an airport would mean endless easy catches, so (`packages/shared/src/progression.ts`):
- Planes on the ground can't be caught (API sets `catchable: false`).
- Below 3,000 ft (taking off / landing): ×0.5 XP.
- Same airline + type caught again the same day: ×0.5 for the 2nd, ×0.25 for the 3rd+.

### Progression
30 levels by total XP (`RANKS` in progression.ts; 2026-12-14, the user: "ive played for like a few
days and im already almost at tailwind legend" and "30 levels is good, but i also want to get things
at different levels that would make the game more interesting"). It replaced a 12-level ladder (Cadet
to Tailwind Legend at 22,000); every old threshold is still a boundary, so nobody loses zones or
reach. Plane Spotter 0, Ramp Rookie 100, Student Pilot 300, First Solo 500, Private Pilot 700, Night
Rated 1,000, Instrument Rated 1,400, Multi-Engine 1,800, Commercial Pilot 2,300, Flight Instructor
2,900, Bush Pilot 3,600, Regional First Officer 4,500, Regional Captain 5,500, First Officer 6,700,
Senior First Officer 8,000, Captain 9,600, Senior Captain 11,500, Widebody Captain 13,600, Long-Haul
Captain 16,000, Check Captain 19,000, Chief Pilot 22,000, Test Pilot 26,000, Airshow Pilot 31,000,
Record Breaker 37,000, Flying Ace 44,000, Ace of Aces 52,000, Sky Master 62,000, Stratosphere 75,000,
Living Legend 95,000, Tailwind Legend 120,000.
Every level unlocks something (`unlocksAt` in `packages/shared/src/levels.ts`, shown on the level-up
screen and as tags on the level ladder):
- Zones (`ZONES_BY_LEVEL`): 1, 2, 3 at level 3, then one more at 7, 11, 15, 19, 23, 27 and 30 (10).
- Reach (`REACH_BY_LEVEL_KM`): 30 km rising to 440 km at level 17.
- Daily challenge (server-paid): +25% XP from level 10, +50% from 24; a reroll once a day from 18;
  a second challenge every day from 29.
- Radar skins (`lib/radarSkin.ts`): Amber (12), Night vision (20), Blueprint (26), picked under Radar
  in Settings (kept on the device; one above your level falls back to Classic). Only the Radar
  page's scope changes, not the catch games. All in the app's own colours (2026-12-16): Amber is the
  white card with gold rings and sweep (navy with gold lines in the dark theme), Night vision is dark
  jade, Blueprint the ink navy. Classic and Amber have a dark-theme version.
- Wings by your name on the leaderboard (`components/RankWings.tsx`), seen by friends: bronze (14),
  silver (22), gold (30), from the level the board already sends.
- Card edges on your plane cards (main card and Hangar): silver (6), gold (13), prism (21), full
  shine on every card (28), black and gold Legend cards (30). Card backs: logbook page (16), black
  and gold (25), in place of the blueprint.
Nothing changes how catching works: an extra miss, a wobble shield and faster rooting for moved
zones were tried and taken out the same day (the user: "the moved zones is there for a reason").
- Shoulder boards: stripes up to 4 (Captain, 16), then silver stars; gold stripes and stars from
  Flying Ace (25); Tailwind Legend wears a black board.
Where to see it all (2026-12-14, the user: "can you figure out a way where i can see what each
level unlocks somewhere in the game"): the Ranks page (`/ranks`, `pages/RanksPage.tsx`), linked as
"Ranks and unlocks" from the profile menu and under the Hangar's pilot card. It's the level ladder
(`RankClimb`): each rank with its unlock tags, opening on your next rank; tap a rank for what's new
at it and everything you'd have there. The profile menu's foot names the next rank that unlocks
something ("Test Pilot in 851 XP: silver wings"), and the pilot card's back shows your rank and the
next six with their tags.
Reaching a level opens the level-up screen (`components/LevelUpScreen.tsx`, 2026-12-11, the user:
"more exciting, like a minigame screen"; it replaced a toast): it waits until any catch screen has
closed, then shows your old shoulder board; you tap "Pin it on" and the new one punches in with a
burst and a shake, the level number rolls over, and the rank and what it unlocked drop in, with
"Place a zone" when a zone was unlocked. The last level seen stays in `tailwind.lastLevel.v2` (v2 since the
30-level renumbering, so it isn't shown as a level-up), so nobody gets a stale one after a deploy. In dev, `?levelup=1-2` shows it.
Level-up sounds (2026-12-13, the user: "add sound animations for reaching a new level",
`levelUpSounds` in `lib/catchSound.ts`): a two-note call as the screen appears; pinning the stripe on
plays a thump and metal clink, confetti crackle, ticks as the number rolls and a bell as it lands, a
brass ta-da with the title, and a rising pluck per unlock. Higher levels add sparkle, then drums and a
cymbal; the top rank adds a choir.
Badges in
`apps/web/src/lib/badges.ts`. The Profile page (`/profile`) shows level, XP, every level's
unlocks, badges, the aircraft type collection, stats and the logbook.

### Daily challenge (top of the profile menu)
Decided 2026-12-12 (the user picked the header placement from an options page, and wanted it
"random for each person playing"). One small goal a day per pilot (`packages/shared/src/challenge.ts`):
11 goals like "Catch 5 Airbus planes", "Catch 6 different plane types", "Catch 2 widebodies", worth
+150 to +280 XP (made harder 2026-12-17, the user: "the daily challenges are too easy": about twice
the old targets, which were "Catch 2 Airbus planes" etc. for +60 to +150; same goals in the same
order, so each pilot's pick for a day stays the same). Which one is an FNV hash of pilot id + local date, so everyone gets a different one
and reloading never rerolls it. Every goal is checked only against stored catch fields (type,
airline, rarity), so the server verifies it: after each `POST /api/catches` it counts today's
catches (`REGION_TZ` day) and, the moment the goal is met, records a `challenge_completions` row
(one per pilot per day, so it pays once) and adds the bonus to `users.xp`. "Today" is the pilot's
own day: the browser sends its time zone when it registers (`users.time_zone`, 2026-12-13), and
the challenge and the one-catch-per-plane-a-day rule turn over at their own midnight (the region's
`REGION_TZ` if unknown). Leaderboard XP for a
period is its catches plus the challenge bonuses finished in it. The catch response carries the
challenge, and the catch that finished it stamps "DAILY +N XP" in the scope (see the catch screen).
- The top of the profile menu, under the tear line (2026-12-13, the user: "put it in the menu under
  your profile"; it was a header item, then briefly a line on the Radar page): "TODAY +120 XP" and
  "ENDS IN 6 H 42 M", the goal, a segmented progress bar and 1/3 (a jade tick and DONE when
  finished, then "NEXT IN …"). A new one at local midnight. `GET /api/pilots/:id/challenge`.
- Level extras (2026-12-15, levels.ts): rewards +25% from level 10, +50% from 24. From 18, a Reroll
  button swaps a challenge that isn't done for a different goal, once a day
  (`POST /api/pilots/:id/challenge/reroll` with its slot; the reroll is a Redis key per pilot and
  day, set NX, kept 3 days); if today's catches already finish the new goal it's paid at once. From
  29 there's a second challenge every day, never the same goal as the first (its completion row's
  day is "YYYY-MM-DD#2", since the table's key is pilot + day). The endpoint returns
  `{ challenges, canReroll, endsAt }`; the catch response's `challenge` is the one just finished.

### Competition
Leaderboard (`/leaderboard`, today, last 7 days or all time). DRAFT identity: the browser generates a
pilot id and display name (`POST /api/pilots`). Every catch is also sent to `POST /api/catches`,
which checks it against the live snapshot (plane live, airborne, within 15 km + 3 km slack of the
claimed spot, not already caught today) and caps XP at the fair-catch value × 1.5. Week 3 swaps
the random id for real accounts.

**One pilot on several devices** (decided 2026-12-13: "i want to be able to play on my phone with
the same stuff im playing on my computer"). Still no accounts or passwords. The profile menu's
**Play on your phone** makes a one-time code (`POST /api/pilots/link-code`: six letters/digits
without lookalikes, shown `K7P-4QX`, kept in Redis `link:CODE` for 10 minutes) and shows it with a
QR of `<origin>/link?code=…`. The other device opens `/link` (from the QR, Settings > Other devices,
or "I already play" on the welcome), and `POST /api/pilots/link` trades the code for the pilot id
(GETDEL, so it works once; at most 30 wrong codes per 10 minutes server-wide). That device then
*is* the pilot: it forgets its old player's local data (catches, home, alerts seen, last level),
keeps device things (sound, tutorials, games seen), and reloads into the Hangar. It's needed once
per device. The raw pilot id never goes into a link.

Same hangar everywhere: on load and when you come back to the tab (at most once a minute), the app
reads `GET /api/pilots/:id/catches` and adds the server's catches this browser doesn't have (same
plane within 10 minutes = the same catch). Catches already in the browser stay as they are,
including offline ones the server never counted. XP, zones, home and the leaderboard were already
server-side, so they match on every device.

### Rare-plane alerts (in-app toasts)
`GET /api/alerts/incoming?lat&lon&minTier` dead-reckons every plane within 320 km 20 minutes
ahead (`predictApproach` in `packages/shared/src/geo.ts`, 15 s steps) and returns rare-enough
planes whose closest approach is still ahead and inside the 15 km catch zone. The web app polls it
every 10 s and shows a toast once per plane ("Show on map" deep-links to `/map?plane=hex`), the SOON
rows with countdowns on the Radar page, the "Incoming" list under the header's alerts icon, and its panel with on/off + minimum
rarity (stored per browser). No web push, so nothing is sent to browser push services.
On phones (under 640 px) only the newest toast shows, compact, at the top, and a sideways swipe dismisses it; header menus (pages, alerts, profile) open
full-width under the header and scroll inside if taller than the screen (2026-12-13, the user:
"the notifications take up the entire screen"). Segmented tabs span the width on phones so every
tab is in view ("i cant reach a lot of tabs"), and the Hangar's card row never shifts the front
card off a narrow screen.
The collector also drops business jets by operator and by type (`isBusinessJetType`).

### Aircraft age and background (FAA registry)
`npm run registry:import` loads the FAA's free ReleasableAircraft.zip (download from
registry.faa.gov/database/ReleasableAircraft.zip, extract into `data/faa/extracted/`, which is
git-ignored) into the `registry` table: multi-engine airplanes only, keyed by Mode S hex, so it
joins directly to our aircraft. Owner names are stored only for organizations (airlines, lessors,
governments), never individuals. Re-run to refresh (FAA updates daily). The app shows age on the
target card and rows, an "About this aircraft" section (build year, model, serial, seats, owner,
registered since), oldest catch / average age in Hangar stats, and Vintage (30+ yrs) and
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
A Daylight toggle shows the flight in afternoon light. Glass-cockpit HUD (speed/altitude tapes, heading ribbon),
Wikipedia landmark narration via `GET /api/landmarks` (cached per ~2 km cell for 7 days,
ranked by article length), and a synthesized Web Audio engine. Boarding-card intro with a
GSAP camera swoop; camera cuts dip to black. Render loop is rAF only and pauses when hidden.

**Real 3D models (2026-12-11).** The procedural plane flies first; the closest real model then
swaps in (`glbPlane.ts`, `PlaneLayer.swapModel`), and the procedural one stays as the fallback
if loading fails. Seven models from Sketchfab, by type family (`modelKeyFor`): A320 (default),
737-800 (B73x/B3xM/B75x), 787-9 (other widebodies), 747-8i (B74x/A34x), A380, ERJ-135
(regional jets and rear-engine), ATR 72-600 (turboprops). The closest model is picked by
layout first (double deck, four engines, props, tail engines, twin aisle), then size.
**Liveries (2026-12-11, the user: "not actual liveries")** are hand-drawn after each airline's
real scheme (`liveries.ts` data, `paint.ts` painters), about 35 airlines plus express brands.
American Eagle, Delta Connection, United Express, Horizon and Jazz fly in their mainline
colours with their own titles. Each scheme sets the body/belly split and how the belly sweeps up
to the tail, cheatlines, the title (text, colour, typeface, size), the engine colour, body art
(e.g. Southwest's heart), and the tail art drawn as simple shapes (United globe, Delta widget,
American flag stripes, BA Union Flag, Air Canada maple leaf, …). Tail text reads correctly on
both sides because each side of the fin has its own half of the texture. Freighters have no
cabin windows. Unknown airlines stay white with the tail in the rarity colour. Frontier's
animal tails are photos, so it gets a sky-and-forest backdrop instead.
The rest of the model (wings etc.) keeps its own texture, with the source model's livery colours
faded to airframe grey on load (saturated pixels only, so panel lines and metal stay). Cockpit
windows on smooth noses follow a template measured from the 737 model's sculpted windscreen: the
two windscreens meet at a centre post on top of the nose and reach about 40° down each side, then
side windows run down to about 66°, all placed from where the nose reaches half the body radius
(the build exports the fuselage profile every 0.5 m). Three windows a side, two on the 787 (by
the real type code, so 777s/A350s on the same model get three). The ERJ and 747 shift theirs back
(the ERJ to match its model's frame lines, the 747 to the front of the hump); the A380's sits
lower, between the decks. Titles start behind the cockpit. On the 747 titles go behind the hump.
Paint is satin (specular 0.3, clear coat 0.1): a stronger sheen washed dark colours like United's
navy to grey in low sun.
The 737 and ATR models sculpt their windscreen as flat facets: those faces are found on load and
painted as the glass (with body-coloured frames between panes) instead of drawn panes. Every nose
gets smoothed shading so leftover facets don't flash as pale panels, and a glass mask turns off
clear coat and shine on all windows so they stay dark head-on. Air Canada's black cockpit mask
grows around whichever windows the model has. Liveries corrected from research: UPS (white with
the brown tail sweeping down the rear fuselage on a gold edge, no fuselage title) and Korean Air
(2025 "KOREAN" wordmark, outlined Taegeuk), Qatar (burgundy runs off the fin over the rear
fuselage).
`npm run models` (`scripts/models.ts`, uses `@gltf-transform/core`, which is pure JS) reads the
raw downloads from `data/models-raw/` (gitignored). It turns each model nose to -z and scales
it to real length in metres. It drops lights, gear and props. It finds the fuselage tube by
plane cross-sections and gives it cylindrical UVs, splits the model into
fuselage/fin/engines/rest, and saves wingtip, beacon and exhaust positions in the scene extras.
The output goes to `apps/web/public/models/*.glb` (0.8–2.5 MB each). Credits show in the map's
attribution line on Ride Along:

| Model | Author | Licence | Source |
|---|---|---|---|
| Airbus A320, Boeing 737-800, Boeing 787-9, Boeing 747-8i, Airbus A380-800, Embraer ERJ-135 | OUTPISTON | CC BY-NC-SA 4.0 (credit, non-commercial, share-alike) | sketchfab.com/outpiston |
| ATR 72-600 | Sofyan Kurniawan | CC BY 4.0 | sketchfab.com/sofyankurniawan |

### Plane details
Selecting a plane shows `GET /api/aircraft/:hex`: a ~30 min track (collector keeps
`trail:{hex}` lists in Redis), an altitude chart, and sighting history from `sightings`.

### Home location
- Home comes from browser geolocation (`watchPosition`; only moves of 1 km or more update it, so
  the map never jumps). It's stored rounded to ~1 km (`users.home_lat/home_lon`) and cached in
  the browser. The scope and map center on it; it's the one "you" marker on the map.
- Phones pause `watchPosition` in the background and don't pick it back up, so a catch checks first
  when the last fix is over an hour old (2026-12-16, the user picked this from a brainstorm; never
  "every few minutes"): only if location is already allowed (no prompt mid-catch), up to 8 s,
  "Checking where you are…". Small moves just update home and the game opens. If the move leaves
  zones out of reach, you get "You've moved" with "Bring them home" instead of the game
  (`lib/catchHost.tsx`, `needsCheck`/`checkHere` in `lib/spot.tsx`).
- No preset spots and no made-up fallback: if permission is denied, the app says so and offers
  "Use my location" again or picking home on the map. A home picked on the map can change once
  per 12 h (`HOME_CHANGE_COOLDOWN_MS`); GPS can update it any time. Catches from a hand-picked
  home are flagged `isRemote`.
- Panning the map never changes home; "My location" brings the map back.

### Catching: win the game, catch the plane
- No dice roll (decided 2026-12-10, replacing the catch chance): winning the minigame is the catch,
  and three misses and it gets away. To make up for it every game got harder, and the game is now
  the whole rarity gate. (A first, harder pass was too hard; the numbers below are the eased ones.)
- Each plane has one of three games, picked from its hex (`gameFor` in `apps/web/src/games/`), so a
  plane always plays the same game; the line under Catch names it and how hard it is ("Radar lock ·
  Two locks. The target sways."). In the catch screen the directions (`GAME_INFO.how`, one plain
  sentence) show only the first time you meet a game; after that just a short cue ("Tap the
  birds"). Seen games are kept in `tailwind.gamesSeen.v1`; Practice marks a game seen too
  (the user, 2026-12-12: "make it simpler to read"). Difficulty tables live in `games/index.ts` and `radarLock.ts`:
  - Radar lock: tap when the sweep is in the green zone (table above). The hit window is about
    165 ms on a common plane and 75 ms on a legendary one, shrinking after each lock.
  - Tune in: drag the needle (or hold ← →) into a drifting green band until the lock meter fills; the
    waveform clears as you get close. A miss: the meter drains to empty, or 12 s runs out. Band
    13.3% of the dial (common) down to 8.8% (legendary), drifting faster, held 2.1 s up to 2.8 s; it
    drains faster than it fills.
  - Waypoints (reworked 2026-12-13, the user: "way too easy, give it something else"): one
    waypoint at a time with a ring closing in on it; tap it before the ring closes (it turns red
    near the end). Letting it close is a miss and the waypoint jumps somewhere else, keeping your
    progress. Storm cells sit on the map from uncommon and tapping one is a miss. 7 waypoints with
    a 1.3 s ring on commons up to 10 with 1.0 s and 3 storms on legendaries; from rare the
    waypoint drifts. Epic and legendary were eased on 2026-12-14 (the user: "legendary is
    impossible"; legendary had been 11 at 0.85 s, drifting faster).
  - Two more, added 2026-12-10: Glide slope (hold the diamond where the ILS needles cross) and
    Crosswind landing (steer against gusts to touchdown). Long lens, Follow the leader, Storm gaps
    and Approach lights were built with them and cut the same day at the user's request.
  - Eight fun, one-finger games, added 2026-12-10 after the user liked Crosswind landing: Flare
    (hold to raise the nose, touch down softly), Park it (hold to roll, coast to a stop on the line),
    Taxi (steer the nose wheel along the yellow line to the hold-short bars; the view turns with the
    plane so its nose always points up), Bird strike (tap the birds before they reach the engines),
    De-ice (rub the frost off the wings), Bag drop (slide the cart to catch bags; a bag that just
    misses clips the cart's corner and bounces off, tumbling to the ground, 2026-12-14), Refuel (hold to
    pump, stop in the green band), Jet bridge (two taps: stop the sliding cab level with the door,
    then stop it rolling out inside the green box; short or bumping the plane is a miss).
    Takeoff and Glider thermals were built too and cut the same day (the user: one too easy, the
    other unclear); Jet bridge was reworked from a drag-and-coast game the user didn't like.
  - Dodge, added 2026-12-10 at the user's request: top-down, your plane flies up the screen and
    follows your finger (or ← →) left and right around hot-air balloons and, from uncommon, drones
    that wander sideways. Survive the clock (10 s common to 14 s legendary); each hit is a miss and
    the plane blinks, safe for 1.2 s. Obstacles often spawn in your path so you have to move; from
    rare some come in pairs with room to fly between.
  - Tuning (the user, 2026-12-10): every game was made a notch harder than the first eased
    version: things move about 8–10% faster, targets and safe zones are about 8–10% smaller, and
    timers are a little shorter. The numbers live in each game's own table.
  - Commons a bit harder (the user, 2026-12-11: "harder for the common but not too difficult"):
    every game's common row moved about halfway towards uncommon (a little faster, a little
    smaller, a little less time); uncommon and up are unchanged, and counts didn't change.
  - Tune in eased at every rarity (the user, 2026-12-11: "too hard"): a wider band (17% of the
    dial on commons down to 11%), slower drift, a shorter hold, and the meter drains slower than
    it fills.
  - Two more, added 2026-12-11 at the user's request (16 in all): TSA screening (bags ride a belt
    through an X-ray window, where you can see inside them; tap each bag with something red, a
    big bottle, scissors or a knife, before it leaves; letting one through or pulling a clean bag
    is a miss) and Baggage claim (bags ride round a carousel; tap yours, the gold ribbon, while
    it's in front of you; someone else's is a miss, the clock running out is a miss; rarer
    planes add lookalikes in your colour without the ribbon). Adding them re-spreads `gameFor`,
    so some planes now get a different game. Both made harder the same day (the user: "not hard
    enough"): TSA commons stop 4 bags on a faster belt with a 36-unit window (legendary 7, 26);
    Baggage claim commons grab 3 bags, faster, with a lookalike, 17 s, and a narrower spot.
  - Crosswind landing harder at every rarity (the user, 2026-12-11: "too easy"): gusts up to
    20 kt on commons (was 14) and 30 kt on legendaries, changing every 1.6 s down to 1 s, building
    faster, and switching sides from common up. The strongest gust stays under full steering, so
    every approach can be saved.
  - Harder pass, 2026-12-13 (the user went through the list): Park it and Refuel removed (the user: didn't like Park it, Refuel "dumb"),
    leaving 14 games; the rest made harder, Tune in, Glide slope, Taxi and Dodge a little, Crosswind,
    Bag drop, Baggage claim more. Bird strike adds swallows that zigzag and, from uncommon, an
    airport hawk circling the middle that you must not tap. Legendary also brings one pelican
    (2026-12-14, the user: "add a bigger bird for legendary"), after your third bird: three times
    the size, white body and yellow beak, slower (0.6×), and it takes 4 taps (red dots show what's
    left), each shoving it back a little; it counts as one bird. TSA shows banned things red only on
    commons; from uncommon you spot them by shape, with a "BANNED" key under the belt. De-ice gets a
    smaller brush and grow-back on every plane. All numbers are in each game's table.
  - Baggage claim harder again, 2026-12-14 (the user: "make baggage claim harder"): a faster belt
    (44 on commons up to 60 on legendaries, was 38 to 50), more bags round it, more lookalikes in
    your colour (2 up to 5), 4 to 6 bags to grab, and 13 s down to 12 s on the clock.
  - De-ice snow (the user, 2026-12-13: legendary "is just impossible"): cleared patches each used to
    refreeze on their own 3 s timer, faster than you could clear the rest. Now, from rare, it
    snows: every few seconds (4.5 s rare, 3 s legendary) one cleared spot gets a dashed ring closing
    on it ("Snow incoming!") and a small patch lands there, unless you're spraying it right then.
    Legendary is 9 patches in 12 s.
  - Things in the games react to each other (the user, 2026-12-14: "add more interaction in the
    minigames between elements"; 8 of 20 ideas picked). The hit and miss rules don't change:
    - Bag drop: caught bags pile on the cart (up to 3, leaning with the cart). A new bag lands on
      the pile a little sooner; fragile bags never join the pile.
    - Baggage claim: three other bags come down a chute at the start and bump into the ones in
      front of them. When you take a bag, the gap closes up behind it.
    - Bird strike: a bird that flies close to a tapped one gets startled. It swerves sideways
      (never toward the engine) and slows down, and it still counts.
    - Dodge: balloons swing and drones shudder when your plane passes close.
    - Waypoints: the newest leg draws itself out with a small plane flying along it.
    - Jet bridge: when the cab touches the door, the plane rocks on its gear and the cab recoils
      a little.
    - Flare: a hard landing bounces once before it counts as a miss ("Too hard"), and every
      touchdown puffs tyre smoke.
    - Crosswind landing: the windsock and the rain show each gust 0.4 s before it hits the
      plane.
    - Glide slope (the user, 2026-12-14: "add a wind effect to the glidesope so its more clear"):
      wind streaks sweep across the instrument the way each gust blows, from 0.4 s before it shoves
      the diamond, and an arrow by "Gust" points the way it pushes.
  - Six more, 2026-12-14 (20 in all), picked by the user from two rounds of playable sketches (Snap
    was built and dropped: "snap is bad"). They draw a 320 x 220 canvas scene through
    `games/canvas/CanvasGame.tsx` (scales to the panel, pointer and Space/number keys, the status
    line and meter) and `games/canvas/kit.ts` (palette, `L(common, rare, legendary)` for each
    number, sounds):
    - Overhead bins: bins pop open and a bag slides out; tap to slam it before it falls. A bin with
      a passenger's hand in it is a miss to tap (from epic the hand can come a moment late).
      8 to 12 slams, up to 3 open at once. Just the bins (the seat rows below them were taken
      out: the user asked what they were). Redrawn 2026-12-14 (the user: "it doesnt look good"):
      bigger bins with latches whose doors swing up, suitcases in five colours that slide toward
      you, the bin outlined red just before its bag drops, bags tumbling onto the aisle carpet, an
      arm reaching up with its fingers over the edge, and the hint on the ceiling.
    - Gate dash: run to gate B12, tap to jump bags, strollers and mop buckets (a tap just before
      landing still jumps). Moving walkways, a sprint every 4 clean dodges. A trip is a miss; the
      gate closing loses the plane. Jump only (the user found swipe-to-slide too hard).
    - Stack the cans: a crane swings a ULD; tap to drop it on the stack. Overhang is cut off, a
      dead-on drop grows it back a little; missing or too thin is a miss. 6 to 8 cans.
    - Stamp it: passports ride a belt under a stamp; tap to stamp the empty box, not the photo
      (either page). The belt changes speed for each passport. 6 to 8 stamps. Starts with a 3-2-1
      countdown over a frozen belt (2026-12-14, the user: "stamp it also needs a 3 2 1").
    - Loop the loop: drag the plane along a painted course, one loop on commons, two on rare,
      three tighter ones on legendary (the user: "10 is too many loops"). Leaving the green is a
      miss and goes back to the last quarter checkpoint; time running out is a miss (+4 s). A new
      random course every game (the user: "random courses for the loop game that are appropriate
      for the level"): a wavy line between random start and end heights with the loops dropped in
      at random spots and sizes, up or down (uncommon and epic get 1-2 and 2-3 loops). Rarer:
      more loops, tighter ones, more wave. Courses that leave the picture, or whose loops sit
      inside each other, are drawn again.
    - Catering lift: hold to raise the truck's box, let go when its gold floor is level with the
      door's gold floor (the door turns green; a dashed outline shows the spot). Too high bumps
      the door, too low can't deliver; the plane bobs. 4 deliveries (5 on legendary).
  `gameFor` spreads planes over all 20; `games/all.ts` maps each to its component, so the catch
  dialog and `/practice` (all 20 at any rarity; nothing is saved) render whichever it is.
  The rule (the user, 2026-12-10): games you get at a glance, fun by feel, like Crosswind landing;
  nothing that takes working out. Readback, Silhouette ID, Squawk knobs and Load & balance were built
  and cut for that reason, as were puzzle ideas (Mastermind codes, logic grids, balance-scale
  puzzles). Squawk as a memory game was dropped earlier.
- When you win, the plane is reeled in to the middle of the scope (a line pulls it, it fights back
  harder the rarer it is) and a jade capture ring draws around it while the server records the
  catch, then it pings, loops out on a contrail into the counting XP and a "Caught!" stamp.
  Perfect bonus shown (2026-12-13, the user: "not clear you get a bonus"): while playing, "No
  misses: ×1.5 XP" sits under the tallies and is struck through after a miss; on a clean win the XP
  counts to the base amount, a "PERFECT ×1.5" stamp pops, and the XP climbs to the full amount.
  Every bonus is a stamp like it (2026-12-14, the user: "any other bonuses should all be stamps"):
  "AIRPORT +N%" (My Airport boost) and "DAILY +N XP" (today's challenge finished) stack up above the
  XP and pop one by one, so the sheet never grows when a bonus is won.
  Rarer catches are more ornate (2026-12-13, the user picked airshow + card,
  `components/CatchFlourish.tsx`): the flash and pings take the rarity's colour, the caught card
  rises out of the scope and flips over, wherever it can be biggest (2026-12-14, the user: "make sure
  its optimized for each size"): beside the dialog on a computer or a phone on its side, above the
  sheet on a phone held upright. It never covers the dialog (the user: "i dont like how in the mobile
  version the card covers up the white part", then "still covering the airline ... i want it to like
  shrink"): when there's too little room above, the dialog makes room first, sliding down into the
  space under it (in the middle of a bigger screen) and then shrinking its scope, which by then only
  shows the XP and stamps. The rarity's name shrinks to fit and stays on screen, and a V of jets trails coloured smoke across the screen: 1 jet with white smoke on common,
  2 on uncommon, 3 on rare (card corners and a sheen), 5 on epic (glow, jets fan out), 7 on
  legendary (gold frame, holo, halo, sparkles, the jets loop). Every catch gets both (the user: "i
  dont see the animation on desktop", then "make sure its a combination of the card and airshow
  thing"). The rarity's name ("LEGENDARY", gold on legendaries, glowing from epic) stamps on over the
  card as it turns face up (the user: "i dont see the words common epic rare or legendary").
  Reduced motion shows only the card and its name.
  Suspense (the user: "keep them longer for suspense depending on the rarity"): the card rises face
  down and hovers, trembling harder the rarer it is (0.35 s common up to 1.9 s legendary), then flips
  as the jets arrive overhead; the whole flourish runs 15–40% slower the rarer the plane. The
  catch dialog no longer shows the rarity above the plane's name (the user: "remove common and the
  icon from here"); the catch reveals it.
  Fanfare by rarity (the user picked "Fanfare that grows" from a sound options page): as the card
  turns over, `catchSounds().fanfare()` plays one tune that gets fuller with rarity: a two-note
  chime (common), a rising pluck and a bell (uncommon), an arpeggio with bells and a pad (rare), a
  drum roll leading into a brass chord (epic), and a brass fanfare with timpani, cymbal swell, choir
  and bells (legendary). Synthesized like the other catch sounds; off with sound off or reduced
  motion.
  Done fades in only once the card has turned over and its rarity has landed (the user: "dont show
  done button before card is revealed"), and the dialog's X shows only while you play; after that,
  Done is the way out (the user: "why is there an x button if theres a done button").
  The server no longer rolls anything
  (no `escaped:*` keys); escapes after three misses stay per browser (`lib/escapes.ts`).
- While a catch is open, the Radar page pins that plane as the target so a rarer arrival can't
  close the game mid-catch.

### Rare-plane alerts
Forecast per zone with `etaIntoCircle`: the countdown is the time until the plane enters your zone
("In your zone now" once inside). The bell's badge counts alerts you haven't seen; opening it clears it.

### Live coverage areas
- The collector's home region is 250 nm around STL. Each pilot's home falls in a
  coverage area: the home region or an existing area if its center is within 150 km, otherwise a
  new 250 nm area centered near the home (rounded to 0.25°) is created (`coverage_areas`).
- The collector polls only areas in use right now (changed 2026-12-16, after polling all 7 areas
  back to back got the server rate limited by adsb.fi and live data went dark): an open app asking
  for live planes, alerts or zones marks its pilot's area (or the home region) in use for 10 minutes
  (`area:in-use:<id>` in Redis). With nobody on, it makes no requests and reports itself idle.
  Requests go one at a time, at most one per 2.5 s, taking turns between areas (a newly used area
  goes first); each area's last answer is kept for 2 minutes and merged into the snapshot after
  every request. A 429 doubles the gap (max 10 s) and pauses adsb.fi for 1, 2, 4, 8, then 10 min;
  adsb.lol (500 requests a day) only stands in for the home region. Areas unused for 7 days are
  forgotten but not deleted, so a returning pilot's zones still work. Sightings (and so rarity) only record the home region, but every plane in
  every area gets an airframe row (`aircraft`), which catches point at and photos fill in. (Fixed
  2026-12-16: planes seen only outside the home region, e.g. in Dallas, had no row, so catching one
  hit the foreign key and returned a 500. The catch route also writes the row if it's missing.)
- Outage banner (2026-12-16): `GET /api/status` says live data is up when the snapshot exists or
  the collector reports itself idle, and down when the collector has stopped (its `collector:health`
  key expired) or every area in use is failing. While it's down, or the server doesn't answer, every page shows an amber strip under the header ("Live
  planes are down right now") with a Set up locally link to the public repository's README. It
  clears by itself when data is back; closing it hides it until the next outage.
- Zones must fit inside your coverage area. If you move and a zone ends up outside your new area,
  it stops catching (and alerting) and is flagged "Out of coverage" until you move it.
- Bring my zones home (2026-12-13, for friends going home across the US for break): when any zone
  is outside your coverage, the Radar page and the Zones panel say so ("2 of your zones are back
  where you used to be") with one button, "Bring them home". `POST /api/zones/bring-home` moves
  each one to the first free spot around your home (home itself, then a ring 30 km out, then
  55 km), checked by the same rules as a manual move, settling for 5 minutes like any move. The
  Radar's scope and its "settling" count ignore zones left behind. A pilot whose zones are all
  settling or left behind gets no "in your zone" alerts (the 15 km circle round you is only for
  pilots with no zones at all). Fairness airport data covers airline airports worldwide.

### Detection zones (catching rules)
A plane is catchable only inside one of your **active** zones (15 km circles). The server checks
this on every catch (`POST /api/catches`), so a client can't fake a location.
- Level → zones (levels 1–12): 1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7. Level → reach (max distance
  from home to a zone's center): 30, 60, 100, 150, 200, 275, 350, 380, 410, 440, 440, 440 km. Every
  level up to 11 adds a zone or reach; no XP total gets less than the original 8 levels gave. Levels for zones use server-verified XP.
- The first zone is placed on your home when it's first set and is active at once. New or moved
  zones activate after 5 minutes (`ZONE_SETTLE_MS`), so zones can't chase planes.
- Zones take root by rarity (2026-12-13; the user: "you can move your zone in front of a legendary
  plane", then picked this from an options page): a new or moved zone catches common and uncommon
  planes after the 5-minute settle, rare after 1 hour, epic after 3 hours and legendary after 12
  (`ZONE_ROOT_MS`, `zoneReadyAt`), counted from when it was placed or moved. No flight lasts long
  enough to wait out a legendary, so you can't chase one. The server applies it to catches, the
  live list (`catchable`, `zoneStartsAt` = when a zone can catch that plane) and alerts (a zone
  counts only if it's ready by the time the plane arrives). The Zones panel shows "Taking root:
  epic in 2 h 20 min · legendary in 11 h 20 min" under a zone until it's done. A pilot's first zone
  is rooted at once only if they joined in the last day (`NEW_PILOT_MS`); placing a lone zone
  after removing them all settles and takes root like any other (this used to skip the settle).
  "Bring my zones home" moves zones, so they take root again.
- Overlap with your own zones: XP × (1 − overlap share); more than 40% is refused. A plane in
  several zones counts once, at the best zone's factor.
- Edit on the map (Zones panel): place, move, remove; settling zones are dashed, overlaps stack
  darker, and a proposed placement is drawn in its fairness color with the reach ring.
- Easier to find (the user, 2026-12-11): clicking a zone on the map opens the panel (the corner
  column's ZONES key was removed the same day: the "My zones" key does that job); opening the panel also flies the map to your zones.
  Right under the map's headline sits a dark "My zones · N" key (opens the panel and flies to
  them), and "Back to my zone(s)" in jade whenever the map isn't framed on them: one is off
  screen, or you've zoomed out more than 0.7 of a level past the zoom that fits them all. It
  fits them all in view. Above the legend, "Place zone N" shows while you have a free zone.
  Every visit to the map (clicking Map, even while already on it) opens framed on your zones,
  unless a link opened it on a specific plane or you're placing a zone.
  In the panel Move is the first, outlined button on each zone. Placing shows one short panel: tap
  inside the dashed circle, see the rating and XP factor, then "Place/Move zone here".

### Geographic fairness (`apps/api/src/fairness/`)
Every placement gets a rating (low / moderate / high penalty, or not allowed), an XP multiplier
and reasons, each tagged with where it comes from:
- **Verified** (OurAirports, public domain; `npm run airports:build -w @tw/api` builds
  `airports.json` from `data/ourairports/*.csv`): airports with airline service near coverage and
  their runway ends. Zone centers within 5 km (large) / 3 km (medium) of a runway are allowed but
  rated high: planes below 10,000 ft there pay half XP (`AIRPORT_CENTER_FACTOR`), on top of the
  corridor penalty. (They were refused until 2026-12-11; the user: your first zone lands on your
  home, which may be by an airport, and then you couldn't move it around there.)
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
Redesigned 2026-12-09 around one thing: **your cards on a carousel** ("simple"). `/profile`
redirects here. Top to bottom:
- **Header:** "Hangar", then one mono line: "7 OF 64 TYPES · 8 CATCHES", and an order switch
  (Most caught / Rarest / Newest / Card no.); changing it starts again at the first card.
- **Carousel** (`components/CardCarousel.tsx`): one trading card per type you've caught, in a row
  going into the page (2026-12-10, "more 3D, more spaced out"; a turning drum was tried first): the
  card you're on stands flat and clear at the front; the others are angled 50° toward it and set
  back behind it on either side, the first ones well clear of the front card and deep into the page,
  the rest stacked closer behind them, each a little dimmer. The row centres what you can see, not
  just the front card: on the first card the ones trailing to the right pull it all left, a lone card
  sits in the middle, and it shifts smoothly as the row turns. (Kept light for smooth scrolling: the
  trackpad listener is passive and moves the cards once a frame, the dimming is a navy layer's
  opacity rather than a brightness filter, and cards are memoised.)
  Drag or swipe to spin it (a flick keeps it going, it settles on a card), swipe sideways with two
  fingers on a trackpad (or Shift + mouse wheel; it settles once you stop), use the strip under it
  ("‹ PREV | 2 / 7 | NEXT ›", one joined key strip like the order switch) or ←/→. Click a side card to
  bring it to the front; click the front card to turn it over to its blueprint. The card is the same
  `PlaneCard` as on the Radar, with first caught, best XP and how many airlines instead of live
  altitude/speed/age, the photo from your latest catch of it, and a "×N IN HANGAR" tab.
- **About the front card:** just the full type name and one mono line, "CAUGHT 20× · SINCE NOV 11"
  (simplified 2026-12-10: the card number, rarity and the tabs' meanings are on the card already).
- **Your pilot card** (`components/PilotCard.tsx`, 2026-12-10; chosen from six progression ideas
  and kept apart from the plane carousel): to the left of the cards on a computer, under them on a
  phone, and in the middle of the page with the "No catches yet" note when you have no planes. In the
  planes' big-numbers style on navy: "LV 5" on top, your shoulder board on a light band with a jade
  bar and "460 XP TO FIRST OFFICER", your name and rank beside your XP, then zones, reach and the
  next unlock. Click it to turn it over: every rank with its XP and zones, yours marked.
**Airline passport** (2026-12-16, the user picked it from the airlines brainstorm: "i like airline
passport"): a section under the cards, above the Logbook (`/hangar#passport`). One stamp per airline
you've caught, on a hairline grid: the ICAO code big, the name, its country, "×2 · since Dec 13", and
your rarest of theirs. "14 airlines · 6 countries" under the title; sort Newest / Most / A–Z; the first
24, then Show all. Built from `catches` joined to `airlines` (`GET /api/pilots/:id/passport`, in
`routes/logbook.ts`), so old accounts have theirs straight away. `components/Passport.tsx`. An
Airlines record on the Leaderboard with its own spicy perk is being decided (brainstormed the same day).
**Logbook** (2026-12-16, a new one; the user picked it from a brainstorm about "a summary of how
succesful you were or some history"): a section under the cards (the user: "put logbook below the
cards not as a seperate button"; `/hangar#logbook` scrolls to it). Catch games: caught, catch rate,
no misses, wobbles beaten, then a table by game (caught, got away, quickest). Record perks, all time:
perk XP, perks used on friends, and each kind of perk event with its count and XP. Games come from
`catch_attempts` (additive table, 2026-12-16): the catch dialog posts every real game when it's won
or lost (`POST /api/attempts`; closing a started game counts as lost, closing during the intro
doesn't count, Practice never counts). Older accounts (the user: "my record in the logbooks arent
there for existing accounts"): every catch from before tracking began counts as a win in the game
that plane gets (`gameFor(hex)`, moved to `@tw/shared` so the server can use it); losses, misses
and times only count from then, and the page says so. The start is stored once in `counters`
(`logbook:attempts-since`); nothing is rewritten. Wobbles beaten comes from the perk ledger (shrugs
vs wobble_lost), so it's all time. `GET /api/pilots/:id/logbook`, `apps/api/src/routes/logbook.ts`,
`components/Logbook.tsx`.
Planes that got away before tracking (the user, seeing 0 got away and a 100% catch rate: "this makes
no sense i definitely have lost"): they were only ever counted per device (`tailwind.escapeCount.v1`,
since 2026-11-12), so the Logbook sends that count (`?escaped=N`); the server takes off the games it
has tracked as lost and keeps the most any device has said (`counters`, `logbook:escaped:<id>`).
The user then: "it says i never missed anything", "i want the catch rates to be accurate for those
already playing". Checked: before tracking no loss ever reached the server (the catch request's
`misses` was parsed and dropped; only wobbled losses are in the perk ledger), so old rates can't be
rebuilt. Rates now come only from tracked games, wins and losses alike (old wins with no losses
beside them made everyone 100%): Caught (all time), Got away (since tracking, plus the device count
as "+N before"), Catch rate and No misses (from 5 tracked games / catches). The table shows Caught
(all time) and, since tracking, caught out of played ("2 of 3"; — if not played since). Then
trimmed (the user: "remove this and then also remove total caught ... say win rate instead of how
many got away ... show how often you get each game"): no explainer and no caught counts; the strip is
Win rate and No misses, and the table is Game, How often (its share of your catch games: every catch
plus tracked losses, with a thin bar), Win rate since tracking ("67% 2/3"), Best streak (most wins
in a row in that game, perfect games only from the same day: won with no misses, the user: "the
streak should be for perfect games"; labelled Perfect streak; replaced Quickest 2026-12-16, since most games run a set time and everyone's
quickest was the same; the user picked it from an options page).
Nothing else: **Sets** and the old **Logbook** were taken off the Hangar on 2026-12-10, and sets were removed
entirely on 2026-12-11. Dropped earlier: the pilot's licence and the rank climb (rank and XP are in
the profile menu), the five readouts, This week, and the collection/all-types/airlines lists.
Old anchors (`#badges`, …) just land on the cards. Settings (photo, name, home, rare-plane alerts, sounds, tutorials) are their own page,
`/settings`; `/hangar#settings` redirects there.

Header: your shoulder board, rank and XP to the next rank open a menu shaped like a boarding pass
(keyboard: arrows, Escape; decided 2026-12-07): pilot name, level, total XP and catches as mono
fields, a perforated tear line, then Settings, Invite friends and Play on your phone, and the next unlock at the foot
("Zone 2 in 100 XP"). No Hangar or zones links, since the top bar and the map already have them.

### States, help and feedback
- One way to show whether something works (`StateTag`): Active, Pending, Inactive, Locked,
  Available, always an icon plus words, never color alone. Locked things always say what unlocks
  them ("Level 3, 297 XP to go").
- Zones panel (simplified 2026-12-11, "too much going on"): each zone is one line: name, a short
  state ("Catching" / "Starts in N min" / "Out of coverage"), its XP multiplier coloured by rating,
  Move, and a chevron that opens a factor checklist (picked 2026-12-11): one short line per reason
  with a coloured dot and its effect ("STL approach paths ×0.35 low", "Traffic (5 of 15 min
  measured) not yet"), read from the server's reason sentences (full sentence on hover), then
  what it pays above and below 10,000 ft, and Remove. Placing a zone shows the same checklist. Then empty slots ("Not
  placed", Place it) and only the next locked slot ("Level 2, 53 XP to go"). The white panel
  scrolls inside itself, so its thin scrollbar sits within the panel, not out over the map.
- No ⓘ info buttons (removed 2026-12-11, the user: "they don't look great"); the welcome and
  Help explain the mechanics.
- Feedback: toasts for zone placed/moved (active or pending), a zone turning active, home set, and
  level up with what it unlocked (`lib/milestones.tsx`).
- Map status strip: zones active, catchable now (opens the list; catchable planes get a ring
  on the map) and the next unlock. Radar page: the same zone status line.

### Collection sets: removed 2026-12-11
Sets (11 groups of types or airlines that paid bonus XP once complete) are gone: no rules, no
`/pilots/:id/progress`, and catches no longer return `awards`. XP pilots already earned from sets
stays in their totals. The `pilot_awards` table is kept, unused, so a deploy never drops data.
- Removed 2026-12-02 as too much: boosts (Lure, Tailwind, Quick settle), events (rush hour, set of
  the week, legendary bounties) and every XP multiplier they added. A catch's XP is its rarity XP
  with the fair-catch rules (low altitude, repeats, zone fairness) and the no-miss lock bonus.
  `npm run db:push` will offer to drop the old `pilot_boosts` table.

### Ribbons (`apps/web/src/lib/ribbons.ts`)
Marks that each say one thing about a plane, worked out from your catches and the plane's data; each
has its own colour (picked 2026-12-02). On the plane card they're **bookmark tabs** hanging from the
photo's top edge (decided 2026-12-09; the corner bands are gone), a big word or icon over a small
label: NEW / TYPE, ✓ / CAUGHT, NEW / AIRLINE, a trophy / RECORD, and so on. Three tabs at most,
counting the navy "×N IN HANGAR" tab. On a live plane, in order: CAUGHT, NEW TYPE, NEW AIRLINE,
RECORD (rarer or older than anything you've caught), VINTAGE (30+ years), BRAND NEW (2 years or
less). Once caught, only CAUGHT and the age ribbon stay. Hangar-only: FIRST. BADGE, SET and FOR SET
were removed 2026-12-10: sets and badges no longer show anywhere since the Hangar dropped its Sets
and Logbook. A "NEW" ribbon for recently added types was tried and dropped: new isn't something you
earn.
- Type mastery was tried and dropped: too many overlapping ideas in the collection.

### Radar and target, linked
Same colour, both ways (decided 2026-12-09, replacing the dashed leader line `TargetLink`): the
selected plane on the scope sits in a white disc ringed in its card's frame colour, with a thin ink
ring outside so light frames still show, so the plane and its card (the lifted one in the hand, or
the big card when there's no hand) match at a glance. Pointing at a plane on the scope lifts its
small card in the hand, and pointing at a small card rings its plane on the scope (mouse only). Drawing zone planes as tiny cards on
the scope was tried the same day and dropped: they don't hold up when the scope is zoomed out.

### Welcome (first-visit onboarding)
Decided 2026-12-11 (the user: "instead of the tutorials on each page… a welcome page… keep it
simple"); it replaced the per-page tours, which were removed. `pages/WelcomePage.tsx` at `/welcome`,
full screen (no header or tabs), four steps with "01 / 04", a big title, one or two sentences and
one picture each, Back / Next, and Skip at any point:
1. **Planes are flying over you**: a small scope with planes drifting across.
2. **Your zones catch them**: the same scope with a jade zone and a ringed plane inside it.
3. **Catch it with a quick game**: the real radar-lock game at common (practice: misses don't
   count, nothing is saved), "Caught!" and Play again; the button reads "Skip the game" until won.
4. **Collect them all**: cards, XP and the leaderboard, with each rarity and its XP.
"Start spotting" returns you to where you were headed. Shown once per browser
(`lib/welcome.ts`, `tailwind.welcomed.v1`): a first visit to any page goes to `/welcome?next=…`.
No alerts (toasts) show while the welcome is open; any already showing are cleared (2026-12-12).
People already playing (catches, a level, or the old tours' key in this browser) count as welcomed.
The pilot menu and Settings both have "Replay the welcome".
- **Header drop-downs are boarding passes** (decided 2026-12-07; `components/Pass.tsx`,
  `components/menu.tsx`): mono fields above a perforated tear line, what you can do below it, a
  one-line footer. Profile: pilot, level, XP, catches / three groups, most used first (2026-12-13):
  Practice catches, How rarity works (shown in place: each tier's XP and a 1–5 difficulty scale
  that holds for all 20 games); Invite friends, Play on your phone; Settings, Replay the welcome /
  next unlock. (Help was its own menu until
  2026-12-13; its items moved here.) Alerts (the bell): on/off, minimum rarity,
  incoming, rarest / the rarity picker, the incoming list, Turn alerts on/off / "Shown while
  Tailwind is open".

### Rarity
Every tier comes from the rules in `estimateTier` (below, "cold start"), judged against **your own
skies** (2026-12-13, so players spread across the US are on an even footing): each watched area
counts the airframes it sees each day by type + airline (`area_sightings`, last 30 days; a plane in
two areas counts for the nearest center). A combo the rules call Rare or better that an area sees
3+ times a day drops a tier there, 10+ a day two tiers, never below Uncommon (Legendary never below
Rare). An area needs 3 days of counts first. `localTier` in `@tw/shared/rarity.ts`; the API caches
counts per area for 15 min (`apps/api/src/localRarity.ts`) and every endpoint (live, alerts, plane
details, the catch) uses the same function, so the card, the alert and the XP agree. The table
below was the original plan for a data-driven engine:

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
**Phones** (redesigned 2026-12-13 with the ui-ux-pro-max skill, the user: "it needs to look a lot
better and feel more snappier"; desktop unchanged):
- Shell: `viewport-fit=cover` with safe-area padding; no bottom tab bar (removed 2026-12-13, see
  Navigation): the plane in the top-left is the page menu; taps act at once (`touch-action: manipulation`, no tap flash, every
  button dips on press); the app doesn't rubber-band as a whole.
- No smooth-scroll library and no fade-ups on touch screens: content is simply there.
- Sound on iPhones (2026-12-13): web audio asks for the "ambient" audio session, so your music from
  another app keeps playing and Tailwind's sounds mix in (the user: "the sound stops my music as soon
  as im on the website"; it had asked for "playback", which pauses other apps' music). The trade-off:
  the silent switch mutes Tailwind, like most games. Audio starts only when a sound first plays, never
  just for visiting; after that a finished tap wakes it (a silent sample on the first one), also after
  a call or switching apps.
- Toasts drop in at the top like the phone's own banners, leave sooner, swipe up or sideways.
- Radar, "catch first" (picked 2026-12-13 from four layouts): under 768px the plane you can catch
  (or the countdown) comes straight after the heading; the scope shrinks to a small live radar
  beside the title that opens the full radar (with the range keys) over the page; tapping a plane
  there closes it and shows that plane's card. The Catch ticket stays under the card (no floating
  copy: the user didn't like it hovering). Wider screens keep the big scope beside the card.
- Catch screen: a full-width bottom sheet (grab handle, slides up) so the game is big and under
  your thumb, with the dark room above for the catch ripples; keyboard hints only where there's a
  keyboard.
- Practice: the game is on screen at once, with ‹ › to step through games and the rarity above it;
  directions and misses under it.
- Map: the key folds behind a Key button in the control column, whose buttons are 44px.
- Hangar: the front card dead centre. Leaderboard: the podium status wraps instead of cutting off.
Brand identity: **jade with the departure-board font** (decided 2026-12-02, after trying a yellow
"Day terminal" look). The full kit, with a mock-up, is `docs/brand-kit.html`.
- **Planes:** the "Classic" family (chosen 2026-12-02, replacing the Tail wind mark and the stock
  Material icon): plain plane silhouettes, nose up, each with a cut-out cockpit window. The icon
  matches the real aircraft, with five shapes picked by `planeShapeFor(typeCode)` in
  `packages/shared/src/aircraftTypes.ts`:
  - narrowbody (737, A320 family, A220, 757, E-Jets), widebody (787, 777, 767, A330, A350),
    jumbo with four engines (747, A380, A340), rear engines with a T-tail (CRJ, ERJ-135/145, 717,
    MD-80/90, 727), turboprop (Dash 8, ATR, Saab, Beech 1900).
  - One filled path per shape (`PLANE_PATHS`, `planePath()` in `apps/web/src/lib/format.ts`), wound
    so the window is a real hole in SVG, canvas and map icons. The radar, map (25 icons: shape ×
    rarity), cards, lists, Hangar and the collection's "still to find" outlines all use it.
  - The logo is the Classic narrowbody in ink, tilted 45°, with "TAILWIND" in Departure Mono; the
    browser tab icon is the same plane in jade.
- **Colour:** light "clear sky" surfaces (background `#F3F6FC`, ink `#1E2A4A`, hairlines `#DCE3F5`)
  with **jade `#0F7A68`** as the one brand and action colour (Catch, zones, the radar sweep, XP).
  White text on jade (5.2:1); jade dark `#0C6354` for hover, links and "caught"; jade soft
  `#DDECEA` for tints; jade night `#0E2A26` behind plane photos.
- **Rarity, "Sea glass":** common `#B6C7C6`, uncommon `#55A69C`, rare `#2A8C95`, epic `#18506A`,
  legendary `#E0A410`, each with soft / solid / ink steps (ink 4.5:1 on white and soft). Checked for
  protan, deutan and tritan colour blindness (worst pair dE 7.3), so the rarity name is always shown
  too. Common planes draw in ink on the radar and map. Warnings use jade / gold / red.
- **Dark theme** (2026-12-16, the user: "add a dark mode for the website"): Settings > Theme picks
  Device (follows the phone or computer), Light (the default since the same day: "make default
  setting to light mode please") or Dark, kept on the device (`lib/theme.ts`;
  `index.html` sets it before the page draws, so no white flash). Every theme colour is a CSS variable
  (`index.css`, RGB channels so Tailwind opacity works); `html.dark` swaps them. First a navy
  version; redone the same day as graphite (the user: "dark mode doesnt look good ... maybe black gray
  would look better"), following the usual dark-theme rules (Material's dark theme and others): a dark
  grey page `#121315`, not pure black; raised things get lighter rather than relying on shadows (cards
  and dialogs `#1C1D21`, hover `#26272C`, hairlines `#2E3036`); soft off-white text `#E6E7EA` with
  grey secondary text; a lighter, calmer jade `#4FBFA5` with near-black text on it (`on-jade`);
  rarity inks lightened (7.5:1+); selected tabs and dark buttons are a soft grey key, not white;
  floating layers get a faint light edge. The catch games, plane and pilot cards, the catch radar, the
  outage strip and Ride Along keep their light colours (`.theme-light`, which `dark:` styles skip).
  Later the same day (the user: amber "looks terribly on dark mode", "more contrast in the buttons",
  "cards are a little too light and bright", the light "minigame box looks weird"): the catch games and
  the catch radar are drawn dark (first by an invert filter, which the user found muddy: "dark mode
  minigame thing doesnt look good"; now every colour a game draws is remapped, `lib/gameDark.ts`:
  near-greys and navy ink swap ends onto the graphite ramp, real colours stay, dark ones are lifted,
  shadows stay shadows; SVG/HTML games through a MutationObserver on the game container, canvas games
  through their drawing context; the Catch ticket is a deeper jade in dark); dark buttons and selected tabs are a mid grey `#5B5F6B` with
  white text; plane cards are dimmed a little (`brightness(0.86)`) and a plane with no photo sits on a
  dark sky; Amber's dark version is an old amber screen (warm near-black, honey-gold rings and sweep).
  The map switches to CARTO's dark basemap with lightened planes and zones; the Radar page's scope
  uses each skin's dark version.
- **Type:** seven sizes only (`theme.fontSize` maps every Tailwind size name onto them): label 12,
  small 14, body 16, card title 22, section title 28, page title 44, flight data 56 px, with role
  names (`text-label` … `text-data`) for new code. Titles are Barlow Semi Condensed, reading text is
  Barlow. Rarity is marked by the plane in the tier colour plus the tier name (`<RarityMark>`).
  Flight data (airport codes, the catch count, altitude, speed, age, distance) is set in
  Departure Mono as plain text (`<FlightData>`), always with its unit: `38,000 FT`, `395 KT`,
  `18 YRS`, `14 KM`. Departure Mono (SIL OFL) loads pinned from its GitHub release through jsDelivr,
  since it isn't on Google Fonts.
- **Layout:** one page container for every page (`.page` in `index.css`: max 1200 px, 16 / 32 px
  sides, 32 px top, 96 px bottom); only the full-screen Map and Ride along skip it. No page or
  section gets its own width or text size. Shared pieces: `.page`, `<FlightData>`, `Button` /
  `Segmented`, the rarity mark and the hairline rule.
- **The card's language everywhere** (decided 2026-12-02): every list and panel that shows a plane
  (the Radar page's list, the bell's Incoming, the map's "Catchable now", the map's plane panel) uses the plane
  card's pieces: the callsign tag (`<CallsignTag>`), airline over type as two equal lines with the
  rarity on the type line (`<PlaneName>`), figures as flight-data readouts with units ("4,225 FT",
  "11 KM N", countdowns "3:18 / TO ZONE 1"), the Catch ticket or a greyed ticket (`size="sm"` in
  lists), photos as small prints in a white border. The map's plane panel is the same `TargetCard`
  as the Radar page (no aircraft details under it). The Map's controls (layout B, chosen
  2026-12-02): top left, on a white fade, the Radar page's sentence ("2 planes to catch in your 1
  zone"; the count opens the catchable list; "your 1 zone" is plain text, and the readout line
  of next unlock and airliners live was dropped 2026-12-11), with the "My zones" key under it;
  bottom right, one column of +, −, N (when rotated),
  LOCATE and LAYERS; the legend as one line along the bottom, hidden while a panel is open. The NEW ribbon and "NEW TYPE" are coral `#C2462E`, apart from jade CAUGHT.
- **A hand of cards** (`components/CardHand.tsx`, decided 2026-12-09; replaced the callsign tags):
  with two or more planes in your zones, a fanned hand of small cards above the big one, rarest
  first, each in "big numbers" like the big card: the model's first number on top, the whole photo, then the rest of the model with the callsign on its own line under it (2026-12-12, so a long callsign is never cut short). The one you're looking at is
  lifted and outlined in ink; tap another to play it. Caught ones are faded with a check. The hand
  overlaps more as it grows and is never wider than the card. At most 5 cards (2026-12-14, the user:
  "theres too many planes", picked "Top 5 + more" from four options): from 6 planes the hand is a
  deck you page through five at a time (2026-12-15, the user: "i like the stack but i dont like the
  menu it opens up underneath"; it replaced a list under the hand). A "+N" card drawn as a little
  pile ends the fan and deals the next five (they slide in from it); on the last page it reads
  First and goes back. Swiping the hand pages too, short bars under it show the page, and picking a
  plane on the radar turns to its page. The hand keeps a steady order (catchable first, rarest first, then the
  order planes showed up) and remembers its page, so live updates don't reshuffle it (2026-12-15,
  the user: "i dont think the stacking works on mobile"); the deal animation plays only when you
  turn a page ("everytime i press a card ... it does a reshuffling animation"). With nothing picked,
  the Radar page holds the plane it shows while it stays in your zones; only a rarer one takes over.
- **Plane card:** the plane as a **trading card** (no distance line above it; the radar shows where it is)
  On wide screens the big card's middle is level with the radar's middle (`useCentreOn` in
  `NearbyPage.tsx` measures both and shifts the column), so the hand of cards above it and Catch
  below it never pull it off centre; the "Above you" heading sits above both columns and the range
  readout sits right under the radar.
  (`components/PlaneCard.tsx`, decided 2026-12-09, after pilot trading cards). Standing up, 5 by
  7, no frame. Front (redesigned 2026-12-10, **"big numbers"**; the user tried and dropped a frame
  with a text panel, a blurred photo behind, a holographic glass panel, the photo's sky stretched, a
  "poster print" with the photo's edges drawn out as halftone streaks, and "clean", the photo zoomed
  about 2× to fill the card with the words over it, which looked soft and cut the plane off): solid
  rarity colour, and the model split in two as the artwork (`splitModel` in `@tw/shared`: "737" /
  "800", "737" / "MAX 8", "A321" / "neo", a one-word model over its maker, "A380" / "Airbus"). The
  first number sits at the top as big as the width allows (up to 37% of it, clear of the bookmark
  tabs, smaller when a narrow card runs out of height); the photo runs edge to edge under it in its
  own 3:2 shape, whole, with the photographer credit and "Ride along in 3D" on its bottom corners;
  below it the rarity ("✈ RARE", Departure Mono) and airline on the left and the rest of the model
  on the right (up to 17% of the width), then the card number ("004/73") and the three figures
  (live: altitude / speed (mph) / age; Hangar: first caught / best / airlines). Odd-shaped photos
  still slide toward the **cockpit**: `lib/noseSide.ts` reads the photo's pixels, finds the plane as
  the biggest blob that differs from its row's background, finds its long axis, and calls the
  slimmer end the nose; results are remembered in localStorage (`tailwind.nose.v2`). The browser
  can't read Planespotters' pixels directly (no CORS), so the API passes thumbnails through at `GET
  /api/photo?url=` (only `t.plnspttrs.net`, our User-Agent, a 300-photo memory cache, 400 KB cap).
  The small cards (sky list, the hand) use the same big-number style.
  Bookmark tabs hang from the top-right, right to left: your Hangar count ("×3 IN
  HANGAR", navy; left out for a new type), then the plane's ribbons as tabs in their colours (red
  NEW TYPE first when it's new), three tabs at most. Back: the type as a blueprint, top and side views
  with wingspan, length and height measured off, a front view, and a title block (type, engines,
  seats, range · cruise, card number "No. 013/73", one card per type in the types table's order).
  Specs come from `TYPE_SPECS` in `@tw/shared`, rounded manufacturer figures for all 73 types; the
  side and front views are one simple drawing for every type for now. Click, tap or swipe the card sideways
  to flip it (2026-12-10: a finger, a mouse drag, or two fingers on a trackpad, once per swipe; the
  hand of cards picks another plane); the pointer cursor says it can be pressed, keyboard users get
  a "Turn over" button that only appears when tabbed to, and every plane arrives face up.
  Foil all over the card as rainbow streaks (`.card-holo`), stronger the rarer it is (commons faint,
  epics and legendaries full, legendaries in gold, epics and legendaries with glints). The back is
  the blueprint edge to edge, no frame. With a mouse the card leans toward the
  pointer and the foil's light follows it; nothing moves on its own, and there's no tilt on touch or
  with reduced motion. Under the card, Catch, the same width as the card (as are the buttons that take its place). Catch is a ticket (`CatchTicket`, also the small
  Catch in the traffic table): "Catch" in jade, a stub in the plane's tier colour
  with the plane mark and "+N XP"; under it the plane's game and how hard it is ("RADAR LOCK · TWO LOCKS…"). The full
  flight details live on the Map panel, not on this card. States: new to your Hangar (a type you've
  never caught) = the red "NEW TYPE" bookmark tab; caught = a jade "✓ CAUGHT" bookmark tab, a check on its card in the hand, and the greyed ticket "Caught today | ✓ +N XP"; with your
  zones empty, any plane you open has an outlined "Back to the countdown" button; outside your zones with planes in
  them = an outlined "Back to N planes in your zones" button plus one short reason; outside with
  your zones empty = the greyed, striped ticket whose stub is a jade "Move zone →" link to the map.
- **Your zones' list:** every plane in your zones, the ones you can catch first and caught ones after
  (checked and faded cards in the hand). When a plane you were looking at flies out, the card moves to the next.
- **Nothing in your zones:** instead of a plane, a flip-clock countdown (`FlipClock`) to the next
  plane forecast to fly in (`/api/alerts/incoming?minTier=common`): "Next into your zones", the
  clock, then that plane's callsign tag and name. The radar marks that plane with a ring (no
  callsign label on the radar: the card or board shows it), with a dashed line to where it enters your zone. On desktop a dashed leader line also runs from
  that plane on the scope to its tag under the clock, so you can tell which plane it is (only for
  the countdown, not the plane card; `CountdownLink`). At zero the cards flip to HERE (not 00:00, 2026-12-13) and hold up to 30 s ("Entering your zones now") for the live
  positions to catch up, then drops a forecast that didn't arrive. The clock stays on one plane
  until it arrives or stops being forecast (or another is forecast 2+ min sooner); each 10 s
  re-forecast eases 30% of a small ETA change in, and changes over 3 min apply at once.
- **Radar scale:** planes keep their size relative to the zones: full size at 60 km, smaller when the
  scope zooms out (down to 42%), with a fixed tap target.
- **No routes anywhere (decided 2026-12-02).** adsbdb's callsign routes were wrong too often, so no
  screen shows an origin or destination (card, tables, map line, Ride along). The backend still
  caches them; nothing displays them.

Structure comes from type, spacing and thin rules, not boxes; only layers that float (map panel,
popovers, toasts, the catch dialog) get a white surface and `shadow-float`. Motion only where it
means something (radar sweep, in-range pulse, the XP bar filling, opening and closing things).

Buttons: one `Button` / `Segmented` component (`apps/web/src/components/Button.tsx`), styled as
flight-deck keys (decided 2026-12-02): square corners (3px), mono capitals, a thin ink outline.
Variants primary (jade, white text) / secondary (white, ink outline) / dark / ghost, sizes 32 / 40 / 48 px,
hover / pressed / focus / disabled / loading states. `Segmented` is one joined bar of keys in an ink
outline, the selected one filled ink. Icons only where
they help (Catch, Ride along, mobile tabs). Actions use `Button` or `buttonClass` (links too); a raw
`<button>` is only for compound rows (status items, list rows, ribbon chips, info tips). No underlined
text as a button or link (decided 2026-12-02).
Navigation (decided 2026-12-07, "wayfinding sign"; simplified 2026-12-13, the user picked "a bell and
your badge" + "the plane in the corner" from an options page): Radar, Map, Hangar, Leaderboard set in
Departure Mono caps like a terminal sign after the wordmark on desktop, a small jade plane pointing at
the current page. The right side is only the alerts icon and your pilot badge. The icon is "Calling in" (picked
2026-12-13 from six custom options, no plane since the logo is one): a beacon with signal waves both
ways; the beacon goes jade and pulses while rare planes are on their way, the count in jade beside
it, and with alerts off it's grey waves with no beacon and "OFF". The rare-plane toasts use it too.
The badge's menu holds Today's
challenge and Help. Phones have no tab bar: the top-left shows the plane and the
page you're on; tap it, the plane turns, and the four pages drop down as a menu in the same style as
the others (big rows, the jade plane at the current one). Radar page:
radar with sweep + pulsing in-range planes beside the target (photo,
Catch button), then "Around you" (decided 2026-12-02; renamed from "The sky around you" 2026-12-11, same size as "Above you"): one list in time order with the
time down the left, no description line. SOON: planes forecast into your zones (any rarity), soonest
first, with the countdown "1:37 TO ZONE 1". NEARBY: airborne planes within 60 km outside your zones,
closest first, each plane listed once. Planes in your zones aren't repeated (they're the hand of
cards). Every plane is a **small trading card** in a grid (`components/SmallCard.tsx`, decided
2026-12-09; two across on phones, up to five on wide screens): the big card in miniature ("big
numbers", 2026-12-10): solid rarity colour, the model's first number, the whole photo (credited),
the rarity and airline beside the rest of the model, then the countdown "1:37 TO ZONE 1" or "32 KM
SW" and the callsign; a bookmark tab (navy "×3 HANGAR", red "NEW TYPE", or jade "✓ CAUGHT"); no
altitude. The current target is outlined in ink, like the
lifted card in the hand. List-size tickets keep the card's proportions
(fixed width, "Catch" wide, a narrow XP stub). The data freshness reads "Sky as of 3:08:08 PM" with a hairline that
fills until the next 10 s update. Scrolling is smoothed with Lenis (wheel and trackpad; touch stays
native) and sections and rows fade up as they come into view; both are off under reduced motion.
Plane gliding runs inside the scope component so only the scope re-renders each second.
Planes you caught today are marked the same way everywhere: faded with a green tick on the scope
and the map (and listed in the map legend), a green "Caught today" tag in the traffic list, map
panel and incoming list, and a badge on the card photo. They don't count as catchable, so they
leave the "catchable" counts, the flip queue and the map's rings.
The scope opens on every zone you've placed; under it a flight-data readout, "RANGE 25 · 60 · 120 ·
ALL", picks the radius (ALL only when your zones reach past 120 km; the one showing is ink with
"KM"). Zones are numbered. The live fetch always reaches your farthest zone, so zooming in never
hides a plane you could catch; planes past the edge just aren't drawn. The NEARBY rows stay within 60 km. Flipping targets: the card header lists the planes in your zones as
callsign tags (click one), or swipe the photo, or press ← →. The photo wipes in from the side you
flipped towards and the details slide after it; on the scope a lock-on ring sweeps from the old
plane to the new one and the selection pops in.

## 2. Pages

| Route | Purpose |
|---|---|
| `/` Nearby | Home. Cards of catchable planes sorted by rarity, mini radar, Catch button |
| `/map` | Live map (MapLibre), planes colored by rarity tier |
| `/aircraft/:hex` | Photo, type, airline, rarity, local frequency, your catches |
| `/hangar` | Your cards on a carousel |
| `/airport` | My Airport: build your own airport in 3D and park your catches at its gates (not in the page menu on the live site while it's being built; the dev server shows it) |
| `/settings` | Photo (crop window: drag, zoom, round guide; saved as a 192 px JPEG; Crop reopens it on the original kept in this browser), name, home, alerts, sounds, other devices, tutorials |
| `/link` | Sign this device in as a pilot from another device with a one-time code (full-screen, before the welcome) |
| `/practice` | Play the catch minigames at any rarity, nothing saved |
| `/leaderboard` | Today / weekly / all-time ranking, pilot name |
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
scripts/
  preflight.ts Runs before `npm run dev` (also `npm run setup`): starts Postgres + Redis with
               Docker if they're down, creates the tables on a new database, and explains what
               to do if Docker is missing or closed. A fresh clone needs only install + dev.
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
- **Deploy:** Coolify (decided 2026-12-11, replacing the Railway + Vercel plan): `Dockerfile` +
  `docker-compose.prod.yml` with `app` (Fastify on 3001, also serving the built web app from
  `apps/web/dist` with an index.html fallback for app routes), `collector`, Postgres and Redis.
  The app runs `drizzle-kit push` on start. The state before this lives on the
  `backup/before-coolify` branch.
- **Run with Docker only** (2026-12-14, the user: "make sure my professor can open it if the server
  link doesnt work"): `docker compose -f docker-compose.standalone.yml up --build` builds the same
  image as the live site and serves it at http://localhost:8080, with its own project name,
  volumes and a fixed local database password. No Node.js needed.

### Leaderboard
Today, last 7 days or all time (Today added 2026-12-13, the user: "add a daily leaderboard"; it
starts at midnight in `REGION_TZ` so everyone shares one board; the page still opens on 7 days), set as an airport departures board (the user picked it from an options
page, 2026-12-11, because the old page "looked very AI": generic icons, a podium with a crown).
- A line on where you stand ("You're 2nd. 38 XP more passes Alex."), then the board: mono column
  heads (Pos, Pilot, Best catch, XP, Status) over an ink rule. Position and XP sit in split-flap
  cells (dark for the top three, light after) that flick through digits and settle when the board
  loads; reduced motion skips that. Pilot: small photo, name, level and rank. Best catch: its
  rarity as the outlined tier tag, then airline and type. Status, like a flight's: "Leads", your
  "+38 to pass Alex" in jade, others "120 behind" or "Tied". On phones best catch is hidden and the
  status sits under the name. Your row is white.
- Beside it, the records in the departure-board font on hairlines (always the Last 7 days board's,
  whichever period the board shows, headed "Records · Last 7 days" with a line saying so; 2026-12-17,
  the user: "records should be based on weekly, make that clear"; Streaks stays all time), no panel (picked
  2026-12-11 as a record board, then made transparent the same day): Top XP in jade, Catches, Types, each with its
  holder in muted ink under it, or a jade YOU cell for your own records (two lines since 2026-12-14,
  the user: "why is it cutoff": side by side, plane names and holders were cut off).
  Then "Flying as" your name, with Change name or photo. Buttons here have no icons.
- The top three stand on a podium above the board (the user, 2026-12-11): photo, name, level,
  status, and a dark step (1st tallest, in the middle) with the place in a big split-flap cell
  and their XP, on a floor line, at most 600 px wide so the steps don't look squashed. An empty
  place is a dashed step that invites a friend. The board lists 4th down.
- Tap any pilot (podium or row) to peek at their hangar (the user, 2026-12-11): a dialog with
  their XP, catches, types and airlines (airlines added 2026-12-16), and their six best airframes (rarest, then newest) with photo,
  rarity, airline and type, the photographer's credit on the photo (2026-12-13, the user asked for
  it there). Read-only; `GET /api/pilots/peek/:key/hangar`.
- **Game streaks** (2026-12-16, the user: "do streaks and make a leaderboard on the leaderboard page
  for the games"; then "the streak should be for perfect games"): under the board, each catch game's
  best perfect streak (most tracked games of that kind won with no misses in a row; a miss or a loss
  in that game ends it, other games in between don't), who holds it (ties:
  first there first, "+1 tied"), and yours. All time whatever the period; tap the holder to peek.
  `GET /api/leaderboard/streaks?pilotId` (opaque keys); computed in `apps/api/src/streaks.ts`.
  - **Streak bonus** (2026-12-16; the user: "for perfect streaks you should start adding a little
    bonus after 3 games", then picked same game in a row and a percentage from an options page): the
    3rd perfect game in a row in a plane's catch game (`gameFor(hex)`) earns +10% on that catch, then
    5% more each time, up to +50% from the 11th (`STREAK_BONUS`, `streakBonusPct`). Worked out on the
    server at the catch from `catch_attempts` (the game's own attempt may land first or after;
    `streakOnCatch`), added to the catch's XP and shown as a "Streak ×n +x%" stamp.
- **Ties** (2026-12-14, the user picked "fewer catches wins" from an options page, for the records
  too): level on XP, fewer catches ranks higher (more XP a catch), then whoever got there first
  (earlier last catch). A note under the board says so when there's a tie. (The line above the podium saying where you
  stand, "You're 1st, ahead of soumya by 564 XP", was removed 2026-12-16; the user: "remove these".) A record tie goes to whoever has fewer catches, then more XP, then got there first, and
  the record shows a faint "Tied with Alex · fewer catches" line.
- **Record perks** (2026-12-14; round 2's spicy ideas, toned down after the user said "i like the
  spicy ones but they cant be that intense", then one per record: "you should get different boosts
  from the different records", then "rework the records a little bit more spicy", where the user
  picked the Medium set, then 5 wobbles a day, higher call-out stakes and Snipe). Each record on the
  **Last 7 days** board (whichever period you're looking at) gives its holder one perk (`PERK_OF` in
  @tw/shared; the numbers are `PERKS`):
  - **Top XP, Tip jar**: 5% of every friend's catch XP (at least 1), up to 50 a day. The friend keeps
    all of theirs; their catch card shows a gold "TIP +3 TO DAN" stamp.
  - **Rarest, Call-out** (removed 2026-12-16, the user: "remove the rarest record"; the record and
    sending call-outs are gone, call-outs already sent still settle and stay in the log): once a day, dare one friend to catch a plane as rare as your rarest this
    week (a Legendary if that's yours) within 24 h. They do: +100 to them ("CALL-OUT MATCHED" stamp).
    They don't: they lose 50 (never below 0 XP) and you get +50. Settled at their catches; an
    unmatched one pays out the next time anyone catches or opens the perks. The friend sees it in the
    header alerts (the user: "when you call someone out have it show up in their alerts"): it counts
    in the badge, has its own row in the alerts panel, and toasts once per browser.
  - **Catches, Snipe**: 5 a day, on any friends (the same one more than once too). Each takes half
    the XP of that friend's next catch (within 24 h, else it runs out). They aren't told until that
    catch, whose card shows a red "SNIPED BY DAN −31 XP" stamp. Replaced Borrow a sky (catching in
    friends' zones), which the user dropped the same day because it showed where friends' zones are,
    and a first zone sits on that friend's home ("the catch one isnt good cause it lets you see your
    friends zones"); it's gone from the API and the map.
  - **Types, Wobble**: 5 a day, on any friends (the same one more than once too); each makes one of
    their catch games much harder, each its own way (2026-12-16, the user: "the wobble needs to be
    adjusted for each game please. but it needs to make it significantly harder"): the game plays two
    rarities harder (`wobbleRules` in `apps/web/src/lib/gamePace.ts`; a wobbled epic or legendary
    goes one step past legendary, the numbers carrying on from epic to legendary; the canvas games
    play at level +0.5, at most 1.25, `canvas/kit.ts`), plus a twist of its own (one more lock, an
    extra storm, the hawk always out, two more lookalikes...) and its own speed-up, 1× to 1.1×
    (`WOBBLE` in `apps/web/src/games/index.ts`, which also words the banner: "This game plays two
    rarities harder, with one more lock"). The wobble lands just after the dialog opens, so the game
    remounts with the harder rules; radar lock restarts its sweep on them. It used to be the same
    speed-up for every game (15%, 30%, then 50% after "make the wobble worse, no one is noticing it",
    2026-12-14). The whole game panel keeps swaying while you play (not with
    reduced motion), a bird flaps across the top and a red "Wobbled by dan" label shows. Winning it anyway pays them +15 ("SHRUGGED OFF +15 XP" stamp). Losing it (the plane gets
    away, or they close the game) moves 15 from them to the wobbler (the user: "wobble should give
    something to the person wobbled", picked "Loser pays the wobbler"): the game calls
    `POST /perks/wobble/lost`, and a wobbled game that never ended (app closed) counts as lost 15
    minutes after it started (`perk_uses.detail` 'lost'). Wobbled games lost before this rule are
    marked 'before-stakes' once on deploy (`counters` key `perks:wobble-stakes`), never charged.
  Call-outs can't go to the same friend two days running. Friends are pilots on this week's board.
  Perk XP is kept in `bonus_xp` (reason tip/shrug/wobble_won/wobble_lost/callout_won/callout_held/
  callout_lost/snipe/sniped; wobble_lost, callout_lost and sniped are negative; landing_fee is from Borrow a sky) and counts on every board
  like catch XP; `perk_uses` holds one row per pilot, perk and local day, so a perk used several
  times a day takes one name per use (`wobble` ... `wobble5`, `snipe` ... `snipe5`; `detail`: a
  call-out's rarity). The switch to one perk per record cleared every perk use once on deploy (the
  user: "reset everyone's boosts", XP kept; `counters` key `perks:reset:per-record`).
  Holding a record is hard to miss: a toast the first time you hold each one, saying what its perk
  does. Under a plane's Catch button: the game and its first line only (the user: "theres too much
  going on underneath the catch button").
  - **Airlines, Ground stop** (2026-12-16; the user: "i should get something for most amoutn of
    airlines", then "pick one person and one airline they cant catch for the day"): a fifth record,
    most different airlines in the period. Once a day the holder picks an airline (the 40 flying
    around here most this week, from `area_sightings`) and a friend: that friend can't catch that
    airline for 24 hours (`PERKS.groundHours`; "for the day" taken as 24 h so a late pick isn't
    wasted). Kept as a `perk_uses` row `ground` with the airline in `detail`. The friend isn't told;
    planes of that airline show a greyed "Ground stop" ticket with who did it instead of Catch
    (`GET /api/pilots/:id/grounded`, `useCatch` status `stopped`), and `POST /api/catches` refuses
    them.
  - **Streaks, Pressure** (2026-12-16; the user: "the person who has the most streak records in
    individual minigames ... if im top of the leaderboard in most of the games i would get the perk",
    and "do pressure but 5 times a day"): a sixth record, whoever tops the most games on the Game
    streaks board (all time, so the same in every period; level: the longer streaks added up, then
    first there). Its perk, 5 a day: a friend's next catch game allows one miss instead of three
    (`PERKS.pressuresPerDay`, `pressureMisses`). Kept as `perk_uses` rows `pressure`…`pressure5`; used
    up when their next catch game starts (`POST /api/perks/pressure/start`), which shows "Pressure
    from X: one miss and it gets away". Used from the Streaks record's popover; counted in the header.
  Click a record on the Records board (any period) to see what it's worth: a small note beside it
  (under it on phones) with the perk's name and what it does (2026-12-16, the user: "click on each
  record ... itll open up a small menu next to it telling it what it does").
  Your own perks are used from that same popover (labelled Perk; no Yours tag, the row already says
  You): it has what's left today
  and the friend picker (and the airline for a Ground stop). The separate "Record perks" panel under
  Records was removed (2026-12-16, the user: "find a way to remove this"); call-outs on you are in
  Alerts. Wobbles and snipes on you are never listed: you
  find out at your catch (the wobbled game's label, the snipe on the catch card; the user: "dont tell
  the person when theyre wobbled or sniped till they catch"). Nothing about it goes under the
  Leaderboard: it comes as notifications (2026-12-14, the user: "you should get a notification when you get
  xp from someone you sniped ... for the tip jar send a notification everytime you get xp from other
  people ... dont add anything underneath leaderboard or record to keep track"). The app asks
  `GET /pilots/:id/perk-news?after=` every 15 s (a `bonus_xp` id kept per pilot in the browser;
  the first time it starts from now) and toasts each event: a tip, a snipe that hit, a call-out
  that paid you or one you missed, a wobble a friend lost (or one you lost), a friend who beat your
  wobble or matched your call-out. Several
  at once become one summary toast (the toaster keeps only a few, one on phones). Your own catch's
  perks stay on its card, and calling out, sniping or wobbling someone shows a toast saying it went
  out. Since 2026-12-16 (the user picked these from a brainstorm): a **Perks tab in Alerts** (Planes |
  Perks) lists the last 7 days by day, newest first, with today's and the week's net XP and wobbles
  and snipes left on the pass (`GET /pilots/:id/perk-log`, `components/PerkLog.tsx`): every perk XP
  to or from you, friends who beat your wobble or matched your call-out ("+15 them"), and the perks
  you used. And a **counter in the header** for record holders: "4 wobbles · 5 snipes left" on wide
  screens, an icon and a number each on smaller ones, linking to the Leaderboard
  (`components/PerksLeft.tsx`). Code:
  `apps/api/src/perks.ts`, with the board itself in `apps/api/src/board.ts` (cached 20 s for
  perks). Routes: `GET /pilots/:id/perks`, `GET /pilots/:id/perk-news`, `POST /perks/callout`, `POST /perks/wobble`,
  `POST /perks/snipe`, `POST /perks/wobble/start`, `POST /perks/wobble/lost`.
`GET /leaderboard` returns all of this (`above` with its `tie`, `records` each with its `tie`).
- **No pilot ids on the board** (fixed 2026-12-13). A pilot id works like a password: with it anyone
  could make a sign-in code (`POST /api/pilots/link-code`) or build, park, chat and catch as that
  pilot, and the board used to send every pilot's id. Entries and records now carry an opaque
  `key` (`sha256('pilot:' + id)`, first 12 hex, like chat's author keys and the Airports board)
  and `mine` (that row is the `?pilotId=` who asked); the hangar peek finds the pilot by key.
  No API response carries another pilot's id.

### My Airport
A permanent airport you keep building (2026-12-13, the user: "build your own airport with xp and you
use your existing planes to somehow expand the airport kind of a permanent thing that you can keep
on building"; picked from a plan: airport budget, planes fill gates, 3D diorama, its own page with
set plots). Rules in `packages/shared/src/airport.ts`, checked by the server.
- **Budget**: all the XP you've earned minus what you've built. Building never lowers your XP,
  level or leaderboard place. Spent is worked out from what's built (no balance to drift).
- **Catch boosts: the point of the airport** (reworked 2026-12-13, the user: "it has to be directly
  connected to the xp and the concept is confusing"; picked "Catch boosts", counting on the
  leaderboard). A short-lived cash simulation came first and was dropped; its table `airport_meta`
  stays in the schema, unused, so a deploy never drops it. Rules in
  `packages/shared/src/airportBoost.ts`. Every building boosts the XP of one kind of catch, by level:
  terminal single-aisle +5/10/15%, regional apron regional jets and turboprops +10/20%, widebody
  stands widebody and jumbo +5/10/15%, cargo apron cargo airlines +5/10/15%, maintenance hangar rare
  and better +5/10%, control tower every catch +5/10/15%, fire station every catch +5%, fuel farm
  widebody, jumbo and cargo +5/10%, car park single-aisle and regional +5/10%, runway every catch
  +3/6/10% (the grass strip gives nothing). The best of each kind counts (two terminals don't
  stack; more terminals mean more gates). Each parked plane boosts catches of its airline +5%, up to
  +15% per airline. Boosts add up, capped at +75% on one catch. The boost is one more modifier in
  `catchXp` ("My Airport +15%"), worked out the same way in the browser and on the server (the
  server caps claims with it), and the "Caught!" screen says how much the airport added.
- **Plots**: a runway across the middle (grass strip → paved → long → lit) and eight plots, four each
  side. Tap an empty plot to pick a terminal, regional apron, widebody stands, cargo apron,
  maintenance hangar, control tower, fire station, fuel farm or car park, then upgrade it (up to 3
  levels; each adds gates or grows the building). Widebody and cargo need a paved runway; a tower,
  fire station and fuel farm are one each; a piece with gates needs a catch that could park there.
- **Gates**: each gate takes planes you've caught that fit it (single-aisle, regional/turboprop,
  widebody, cargo airline, or anything in a hangar bay). Tap a gate and pick one: it taxis in from
  the runway and parks in its airline's paint. Planes are never used up; each catch parks at one gate.
- **Class** grows with XP built: Airstrip, Regional airport (300), City airport (2,000), Hub (7,000),
  International airport (18,000). Shown under the title with gates and planes parked.
- **The diorama** (`apps/web/src/airport/`): three.js on a board with grass, ink sides and trees;
  low-poly buildings in the app's palette, stood 1.5× taller than life so they read from above;
  planes from the ride's procedural model and liveries at 0.7 scale. Drag to spin, pinch or scroll
  to zoom (toward the cursor). It only draws when something moves. Wide screens look from the south,
  phones from the side, with the runway running up the screen.
- **Better graphics** (2026-12-13, the user picked nicer buildings and surroundings): each level
  is visibly grander (terminal with a barrel roof, glass curtain wall and jet bridges; tower with a
  railed glass cab and beacon; hangars with ribs and doors slid open; cargo shed with a sawtooth
  roof and air-freight containers; fuel tanks with ladders inside a berm; fire station with red
  trucks; garage with ramps; masts, signs and stand markings). Each building and the runway are
  baked into one mesh per material. Around the airfield (`surroundings.ts`): a perimeter road with
  cars going round (fewer on phones), a fence, a pond, windsocks, pines and round trees, and a few
  clouds drifting over with soft shadows that fade when they'd block the view. The ambient motion
  ticks at 30 fps only while the tab is visible, and not at all with reduced motion; shadows are
  redrawn only when the scene marks itself dirty.
- **Live traffic** (`apps/web/src/airport/traffic.ts`, the user picked "Live traffic"): every few
  seconds one parked plane flies a round trip: it pushes back tail-first onto the apron lane, taxis
  out to the taxiway and the end of the runway, takes off (pitching up as it lifts) and climbs off
  the board; a few seconds later it comes back down the glide path from the same end, rolls out,
  and taxis nose-in to its own gate (about 40 seconds in all). One plane flies at a time. Gates, tap
  targets and the selection stay put while a plane is away. Nothing moves with reduced motion.
- **Panel**: a boarding pass beside the airport on wide screens, a sheet over its bottom on phones.
  With nothing picked: class, budget, how many boosts and the biggest, then every boost the airport
  gives ("+15% Single-aisle catches · Big terminal"); tap one to select where it comes from. Every
  build and upgrade says its boost before you buy it ("+10% → +15% XP on single-aisle catches · +2
  gates"), and each plane you could park says what it would add ("+5% XP on United catches"). For a
  plot: what's built, its level, the next upgrade and its gates; for a gate: what it takes, what's
  parked, and your planes that fit (Park, Move, Clear gate). A new building grows up with a thud.
- **Airports board** (the user picked "Airports board"): a Pilots | Airports switch on the
  leaderboard (dev server only while My Airport is built). Everyone's airport by XP built, with
  class, gates, planes and its biggest boost; tap one to spin and zoom around it, read-only. Rows
  carry an opaque key (a hash), never the pilot's id.
- API: `GET /api/pilots/:id/airport`, `POST …/airport/build {plot, piece}`, `POST …/airport/park {spot, catchId|null}`,
  `GET /api/airports/leaderboard?pilotId`, `GET /api/airports/:key` (read-only peek).

### Chat
One global chat for every pilot (2026-12-13, the user: "a global chat for everyone to talk in but
it clears every 6 hours"; the same day: "clear each message after its been there for 6 hours on a
rolling basis", share your latest catches "and like a fun little message", and no cooldown).
- A speech-bubble icon in the header between alerts and your badge, with the count of new messages
  in jade. Its panel is a boarding pass like the others: Channel (Everyone), Next to go (when the
  oldest message disappears), Pilots talking, Messages; under the tear line the messages (photo,
  name, level and time over each run of lines from one pilot, newest at the bottom), then a plane
  button, a line to write in and Send, and "Public · each message lasts 6 hours".
- Sharing a catch: the plane button lists your 5 latest catches (photo with credit, airline, type,
  rarity, when); tap one to send it. It goes with what you typed, or a fun line by rarity from the
  server ("Rare one! A FedEx Boeing 767-300, and it's mine."). In the chat it shows the photo with
  the photographer's credit, the rarity tag, airline and type. The server only shares your own catches.
- Funny lines (2026-12-13, the user picked "Banter" from an options page, "make them really funny",
  then "only pop up when youre sending a plane"): after you tap a catch to share, four lines to pick
  from, always including "Please return your ego to the upright position.". Since "make the chat
  lines related to catching the planes", every line is the sharer talking about their own catch
  ("It flew over my house, so legally it's mine now.", "Ran outside in socks for this one."); Shuffle deals four more, Back returns to the catches, and "Send
  without a line" (or "Send with my text") keeps the rarity brag or your own words.
- Expiry: messages live only in Redis, in one sorted set scored by send time; each is dropped 6
  hours after it was sent, and the browser hides them on time too. Nothing goes to Postgres.
- One line of up to 280 characters; the server strips control characters and collapses spaces.
  No cooldown; only a cap of 40 a minute against runaway scripts. Keeps the last 150.
- Reactions (2026-12-13, the user: "add reactions in the chat, like emojis to other peoples chats"):
  under other pilots' messages a smiley button opens six emoji (👍 ❤️ 😂 🔥 😮 ✈️); tap one to add
  it, tap your chip again to take it back. Chips show the count and are outlined in jade when one
  is yours. You can't react to your own messages. Reactions live in Redis next to the message
  (`chat:react:<id>`, a hash keyed by emoji and author key) and expire with it; a revision counter
  (`chat:rev`) makes the `since` check see reaction changes too. Cap of 120 a minute.
- Messages name their author by a hashed key, never the pilot id (which signs a pilot in).
- The panel checks every 4 s while open, every 30 s otherwise; `since` makes a quiet check tiny.
  `GET /api/chat?pilotId&since`, `GET /api/chat/catches?pilotId`, `POST /api/chat {pilotId, text, catchId?}`,
  `POST /api/chat/react {pilotId, id, emoji}`.

### Location
"My location" (map, Radar) asks the device for a fresh position every time: a quick network fix,
then high accuracy if that fails, and flies there; a "you are here" dot shows the live position.
When it can't, it says why and what to do: blocked permission, Windows location services off,
timeout, or a plain http page (browsers only share location over https; use the share link).
Chrome often asks with a small address-bar icon instead of a popup and waits, with no timeout,
until it's clicked. So the buttons never hide while locating ("Use my location" spins, "Pick my
home on the map" stays), a hint after 5 s says where to click, and a permission granted later
(Permissions API `onchange`) is picked up without a reload.

### Playing with friends
Everything runs on one laptop. `npm run share` (`apps/api/scripts/share.ts`) checks the app is up,
starts a Cloudflare quick tunnel to it, and stores the public link in Redis (`share:url`, removed
on exit); `GET /api/share` returns it. "Invite friends" (profile menu and Leaderboard) shows the
link with Copy, Share and a QR code, or how to start sharing when it's off; opened through the
tunnel, it shows that page's own address. Vite allows `.trycloudflare.com` hosts. A new pilot's
first screen asks for a pilot name before location. To play as yourself on a second device, see
"One pilot on several devices" under Competition.

### Plane photos
Planespotters, looked up by the collector one at a time. Their required contact defaults to the
project's GitHub repo (`PLANESPOTTERS_USER_AGENT`), so a fresh clone gets photos with no setup. Airframes someone is viewing go first: the
API pushes unchecked hexes onto Redis `photo:priority` (once per 10 min each). No photo under the
transponder code: try the registration. "No photo" results are rechecked after 14 days. Until an
airframe has its own photo, the API lends one of the same type (and airline when possible), marked
`similar`; the card says "Similar plane". A photo that fails to load is retried once after 3 s,
and a failed one never sticks to a card that is later shown a different photo (2026-12-11).

### External APIs
The API and collector resolve hosts IPv4-first (`dns.setDefaultResultOrder('ipv4first')`, added
2026-12-10): the Planespotters photo CDN lists an IPv6 address first, and on a network where IPv6
doesn't route, Node's fetch hung 10 s on it and every photo failed.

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
- **User:** `users` (Clerk id), `catches`, `user_badges`, alert prefs on `users`, `challenge_completions` (daily challenge bonuses paid), `area_sightings` (local rarity counts), `users.time_zone`, `airport_builds` (plot, piece, level), `airport_spots` (gate → catch) for My Airport (`airport_meta` is unused, kept so it isn't dropped)

---

## 5. API (planned, week 2+)

| Method | Path | Purpose |
|---|---|---|
| GET | `/live?lat&lon&radiusKm` | Live airliners near a point, with rarity |
| GET | `/aircraft/:hex` | Aircraft detail |
| POST | `/catches` | Catch a plane (server re-checks distance) |
| POST | `/pilots/link-code`, `/pilots/link` | One-time code to play as you on another device |
| GET | `/pilots/:id/catches` | Every catch the server has, to fill the hangar on any device |
| GET | `/leaderboard?period&pilotId`, `/pilots/peek/:key/hangar` | Board (opaque keys, never ids) and a read-only hangar peek |
| GET, POST | `/chat` | Global chat (each message lasts 6 h); send a line or share a catch |
| POST | `/chat/react` | Add or take back an emoji reaction on another pilot's message |
| GET, POST | `/pilots/:id/airport`, `/airport/build`, `/airport/park` | My Airport: state, build or upgrade, park a plane |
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
