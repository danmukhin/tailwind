# Product directions for Tailwind

> Sources: [Aircraft noise and flight-path changes](../product-needs/airport-noise.md); [Traveler needs](../product-needs/traveler-needs.md); [Spotter and tracker-user needs](../product-needs/spotter-needs.md); ["Plane overhead" home displays](../product-landscape/overhead-displays.md); [Aircraft noise tools](../product-landscape/noise-tools.md); [Turbulence forecast apps](../product-landscape/turbulence-apps.md); [Pilot and drone tools](../product-landscape/pilot-and-drone-tools.md); [Flight data access and licensing](../flight-data/data-sources.md); [Consumer flight trackers](../competitors/consumer-flight-trackers.md); [Flighty](../competitors/flighty.md)
> Archived: 2026-11-16

## Overview

The research points to one clear gap: **understanding the sky above a specific home over time.**
- **Displays:** home displays show only the plane overhead right now.
- **Noise tools:** they either spam complaints (Airnoise) or serve airports (WebTrak).
- **Trackers:** they're map-first and increasingly ad-heavy.

Tailwind already collects live traffic, altitude and history per home. A resident-first "home sky" product is the strongest fit. A spotter mode (rare-plane alerts) is a good secondary audience.

## Candidates compared

| Direction | Who it serves | Evidence of need | Competition | Fit with Tailwind's code | Data needs | Size |
|---|---|---|---|---|---|---|
| **1. Home Sky:** what flies over my home, patterns, changes, evidence | Residents under flight paths; curious households | FAA: 26,390 complaints in 2024. Sonoma: ~1,000 to 30,000 after a path change. Palm Springs residents asking for public data | Airnoise (complaint spam), WebTrak (airport-side), displays (no history) | **High:** home, live traffic, altitude, sightings and traffic history already exist | Live ADS-B only; adsb.lol paid tier for production | M |
| **2. Spotter alerts and day sheet** | Plane spotters, aviation fans | Forum asks for rule-based alerts at a hobbyist price, "I would pay something for this" | FR24/FlightAware (expensive, ad-heavy) | **High:** rare-plane alerts and rarity exist | Live ADS-B; schedules help (AeroAPI) | S–M |
| **3. Is my plane coming?** (inbound aircraft) | Travelers | Frequent flyers track inbound planes by hand across 3+ sites | Flighty, FR24, airline apps | Medium: need the flight-number to aircraft link | Schedules/routes: AeroAPI Standard from $100/month | M |
| **4. Calm flight companion** | Fearful flyers (~1 in 5) | Turbli users call it "Life-changing"; SkyGuru, Flying Calmly | Turbli, Flying Calmly, SkyGuru | Low: needs weather and turbulence models | Weather data plus schedules | L |
| **5. Smart-display software** (any screen becomes a FlightWall with memory) | Display buyers, DIY fans | FlightWall: 1177 reviews, NearestPlane: 3,000+ displays, Avioframe: 525% funded | Hardware makers | High: the web app is already the display | Live ADS-B; routes from a paid source | S |

## Recommendation: Home Sky (with a spotter mode)

**One-line pitch:** *Know your sky. See every plane over your home, when it gets busy, what changed, and how to be heard.*

- **For residents:**
  - live "what just flew over?"
  - a daily, weekly or monthly overflight report: counts by hour, lowest altitudes, loudest aircraft types, night flights
  - **flight-path change alerts** that compare before and after
  - a **well-documented report** for the airport, the FAA or elected officials. This is deliberately not one-click spam, which the FAA ignores.
- **For enthusiasts (spotter mode):** rare and notable planes over your home, rule-based alerts, and a weekly "best of my sky" summary. This is a calmer version of what Tailwind already has.
- **For a big screen:** a full-screen "home display" view for an old tablet or TV, as the software version of a $175 FlightWall, with history.

**How it could make money later:**
- Free for individuals.
- Paid neighbourhood or council reports, like Aloft's free-for-individuals, paid-by-organizations model.
- Optionally a small supporter tier.

**First data step:** move to adsb.lol as the primary source; adsb.fi is non-commercial. Add credit for both in the app.

## What to keep from the game

- The radar scope, map, home location, zones (as "areas I care about"), rarity and rare-plane alerts all carry over.
- Catching, XP, boosts and sets can become an optional "spotter" layer or be dropped. The product shouldn't depend on them.

## See Also

- [How Tailwind differs](differentiation.md)
- [Idea bank](idea-bank.md)
