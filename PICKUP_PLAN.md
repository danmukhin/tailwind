# Pickup: one link for an airport pickup (working title)

> **One link, shared between the person landing and the person driving.** It tells the driver
> exactly when to leave, and tells the traveler exactly where the car will be.

Draft plan, 2026-11-17. Nothing built yet.

## The problem

Picking someone up at the airport means guessing:
- **The driver** watches a flight tracker, guesses how long the walk and bags take, and either
  circles the airport or waits in the cell phone lot.
- **The traveler** texts "landed", "waiting for bags", "which door?"

Rules of thumb vary widely: about 20 min after landing with carry-on only, 30–40 with checked bags,
an hour or more for international arrivals.

## Who already does what

| Product | What it does | What it doesn't do |
|---|---|---|
| CurbSync (iOS, free; Pro $3.99/mo) | Waits for the flight to land, adds deplaning time, counts down to a leave-by time, shows "GO NOW" | Only the driver uses it. Native iOS app. Only the developer describes how accurate it is |
| Flighty (When to Leave, Nov 2026, Pro) | When *you* should leave for *your own* flight. Flighty Friends shares a friend's flight status | No leave-by time for picking someone up |
| Google Maps | "Arrive by" reminders from live traffic | Not tied to a flight: you type the time yourself |
| Uber / Lyft / limo services | Two-sided pickup coordination: rider status, PIN pickups, baggage updates | Only for rides you pay for, not your mom in her car |
| Just Landed | Used to do pickup timing | Shut down |

**The open gap:** two-sided coordination for friends and family. A plain leave-by timer already exists
(CurbSync).

## What it does (first version)

1. **The traveler makes a pickup:** flight number, date, checked bags or not. They get a link to
   text to the driver. No accounts and no app to install: it's a web page.
2. **The driver opens the link** and sets where they're leaving from. The page shows:
   - "Leave at 4:12 PM", updated as the flight's arrival time changes
   - a countdown, and "Go now" when it's time
   - "Add to calendar" for the leave-by time
3. **The traveler's view of the same link:**
   - flight status
   - "Mom left at 4:14, about 9 min away"
   - which door or zone to walk to
4. **One-tap updates from the traveler:** "Off the plane", "Waiting for bags", "At the curb". Each tap
   moves the driver's timing.
5. **If the driver is early:** the page suggests the cell phone lot and says "head to Door 4 in 6 min".

**How "leave by" is worked out:** landing time + taxi to the gate + getting off the plane (+ bags) + the walk to the
curb, minus the drive with traffic, minus a small buffer.

**First version: St. Louis Lambert (STL) only, domestic flights.** That's where you and your test
users are. Taxi times there can be **measured** from the live plane data Tailwind already collects,
instead of guessed.

## Data

| Need | Source | Notes |
|---|---|---|
| Flight schedule, delays, gate | FlightAware AeroAPI, Personal tier | Small free monthly credit. Personal and academic use only: fine for a class project, not for a public product. Check current pricing |
| Exact landing moment at STL, taxi-in time | Your own ADS-B collector (adsb.fi / adsb.lol) | Free and real time. Tailwind's collector already watches STL |
| Drive time with traffic | Mapbox Directions (`driving-traffic`) | Reported free tier: 100,000 requests a month. Check whether traffic requests are billed separately |
| Address search | Mapbox geocoding | Same account |

## What carries over from Tailwind

- **Reused:** the TypeScript / React / Fastify / Postgres / Redis setup, the ADS-B collector (for
  STL landings and taxi times), and the callsign → airline mapping.
- **Dropped:** the game, the map, Home Sky, rarity, zones.

A new, smaller app in the same monorepo is the quickest route.

## Prove people want it (before and while building)

- **Ask 5–10 people** who picked someone up recently what went wrong: too early, too late, wrong door.
- **Real tests over Thanksgiving** (Nov 25–30): a real pickup is the best test this product can get,
  and the holiday is next week.
- **Measure:** did the driver arrive within 5 minutes of the traveler reaching the curb?

## Build order

| # | Step | Done when |
|---|---|---|
| 1 | Create a pickup from a flight number; shareable link; flight status shown | A real STL arrival shows the correct status |
| 2 | Leave-by time from landing estimate + STL constants + drive time | Leave-by changes when the flight's ETA changes |
| 3 | Traveler buttons and the driver's "on my way"; both see each other's status | Two phones on one link stay in sync |
| 4 | Measured STL taxi-in times from your ADS-B data | Leave-by uses real STL numbers, not guesses |
| 5 | Countdown, "Go now", calendar file, cell phone lot advice | A full test pickup runs end to end |

## Risks and open questions

- **Reminders when the page is closed.** A web page can't buzz your phone unless it's open, and you chose no
  push services. Options: a calendar entry for the leave-by time, keeping the page open, or later a
  text message service (costs money). **Your call.**
- **CurbSync exists.** The difference has to stay real: two-sided, no install, free, STL-accurate.
- **Data licences.** AeroAPI Personal and adsb.fi are fine for a class project. A public launch needs paid
  tiers.
- **Deadline.** The build order fits only if the remaining weeks allow. Step 5 can be cut.

## Sources

- CurbSync: [site](https://ethancarroll.github.io/CurbSync-Site/), [App Store](https://apps.apple.com/ca/app/curbsync/id6761316966)
- Flighty When to Leave: [help](https://flighty.com/help/when-to-leave-for-airport), [Euronews, Nov 2026](https://www.euronews.com/2026/11/12/when-should-you-leave-for-the-airport-this-app-can-tell-you-exactly-when); Flighty Friends: [help](https://flighty.com/help/flighty-friends)
- Just Landed shut down: [MetaFilter](https://ask.metafilter.com/334820/Just-Landed-replacement)
- Google Maps reminders: [Tom’s Guide](https://www.tomsguide.com/phones/never-be-late-lose-your-car-or-stress-about-parking-again-3-google-maps-features-i-swear-by)
- Rideshare pickup coordination: [Lyft airport feature](https://www.fox5ny.com/news/lyft-rolls-out-feature-to-make-airport-pickups-faster), [PIN pickups](https://therideshareguy.com/airport-pin-pickups/), [Limo Anywhere](https://kb.limoanywhere.com/docs/airport-passenger-assistance/)
- Pickup rules of thumb: [Consumerist](https://consumerist.com/2012/01/02/how-to-win-at-the-airport-pick-up-game)
- Data: [FlightAware AeroAPI](https://flightaware.com/commercial/aeroapi/), [Mapbox pricing summary](https://www.woosmap.com/blog/mapbox-pricing)
