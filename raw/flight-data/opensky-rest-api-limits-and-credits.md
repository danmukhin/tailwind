# OpenSky REST API

> Source: https://openskynetwork.github.io/opensky-api/rest.html
> Collected: 2026-11-16
> Published: Unknown

The root URL of our REST API is:

https://opensky-network.org/api

There are several functions available to retrieve state vectors, flights and tracks for the whole network, a particular sensor, or a particular aircraft. Note that the functions to retrieve state vectors of sensors other than your own are rate limited (see Limitations).

Note

Routes, ADS-C and MLAT data are currently not available through the REST API. State vectors therefore do not contain MLAT positions (position_source 2). ADS-C and MLAT state vectors are available through Trino in the tables readsb_adsc_sv and readsb_mlat_sv.

[...]

### Authentication

OpenSky exclusively supports the OAuth2 client credentials flow. Basic authentication with username and password is no longer accepted.

[...]

### Limitations

Anonymous users (unauthenticated, bucketed by IP):

- Only the most recent state vectors are available - the time parameter is ignored.
- Time resolution is 10 seconds: \(now - (now\ \bmod\ 10)\).

Authenticated users:

- State vectors up to 1 hour in the past. Requests with \(t < now - 3600\) return 400 Bad Request.
- Time resolution is 5 seconds: \(t - (t\ \bmod\ 5)\).

Note

You can retrieve state vectors from your own receivers without any credit cost or time restriction. See Own State Vectors.

### API Credits

All endpoints consume credits except /states/own. Credits are tracked in three independent buckets - one each for /states/*, /tracks/*, and /flights/*. Spending credits on one endpoint has no effect on the others.

Credit quotas by tier - per endpoint (states, tracks, and flights each have their own independent quota):

| Tier | Credits | Refill |
| --- | --- | --- |
| Anonymous | 400 | Daily |
| Standard user | 4,000 | Daily |
| Active feeder (≥30% uptime/month) | 8,000 | Daily |
| Licensed user | 14,400 | Hourly |

Note

Active feeder status is recalculated every 2 hours. Tier upgrades take effect after ~50 requests. To confirm you are receiving the 8,000-credit allowance, check that X-Rate-Limit-Remaining exceeds 4,000 at the start of a day.

Credit cost - ``/states/all`` (bounding box area in sq° = latitude range × longitude range):

| Bounding box area | Credits |
| --- | --- |
| ≤ 25 sq° or serial-only query | 1 |
| 25 – 100 sq° | 2 |
| 100 – 400 sq° | 3 |
| > 400 sq° or global | 4 |

Credit cost - ``/flights/*`` and ``/tracks/*`` (by day partitions - calendar day boundaries crossed by the time range):

| Partitions | Credits |
| --- | --- |
| Live / < 24 h | 4 |
| 1 – 2 | 30 |
| 3 – 10 | 60 × N |
| 11 – 15 | 120 × N |
| 16 – 20 | 240 × N |
| 21 – 25 | 480 × N |
| > 25 | 960 × N |

When credits are available, X-Rate-Limit-Remaining shows your remaining balance. When exhausted, the API returns 429 Too Many Requests and X-Rate-Limit-Retry-After-Seconds indicates how many seconds to wait.

[...]

### Limitations

It is not possible to access flight tracks from more than 30 days in the past.

[...]
