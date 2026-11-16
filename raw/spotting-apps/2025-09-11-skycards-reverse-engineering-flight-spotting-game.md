# SkyCards, ground truth: reverse‑engineering a flight‑spotting game

> Source: https://jonlu.ca/posts/skycards
> Collected: 2026-11-16
> Published: 2025-09-11

Automating SkyCards, the FlightRadar24 plane‑spotting game

TL;DR - I reverse‑engineered SkyCards, a game that turns live flight spotting into a collectible. This post walks through intercepting traffic, reading a React Native + Hermes bundle, finding a native request‑signing bridge, and wiring up a small client that talks to FlightRadar24's protobuf/gRPC endpoints to automate captures.

## SkyCards in a nutshell

SkyCards takes the plane‑spotter vibe and turns it into a collection loop. The app shows live flights near you with a rarity score. You pick one, jump into a mini‑game, and try to "photograph" the aircraft as it crosses the frame. If roughly ≥90% of the plane is inside the shot, you capture it. Captures store tail number, model (e.g., "Boeing 787"), route, and a timestamp. Rarer flights give more XP. You have a camera with a limited number of shots that refresh over time (with optional in‑app purchases for more).

Once you tap a plane, you see its card and can decide whether to try a capture.

If you try to capture it, you play a mini‑game: the plane flies across the screen and you snap the photo when it's fully in frame.

On success, you get a confirmation screen and the flight is added to your collection.

## Digging into the app

[...]

When you attempt a capture, two client actions pop out immediately:
Spend camera shot - decrements your shot inventory.
Register capture - sends the result (selected flight, "% in frame," and some metadata).

Notably, the captures endpoint was separate from the consume (shot‑spend) endpoint and didn't validate against a prior consume call. Practically, you could sinkhole the consume endpoint and never burn shots.

The mini‑game itself runs client‑side; "how much of the plane is in frame" ultimately becomes a number in the request body, seen below. coverage represents the percent of the plane in the shot, and cloudiness captures how cloudy the frame is (which affects score/XP).

```
{
"sub": "your-user-id",
"iat": 1757403992,
"data": {
"alt": 3000,
"speed": 0,
"reg": "SKY-CARDS",
"callsign": "ONBOARDING",
"associatedAirportId": 3147,
"flightId": 1,
"track": 45,
"icon": 0,
"status": 0,
"timestamp": 1757403964331,
"onGround": false,
"source": 0,
"model": "B738",
"xp": 1380,
"xpUserBonus": 1700,
"coverage": 100,
"cloudiness": 85,
"glow": false,
"coins": 1,
"newAirport": false
}
}
```

## Registering the capture (signing)

The register endpoint was the interesting one: a single POST with a signed JSON payload.

The server wouldn't accept unsigned register requests, so it was time to fire up the decompiler.

[...]

## Architecture tour: React Native + Hermes (and how I read it)

The app is React Native using Hermes. [...]

## Where the heavy lifting happens: the native bridge for signing

React Native calls into a native "request signer." On Android, that's implemented in Java/Kotlin (visible as smali/Java in the APK). The signer generates a compact, JWT‑like token over the JSON payload using HS256, which the server verifies.

[...]

## Signing the request

Once we had the secret, reimplementing the signature logic became trivial.

[...]

We could now succesfully submit any plane capture we wanted. The server would respond with a success message and add the flight to our collection.

## Flight data side‑quest: protobuf/gRPC and a tiny client

SkyCards needs a list of nearby flights. FlightRadar24's web stack uses gRPC‑Web with protobuf for flight lists. The community has reverse‑documented enough message shapes from the web UI artifacts to be useful.

[...]

## Putting it together: a simple automation loop

[...]

I ran this for a bit and, less than an hour later, received an email saying I was banned for terms‑of‑service abuse. Fair. The point was the tour through the stack and to see if I could, not botting.
