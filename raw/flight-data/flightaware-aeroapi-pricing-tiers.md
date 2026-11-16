# AeroAPI | Flight status & tracking data API | FlightAware

> Source: https://www.flightaware.com/commercial/aeroapi/
> Collected: 2026-11-16
> Published: Unknown

# AeroAPI®
## Data as you want it, when you want it.
AeroAPI® is a simple and cost-effective query-based API that delivers data on demand from millions of flight status inputs. With over 60 distinct endpoints, you can customize your data delivery to meet your needs.

# Flight information. On demand. On your budget.
With our usage-based pricing model, you can access accurate and precise aviation data, current and historical. Request data as needed for full control over total cost. Tap into millions of flight status inputs to track everything from ETAs to last position, full track, flight status, ground speed and altitude. You can even set up alerts to be notified of the information you need in real time.

[...]

Historical data
Seamless integration of historical flight data from January 1, 2011 onward along with current and predictive flight data, all from a single API. [...]

# Find the right tier for your needs
Choose the appropriate tier based on your use case and data needs, taking note of limitations on usage and storage restrictions.

### Personal
Storage and distribution of derivative works for personal or academic purposes only.
- Current flight status and tracks

### Standard
Storage and distribution of derivative works for business or business-to-consumer purposes. Everything in Personal tier plus:
- Historical data access
- Flight Alerting
- Email support

### Premium
Storage and distribution of derivative works for business, business-to-consumer commercial purposes, and all Business-to-Business commercial purposes. Everything in Standard tier plus:
- Advanced data sets, including Aireon spaced-based ADS-B
- Foresight Predictions
- Enterprise grade services with both email and phone support

**Personal**

Included APIs
Alerts No
FlightAware Foresight* No
Aireon Space-Based ADS-B* No
Historical Flight Data No
Static maps and imagery Yes* Contact us to enable this feature. Some restrictions for use apply.
Pricing Details
Pricing (View Per-Query Fees) Per-query usage fees (up to $5 free per month, or $10 free per month for ADS-B feeders)
Monthly minimum fee No minimum
Result set rate limit 10 result sets/minute
History Results set rate limit No
Volume Discounting (View Discounting Details) No
Authorized Users
Overview Storage and distribution of derivative works for personal or academic purposes only.
Internal Use for Business No
Commercialization for Business to Consumer (B2C) No
Commercialization for Business to Business (B2B) No
Internal Use for Personal Yes
Academic Yes
General
Up-time guarantee No
E-mail Support No
Phone Support No
Invoicing Available No

**Standard**

Included APIs
Alerts Yes
FlightAware Foresight* No
Aireon Space-Based ADS-B* No
Historical Flight Data Yes
Static maps and imagery Yes* Contact us to enable this feature. Some restrictions for use apply.
Pricing Details
Pricing (View Per-Query Fees) Per-query usage fees (subject to monthly minimum)
Monthly minimum fee $100/month
Result set rate limit 5 result sets/second
History Results set rate limit 500,000 result sets/month
Volume Discounting (View Discounting Details) Yes
Authorized Users
Overview Storage and distribution of derivative works for business or business-to-consumer purposes.
Internal Use for Business Yes
Commercialization for Business to Consumer (B2C) Yes
Commercialization for Business to Business (B2B) No
Internal Use for Personal Yes
Academic Yes
General
Up-time guarantee No
E-mail Support Yes
Phone Support No
Invoicing Available No

**Premium**

Included APIs
Alerts Yes
FlightAware Foresight* Yes
Aireon Space-Based ADS-B* Yes
Historical Flight Data Yes
Static maps and imagery Yes* Contact us to enable this feature. Some restrictions for use apply.
Pricing Details
Pricing (View Per-Query Fees) Per-query usage fees (subject to monthly minimum)
Monthly minimum fee $1,000/month
Result set rate limit 100 result sets/second
History Results set rate limit 500,000 result sets/month
Volume Discounting (View Discounting Details) Yes
Authorized Users
Overview Storage and distribution of derivative works for business, business-to-consumer commercial purposes, and all Business-to-Business commercial purposes.
Internal Use for Business Yes
Commercialization for Business to Consumer (B2C) Yes
Commercialization for Business to Business (B2B) Yes
Internal Use for Personal Yes
Academic Yes
General
Up-time guarantee 99.5%
E-mail Support Yes
Phone Support Yes
Invoicing Available Yes

## Query fees breakdown
### A single query can return multiple results, depending on the call type and input. Pricing is based on result sets, with one set equaling 15 records. Prices may change.

| Function | Pricing |
| --- | --- |
| GET /flights/search — Search for flights | $0.050/result set |
| GET /flights/search/positions — Search for flight positions | $0.050/result set |
| GET /flights/search/count — Get count of flights matching search parameters | $0.020/result set |
| GET /flights/search/advanced — Search for flights using advanced syntax | $0.050/result set |
| GET /flights/{ident} — Get information for a flight | $0.005/result set |
| GET /flights/{ident}/canonical — Get the canonical ident of a flight | $0.001/result set |
| POST /flights/{ident}/intents — Submit a Flight Intent | $0.000/result set |
| GET /flights/{id}/position — Get flight's current position | $0.010/result set |
| GET /flights/{id}/track — Get flight's track | $0.012/result set |
| GET /flights/{id}/route — Get flight's filed route | $0.010/result set |
| GET /flights/{id}/map — Get an image of a flight's track on a map | $0.030/result set |
| GET /foresight/flights/{ident} — Get information for a flight, including Foresight data | $0.015/result set |
| GET /foresight/flights/search/advanced — Search for flights, responses include Foresight data | $0.060/result set |
| GET /foresight/flights/{id}/position — Get flight's current position, including Foresight data | $0.020/result set |
| GET /airports — Get all airports | $0.005/result set |
| GET /airports/nearby — Get airports near a location | $0.004/result set |
| GET /airports/delays — Get delay information for all airports with delays | $0.050/result set |
| GET /airports/{id} — Get static information about an airport | $0.015/result set |
| GET /airports/{id}/canonical — Get the canonical code of an airport | $0.001/result set |
| GET /airports/{id}/nearby — Get airports near an airport | $0.004/result set |
| GET /airports/{id}/delays — Get airport delay information | $0.010/result set |
| GET /airports/{id}/flights — Get all flights for a given airport | $0.020/result set |
| GET /airports/{id}/flights/arrivals — Get flights that have recently arrived at an airport | $0.005/result set |
| GET /airports/{id}/flights/departures — Get flights that have recently departed from an airport | $0.005/result set |
| GET /airports/{id}/flights/scheduled_departures — Get future flights departing from an airport | $0.005/result set |
| GET /airports/{id}/flights/scheduled_arrivals — Get future flights arriving at an airport | $0.005/result set |
| GET /airports/{id}/flights/to/{dest_id} — Get flights with a specific origin and destination | $0.050/result set |

[...]
