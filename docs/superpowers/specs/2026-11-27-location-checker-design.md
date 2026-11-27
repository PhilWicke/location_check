# Location Checker: design (short)

Date: 2026-11-27. Status: approved in conversation.

## Intent

Flat hunting in Berlin. For every candidate flat the owner currently types the
address into Google Maps several times to compare it with the current home.
This page does that in one step: type an address, get two traffic lights that
say whether the new place is as well located as the current home.

## Goals

- One input (a Berlin address), one click, results in a few seconds.
- Travel times from the new address to **work**
  and to **Berlin Hauptbahnhof**, for public transport, bike and walking.
- Two traffic lights: work (main, large) and Hbf (secondary, smaller).
- A small table per mode: new time vs. today's time, with the difference.
- One-click "Open in Google Maps" links for each destination and mode.

## Non-goals

- Address suggestions while typing.
- Anything outside the VBB area (the transit source covers Berlin/Brandenburg).
- Saving or sharing past checks.

## Anti-goals (failure even if it works)

- The home address appears anywhere in the repo, its history or the page.
- Anything that needs an account, an API key or a billing method.

## Constraints

- Static site on GitHub Pages (public repo PhilWicke/location_checker), no build step.
- Free services only, called directly from the browser (both send `Access-Control-Allow-Origin: *`):
  - Public transport and address lookup: BVG HAFAS via `https://v6.bvg.transport.rest`.
  - Bike and walking: FOSSGIS OSRM, `https://routing.openstreetmap.de/routed-bike` and `/routed-foot`.
- Light use (up to ~50 checks/day); both services are community-run and can be down at times.
- OSM attribution in the footer.

## Approaches considered

1. **Google Routes API from the page, key locked to the Pages URL with a daily cap.**
   Rejected: Google requires a billing account even inside the free usage; the owner can't use a billed service.
2. **Google key behind a proxy (Cloudflare Worker).** Rejected for the same billing reason, plus a second service to maintain.
3. **Free open-data services (chosen).** BVG/VBB timetables (the same data Google uses for Berlin transit) and OSM routing.
   No account, no key, no cost. Times can differ from Google by a minute or two, mostly for bike; Google stays one click away via plain Maps links.

## How it works

- **Address lookup:** BVG `/locations?addresses=true&stops=false&poi=false&results=1`. The first hit is used, and the matched address is shown so the user can spot a wrong match.
- **Destinations** are fixed coordinates: work 52.504, 13.340; Hbf stop `900003201` (52.525607, 13.369072).
- **Public transport:** BVG `/journeys` with a departure on the next weekday (Mon to Fri, from tomorrow on) at 08:30 Berlin time; the shortest of the returned journeys counts (first departure to last arrival, walking legs included).
- **Bike / walk:** OSRM `/route/v1/driving/{lon,lat};{lon,lat}?overview=false`, duration in seconds.
- **Today's reference:** a one-off local script reads the home address from a gitignored file, runs the same lookups and writes `reference.js` with whole minutes only (no coordinates, no distances).
- **Lights:** per destination, the "commute" is the faster of public transport and bike. Delta = new minus today.
  - Work: green ≤ +3 min, yellow ≤ +10 min, red beyond.
  - Hbf: green ≤ +5 min, yellow ≤ +15 min, red beyond.
  - If one of the two modes fails, the light uses the other and says so; if both fail, the light stays grey with the error.
- Walking is shown in the table but doesn't drive the lights.

## Left to the builder

Visual design (neutral, personal tool, no company branding), wording, error copy,
module layout, tests for the pure logic.
