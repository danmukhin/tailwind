# Flight data access and licensing

> Sources: adsb.fi open data terms, Unknown; adsb.lol API docs, sponsor plans and privacy/license pages, Unknown; ADS-B Exchange data products page, 2026-03-05; ADS-B Exchange developer hub, 2026-04-01; OpenSky Network terms of use and REST API docs, Unknown; FlightAware AeroAPI page, Unknown; FAA releasable aircraft database page, 2025-05-13
> Raw: [adsb.fi terms](../../raw/flight-data/adsbfi-open-data-api-terms.md); [adsb.lol limits and license](../../raw/flight-data/adsblol-api-limits-and-license.md); [adsb.lol sponsor plans](../../raw/flight-data/adsblol-sponsor-plans.md); [adsb.lol privacy and license](../../raw/flight-data/adsblol-privacy-and-license.md); [ADS-B Exchange data products](../../raw/flight-data/2026-03-05-adsbexchange-enterprise-data-products.md); [ADS-B Exchange community API](../../raw/flight-data/2026-04-01-adsbexchange-community-api-developer-hub.md); [OpenSky terms](../../raw/flight-data/opensky-terms-of-use-data-license.md); [OpenSky REST API](../../raw/flight-data/opensky-rest-api-limits-and-credits.md); [FlightAware AeroAPI](../../raw/flight-data/flightaware-aeroapi-pricing-tiers.md); [FAA aircraft registry download](../../raw/flight-data/2025-05-13-faa-releasable-aircraft-database-download.md)
> Updated: 2026-11-16

## Overview

Any Tailwind product depends on live flight data, and **the licence decides what you may build**.
- **Fine for a class project, not for a product:** Tailwind's main source today, adsb.fi, is "for personal, non-commercial use only." The ADS-B Exchange community API and OpenSky are non-commercial too.
- **Workable for a product:** adsb.lol (ODbL licence, cheap paid tiers) and FlightAware AeroAPI Standard (paid, allows consumer apps).
- **Free for any use:** the FAA aircraft registry.

## Source by source

| Source | Cost and limits | What it allows |
|---|---|---|
| **adsb.fi** (Tailwind's current primary) | Public endpoints "1 request per second" | "personal, non-commercial use only. You may not license, sell, rent, or lease any part of the data." Must cite adsb.fi. "Please contact us if you have commercial or higher request rate requirements." |
| **adsb.lol** (Tailwind's fallback) | No key: "500 requests/day per IP." Free keys: adhoc "1,000/day," feeder "7,200/day." Sponsor plans from €20 a month (24,000 requests/month) to €999 a month | "license: ODbL 1.0." SLA is an "add-on on request, not included." Data freshness 0.5 s. |
| **ADS-B Exchange** community API | $10/mo for 10,000 requests | "built for non-commercial use." Commercial use means enterprise products: "minimum annual commitments," price on request |
| **OpenSky Network** | Daily credits: 400 anonymous, 4,000 standard user, 8,000 active feeder. Tracks no older than 30 days | "Any use by a for-profit or commercial entity requires written permission." Operational use "in a live product, service, or automated system" needs a written agreement |
| **FlightAware AeroAPI** | Personal: "up to $5 free per month." Standard: "$100/month" minimum. Premium: "$1,000/month" minimum. Example fees: $0.005/result set for one flight, $0.050 for searches | Personal: no business use. Standard: business and B2C allowed. Premium: B2B too |
| **FAA aircraft registry** | Free "60MB" download, "refreshed daily at 11:30 pm central time" | A public government dataset. Owners can withhold personal info under "49 U.S.C. § 44114(b)" |

On adsb.lol's licence: ODbL is the licence OpenStreetMap uses. It generally allows commercial use with attribution and share-alike on derived databases. That's an interpretation of the licence name, not a statement from adsb.lol, so check it before relying on it.

## What this means for a Tailwind product

- **Class project and personal use:** the current setup is fine. Credit adsb.fi and adsb.lol in the app, as their terms require.
- **To charge money or run as a real product:**
  1. Make adsb.lol the primary source. The free key covers testing; the €20 to €50 a month tiers cover a small product. Contact adsb.fi for commercial terms, or drop it.
  2. Keep the FAA registry for aircraft age and owner type: it's free for any use.
  3. If routes and schedules matter (inbound-plane tracking, delays), budget for FlightAware AeroAPI Standard (from $100 a month).
- Avoid OpenSky and ADS-B Exchange community data for anything commercial.

## See Also

- [Product directions for Tailwind](../strategy/product-directions.md)
- ["Plane overhead" home displays](../product-landscape/overhead-displays.md) (displays pay for commercial route data)
- [Community ADS-B networks](../adjacent-apps/community-adsb-networks.md)
