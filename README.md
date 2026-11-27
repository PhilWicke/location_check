# Location Checker

A small page for flat hunting in Berlin. Type an address and it compares the location with my current home on three traffic lights:

1. **Work**: public transport, bike and walking.
2. **Berlin Hauptbahnhof**: same three modes, counts for less.
3. **Cottbus Hbf**, door to door by public transport, averaged over the coming months so track closures count. Counts least.

Live: https://philwicke.github.io/location_checker/

The home address is not in this repository. Only the resulting travel times (whole minutes) are stored in `reference.js`.
The work address isn't either: Work is a point rounded to 3 decimals (a grid of about 100 m) in `src/config.js`, and the Google Maps links open that same point.

## Traffic lights

Each light compares the new address with today's home. For work and Hbf the comparison uses the faster of public transport and bike; walking is listed but doesn't change the light.

| Light | Green | Yellow | Red |
|---|---|---|---|
| Work | up to 3 min longer | up to 10 min longer | more |
| Berlin Hbf | up to 5 min longer | up to 15 min longer | more |
| Cottbus Hbf | up to 5 min longer | up to 15 min longer | more |

Limits live in `src/config.js`.

## Reading the page

- Every number says what it is: a total is always "N min" at the end of a bar or in a receipt; a difference is always "N min longer" or "N min shorter".
- Each light has a receipt that names both sides and the way of travel each one used (for example 33 min by public transport from the new address, minus 15 min by bike from the current home, Difference 18 min longer), a reason line naming the limit that decided it, and the limits with the active one in bold.
- Public transport, bike and walking each get a pair of bars on one shared minute axis: thin grey for the current home, thick ink for the new address, hatched where the new address takes longer. The two bars the light compares are tagged "quickest".
- Cottbus is a step chart over the sample dates (each step as wide as the days it stands for), with the closure periods behind it and estimated times as hollow dots. Tap, point or use the arrow keys to see one date below the chart; all dates are also in a table.
- Theme: Auto (follows the system), Light or Dark, remembered in the browser (`localStorage` key `lc-theme`).

## Data

No API keys, no accounts, no costs.

- Address lookup, public transport and Cottbus trips: VBB timetable via [transport.rest](https://v6.bvg.transport.rest) (community-run). DB's own free endpoint (`v6.db.transport.rest`) no longer exists.
- Bike and walking: OpenStreetMap data, routed by [FOSSGIS](https://routing.openstreetmap.de/about.html).
- Work and Hbf times use the next working day (no weekends or Berlin holidays) at 08:30, and no earlier than 14 Dec 2026, so new checks and the reference both use the 2027 timetable.
- The address you type goes to these two services. Nothing is stored.

Both services are run by volunteers and can be down now and then. A failed lookup shows up as a dash and a note, and the other modes still count.

## Cottbus closures

The Cottbus light samples 18 weekdays between 27 Nov 2026 and 31 Jul 2027 (fastest trip leaving from 06:30). Each sample stands for a number of days, so a long closure weighs more than a short one. Periods, as researched on 27 Nov 2026:

| Dates | Situation | In the timetable? |
|---|---|---|
| until 12 Dec 2026 | Stadtbahn closed to regional trains; RE2 via Ostkreuz runs through to Cottbus | yes |
| 13 Dec 2026 to 11 Dec 2027 | Lübbenau–Cottbus closed (second track). RE20 via Calau, or RE2 to Lübbenau + bus | yes |
| 13–23 Dec 2026, 8–15 Jan 2027 | Extended closure Lübben–Calau: RE20 only to BER, RE2 ends at Lübben, buses onwards | **no**, modelled as RE2 trip to Lübben + 70 min bus (estimate) |
| 18 Feb to 9 Mar 2027 | Single-track running Hbf (lower level)–Südkreuz; RE20 not listed as affected | n/a |
| 19 Apr to 9 Jul 2027 | Grünauer Kreuz closure: restrictions for RE2/RE7 announced, no details yet | no, shown as a note only |

Sources: [DB press release, 12 Oct 2026](https://www.deutschebahn.com/de/presse/presse-regional/pr-berlin-de/aktuell/presseinformationen/Deutsche-Bahn-schafft-mit-zweigleisigem-Ausbau-zwischen-Luebbenau-und-Cottbus-die-Voraussetzung-fuer-einen-Halbstundentakt-14049884), [IHK Cottbus](https://www.ihk.de/cottbus/presse/pressemitteilungen/ersatzverkehr-und-umleiterzuege-zwischen-luebbenau-und-cottbus-7218368), [VBB construction overview](https://www.vbb.de/unterwegs-im-vbb/baustellen-bei-regional-und-s-bahn/), [VBB replacement bus timetable RE2](https://www.vbb.de/fileadmin/user_upload/VBB/Dokumente/Download/fahrplan-ersatzverkehr-re2-luebbenau-cottbus.pdf).

When new closures are announced, add or split samples in `COTTBUS.samples` (`src/config.js`) and regenerate the reference.

## Run it locally

```sh
python3 -m http.server 8765    # then open http://localhost:8765
npm test                       # unit tests, no network
node tests/live.smoke.js "Pariser Platz 1, 10117 Berlin"   # against the real services
```

## Regenerate today's reference times

Put the home address on one line in `home.local.txt` (use an editor rather than `echo`, so it stays out of the shell history; the file is gitignored), then:

```sh
node tools/make-reference.js   # writes reference.js (minutes only, prints nothing about the address)
```

Check with `git diff reference.js` that only numbers changed before committing. Don't run `tests/live.smoke.js` on the home address: it prints the matched address and coordinates.

Regenerate every month or so. The planner keeps adding construction timetables (e.g. details for the Grünauer Kreuz closure); new checks see them straight away, the stored reference only after a rerun.

## Before committing

Both checks read the private strings from gitignored files, so the patterns never get committed. The first prints only a count (expected: 0); the test names only the files, never the strings.

```sh
git add -A && git diff --cached | grep -ciF -e "$(cut -d' ' -f1 home.local.txt | tr -d ,)" -e "$(grep -oE '[0-9]{5}' home.local.txt)"
npm test   # tests/privacy.test.js fails if a tracked file contains a line of work.local.txt
```

`work.local.txt` holds the work street name and postcode, one per line (umlauts and their ae/oe/ue spellings both count). Without the file that test is skipped.

## Fonts

Barlow and Barlow Semi Condensed, SIL Open Font License (`fonts/OFL.txt`), served from this repo.
