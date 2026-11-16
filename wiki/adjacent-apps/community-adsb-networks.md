# Community ADS-B networks (FlightAware feeders, ADS-B Exchange)

> Sources: FlightAware ADS-B page, Unknown; ADS-B Exchange home page, Unknown
> Raw: [FlightAware ADS-B feeder program](../../raw/flight-tracking/flightaware-ads-b-feeder-program.md); [ADS-B Exchange home page](../../raw/flight-tracking/ads-b-exchange-home-community-network.md)
> Updated: 2026-11-16

## Overview

All live flight maps, including the feeds Tailwind uses, rely on volunteers running home ADS-B receivers. FlightAware rewards feeders with a free premium account and station stats. ADS-B Exchange markets itself as community-built and unfiltered. Both show that contributing hardware is a hobby in itself, and that recognition (stats, perks, being "on the map") motivates people.

## How ADS-B works (background)

- Aircraft broadcast identification and position on 1090MHz or 978MHz, receivable within line of sight, "a maximum of 300mi / 480km at cruise."
- "Approximately 70% of airliners around the world and 10% of private jets currently have ADS-B, whereas nearly 100% have Mode S." Mode S aircraft can be located by MLAT when three or more receivers hear them.

## FlightAware's feeder program

- Build a receiver "For under USD$100 / EUR€80" with a Raspberry Pi and a USB ADS-B dongle running dump1090 and PiAware.
- **Thank-yous to feeders:**
  - live data from their own device
  - "Data from local device highlighted on FlightAware track logs"
  - "Detailed statistics on site performance"
  - "A free Enterprise Account (USD99.95/mo value)"
- It lists regions that still lack coverage. New sites help even where coverage exists, improving "low-altitude coverage."

## ADS-B Exchange

- "Powered by over 25,000 receivers and trusted by more than 11 million users worldwide." Positions are "updated every 500 milliseconds."
- Shows "all aircraft broadcasts as received." Its menus include "Interesting Map Activity," "Most Watched" and "Close Calls," plus a camera app, Tailvision ("Point, Scan. Know.").
- "The map exists because the community built it." It makes money from enterprise data subscriptions, with a Community Platform for individuals.

## Ideas for Tailwind

- A "Feeder" badge or perks for players who run a receiver. Their station could even become a special zone.
- *Interesting now* or *Most watched* lists are proven draws. Tailwind's bounties and Incoming list are a game version of this.
- Tell Tailwind's own story honestly: it runs on free community data (adsb.fi, adsb.lol), so credit the community in the app.
- Coverage gaps mean some low-altitude planes vanish near airports. Explain this rather than letting it look like a bug.

## See Also

- [Consumer flight trackers](../competitors/consumer-flight-trackers.md)
