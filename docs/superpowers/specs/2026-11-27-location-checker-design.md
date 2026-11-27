# Location Checker: design (short)

Date: 2026-11-27. Status: approved in conversation.

## Intent

Flat hunting in Berlin. For every candidate flat the owner currently types the
address into Google Maps several times to compare it with the current home.
This page does that in one step: type an address, get three traffic lights that
say whether the new place is as well located as the current home.

## Goals

- One input (a Berlin address), one click, results in a few seconds.
- Travel times from the new address to **work**
  and to **Berlin Hauptbahnhof**, for public transport, bike and walking.
- Three traffic lights: work (main, large), Hbf (secondary, smaller), Cottbus Hbf door to door (least weight, smallest).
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
- **Destinations** are fixed coordinates: work is a point rounded to 3 decimals (see `src/config.js`); Hbf stop `900003201` (52.525607, 13.369072).
- **Public transport:** BVG `/journeys` with a departure on the next working day (Mon to Fri, no Berlin holidays, from tomorrow on, and not before 2026-12-14 so both sides use the 2027 timetable) at 08:30 Berlin time; the shortest of the returned journeys counts (first departure to last arrival, walking legs included).
- **Bike / walk:** OSRM `/route/v1/driving/{lon,lat};{lon,lat}?overview=false`, duration in seconds.
- **Today's reference:** a one-off local script reads the home address from a gitignored file, runs the same lookups and writes `reference.js` with whole minutes only (no coordinates, no distances).
- **Lights:** per destination, the "commute" is the faster of public transport and bike. Delta = new minus today.
  - Work: green ≤ +3 min, yellow ≤ +10 min, red beyond.
  - Hbf: green ≤ +5 min, yellow ≤ +15 min, red beyond.
  - If one of the two modes fails, the light uses the other and says so; if both fail, the light stays grey with the error.
- Walking is shown in the table but doesn't drive the lights.

## Third light: Cottbus Hbf (added 2026-11-27)

- Door-to-door public transport from the address to Cottbus Hauptbahnhof (VBB stop `900470000`).
  The owner asked for DB services; DB's free API (`v6.db.transport.rest`) no longer exists (no DNS record),
  so the VBB planner stands in (approved). It covers all regional and long-distance trains in Berlin/Brandenburg
  and already holds the timetable through summer 2027.
- Track closures over the next 8 months are captured by sampling: fixed weekday dates from Dec 2026 to end of
  July 2027 (one every two weeks, plus extra dates inside known closure periods). Each sample carries the number
  of days it stands for; the score is the day-weighted average.
- Per sample: fastest connection departing from 06:30 Berlin time (results=4), door to door.
- Like for like: only dates that are still in the future and exist in the home reference are compared.
- The page shows which line and Berlin station the trip boards at (the planner chooses Ostkreuz, Südkreuz,
  Hbf, Potsdamer Platz, Königs Wusterhausen etc. itself) and a month-by-month row.
- Lights: green ≤ +5 min, yellow ≤ +15 min, red beyond. Visually the smallest of the three. If fewer than 75% of
  the remaining days answered, the light stays grey ("incomplete") instead of judging on a few dates.
- Extended-closure dates (13–23 Dec 2026, 8–15 Jan 2027) are not in the planner yet: modelled as the planner's trip
  to Lübben Bahnhof, dropping trips that arrive there on RE7/RE20 (both cut back in those weeks), plus 70 min bus.
- Findings that shaped this: from the 13 Dec 2026 timetable the RE2 no longer runs direct from Ostkreuz
  (107–117 min with a change), while RE20 runs Hbf (tief) – Potsdamer Platz – Südkreuz – BER – Cottbus
  (99 min from Südkreuz).

## Left to the builder

Visual design (neutral, personal tool, no company branding), wording, error copy,
module layout, tests for the pure logic.
