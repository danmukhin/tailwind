# Skycards (Flightradar24)

> Sources: Flightradar24 / Ian Petchenik, 2024-12-04; Apple App Store listing, Unknown; Jon Luca (jonlu.ca), 2025-09-11
> Raw: [FR24 launch post](../../raw/spotting-apps/2024-12-04-skycards-collectible-aviation-card-game-fr24-blog.md); [App Store listing and reviews](../../raw/spotting-apps/skycards-app-store-listing-and-reviews.md); [Reverse-engineering post](../../raw/spotting-apps/2025-09-11-skycards-reverse-engineering-flight-spotting-game.md)
> Updated: 2026-11-16

## Overview

Skycards is Flightradar24's own plane-catching game and the closest direct competitor to Tailwind. Players see live traffic near them, tap a plane, play a framing minigame to "photograph" it, and add it to a card deck. It layers battles, levels, coins, travel to other airports and seasons on top. It has the world's best flight data behind it, but its September 2025 "Season 1" update angered core players by resetting collections and squeezing rewards.

## How it plays

- **Core loop:** live traffic near you; tap an aircraft; a capture window opens; keep the aircraft inside the framing box; when it turns green, hit capture. You can save the card or retry for a better result.
- **Capture rule:** per the reverse-engineering post, roughly ≥90% of the plane must be in frame. Captures store tail number, model, route and a timestamp.
- **Rarity:** flights show a rarity score; rarer flights give more XP.
- **Scarce shots:** a camera with a limited number of shots that refresh over time, with in-app purchases for more.
- **Card upgrades:** catching the same model many times upgrades its card.
- **Battles:** card battles against other players for coins.
- **Progression:** levels unlock more photos, coin bonuses and new game modes; avatar apparel.
- **Spending coins:** a bigger radar, travel to other destinations to catch their aircraft, extra photos.
- **Leaderboard:** per airport ("reach the top of the airport leaderboard").
- **Later additions (version history):**
  - fleets, with progress tracked down to each aircraft, and fleet trophies
  - card tiers in the "Airpedia" aircraft guide
  - a count of how many times a flight has been caught
  - map markers highlighted when other users capture a flight
  - share-a-live-flight links
  - a retired-aircraft category

## Why players like it

- The creator, Olov Lindberg, on live data: "If you don't catch the aircraft close to you, it will get away. It gives a sense of urgency that is hard to get in other games."
- Reviewers describe being "hooked" because it combines collecting with aviation. One wrote that "most of us just wanna catch planes like Pokémon."
- A popular strategy the creator describes: buy the two-hour "infinite photos" upgrade and travel to a busy airport.

## Monetization

- Free with ads and in-app purchases:
  - 10 coins $0.99
  - 100 coins $2.99
  - 500 coins $9.99
  - "Business Class" $19.99
- App Store rating 3.7 from 2K ratings. Its location notice says it may use location even when it isn't open.

## Weaknesses and complaints

- **Season resets:** "Season 1" (September 2025) treated every plane as new again and locked old achievements mid-progress. "Season 1 Ruined This Game"; "all that work I put in to it was for nothing."
- **Harsher scoring:**
  - Near-perfect catches stopped paying.
  - Previously one coin each for 100% framing or 0% clouds; now 2 coins for both "or nothing at all."
  - Imperfect shots lose XP.
- **Pay pressure:** short, expensive items ("5 minutes of blue sky") and paid card refuelling for battlers. Reviewers suspect it's meant to push coin purchases.
- **Unfair battles:** a commenter says battles are unwinnable against players with "a crap ton of XP on a card."
- **Unclear rules:** an early commenter asked for basic instructions on "how the scoring works."
- **Requests:**
  - airline fleet percentages ("Tracking down that elusive Ryanair 737-800!!!")
  - airline card decks with silver and gold levels
  - Discord leaderboards
- **Trusts the phone:** the minigame score is computed on the device and sent as numbers (`coverage`, `cloudiness`, `xp`, `coins`). The shot-spend call was separate and unchecked, so a determined user could submit any capture. The author was banned within an hour.

## What Tailwind should take from this

- Never reset or relabel a player's lifetime collection. Seasons, if any, should add, not wipe.
- A near miss should earn less, not cost XP.
- Boosts should be earned in play, not something you have to buy.
- Explain scoring openly.
- Validate catches on the server. Tailwind already rolls the catch server-side and checks the plane is inside an active zone.
- Ideas worth adapting:
  - airline-fleet progress
  - "caught N times" counts
  - seeing when friends catch a plane
  - shareable plane links

## See Also

- [Consumer flight trackers](consumer-flight-trackers.md)
- [Flighty](flighty.md)
- [Miles at Sea](../adjacent-apps/miles-at-sea.md)
- [Spotting logbooks](../adjacent-apps/spotting-logbooks.md)
