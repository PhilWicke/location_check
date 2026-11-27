# Location Checker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static GitHub Pages site where anyone types a Berlin address and gets two traffic lights (work, Berlin Hbf) comparing its public transport / bike / walking times with the current home.

**Architecture:** Plain ES modules, no build step, no dependencies. Pure logic (departure time, lights, journey parsing) is unit-tested with `node --test`; network calls go through an injectable `fetchFn` so the same code runs in the browser and in a one-off Node script that produces the home reference times.

**Tech Stack:** HTML/CSS/vanilla JS (ES modules), Node 25 `node:test` for tests, BVG HAFAS via `v6.bvg.transport.rest`, FOSSGIS OSRM via `routing.openstreetmap.de`.

**Spec:** `docs/superpowers/specs/2026-11-27-location-checker-design.md`

## Global Constraints

- The home address never appears in any committed file, commit message or the page. It lives only in `home.local.txt` (gitignored). `reference.js` holds whole minutes only.
- No API keys, accounts or paid services.
- Work: a point rounded to 3 decimals, in `src/config.js` (the street address is not kept in the repository). Hbf: stop `900003201`, coords 52.525607, 13.369072.
- Transit departure: next weekday (Mon to Fri) strictly after today's Berlin date, 08:30 Europe/Berlin.
- Thresholds: work green ≤ +3, yellow ≤ +10, red > +10; Hbf green ≤ +5, yellow ≤ +15, red > +15 (minutes vs today).
- Commute = faster of transit and bike; walking is shown, never drives a light.
- Every network call times out after 15 s.
- Neutral styling, no company branding. Footer credits OpenStreetMap contributors, FOSSGIS and VBB/BVG.
- Commits use the repo-local identity (`Philipp Wicke <22796637+PhilWicke@users.noreply.github.com>`).

## Review Focus

1. Typo or address outside the VBB area: geocoder returns nothing → clear "address not found" message, no lights. (Task 2 test `geocode throws NotFound on empty result`.)
2. Ambiguous address without postcode matches the wrong street → the matched address is shown above the lights so the user notices. (Task 4 browser check.)
3. One service down or slow → the other mode still produces a light, labeled with the mode it used; both down → grey light with the error. (Task 1 test `commute falls back to the available mode`, Task 2 test `checkAddress keeps partial results`.)
4. DST: departure date falls after a CET/CEST switch → the offset is the target date's, not today's. (Task 1 test `uses +02:00 after the March switch`.)
5. User submits twice quickly → the slower, older response must not overwrite the newer one. (Task 1 test for `latestOnly`.)

---

### Task 1: Pure logic (departure time, lights, latest-only guard)

**Files:**
- Create: `package.json` (`{"type":"module","private":true,"scripts":{"test":"node --test tests/"}}`)
- Create: `src/config.js`, `src/time.js`, `src/lights.js`, `src/latest.js`
- Test: `tests/time.test.js`, `tests/lights.test.js`, `tests/latest.test.js`

**Interfaces:**
- Produces:
  - `config.js`: `export const DESTINATIONS = { work: {id:'work', label:'Work', lat, lon, mapsQuery:'<lat>,<lon> of the same rounded point', address:'Work'}, hbf: {id:'hbf', label:'Berlin Hbf', lat, lon, stopId:'900003201', mapsQuery:'Berlin Hauptbahnhof'} }`, `export const THRESHOLDS = { work:{green:3, yellow:10}, hbf:{green:5, yellow:15} }`, `export const ENDPOINTS = { bvg:'https://v6.bvg.transport.rest', osrm:'https://routing.openstreetmap.de' }`, `export const TIMEOUT_MS = 15000`.
  - `time.js`: `nextWeekdayDeparture(now: Date): string` → e.g. `"2026-11-30T08:30:00+01:00"`.
  - `lights.js`: `lightFor(deltaMin: number, t: {green, yellow}): 'green'|'yellow'|'red'`; `commute(now: {transit?:number|null, bike?:number|null}, ref: {transit:number, bike:number}): {newMin, refMin, deltaMin, basis:'best'|'transit'|'bike'} | null`.
  - `latest.js`: `latestOnly(fn) → wrapped` where `wrapped(...args)` resolves to `{stale: boolean, value}`; a call is stale if another call started after it.

- [ ] **Step 1: Write failing tests**

```js
// tests/time.test.js
test('Friday afternoon -> Monday', () => assert.equal(nextWeekdayDeparture(new Date('2026-11-27T15:00:00Z')), '2026-11-30T08:30:00+01:00'));
test('uses Berlin date, not UTC date', () => assert.equal(nextWeekdayDeparture(new Date('2026-11-25T23:30:00Z')), '2026-11-27T08:30:00+01:00'));
test('uses +02:00 after the March switch', () => assert.equal(nextWeekdayDeparture(new Date('2027-03-26T12:00:00Z')), '2027-03-29T08:30:00+02:00'));
test('Saturday -> Monday', () => assert.equal(nextWeekdayDeparture(new Date('2026-11-28T10:00:00Z')), '2026-11-30T08:30:00+01:00'));

// tests/lights.test.js
test('lightFor boundaries', () => {
  assert.equal(lightFor(-5, {green:3, yellow:10}), 'green');
  assert.equal(lightFor(3, {green:3, yellow:10}), 'green');
  assert.equal(lightFor(4, {green:3, yellow:10}), 'yellow');
  assert.equal(lightFor(10, {green:3, yellow:10}), 'yellow');
  assert.equal(lightFor(11, {green:3, yellow:10}), 'red');
});
test('commute uses the faster mode on each side', () =>
  assert.deepEqual(commute({transit:20, bike:15}, {transit:12, bike:18}), {newMin:15, refMin:12, deltaMin:3, basis:'best'}));
test('commute falls back to the available mode', () => {
  assert.deepEqual(commute({transit:null, bike:15}, {transit:12, bike:18}), {newMin:15, refMin:18, deltaMin:-3, basis:'bike'});
  assert.deepEqual(commute({transit:20, bike:null}, {transit:12, bike:18}), {newMin:20, refMin:12, deltaMin:8, basis:'transit'});
  assert.equal(commute({transit:null, bike:null}, {transit:12, bike:18}), null);
});

// tests/latest.test.js
test('latestOnly marks the older call stale', async () => {
  const slow = (ms, v) => new Promise(r => setTimeout(() => r(v), ms));
  const g = latestOnly(slow);
  const a = g(30, 'old'); const b = g(5, 'new');
  assert.deepEqual(await b, {stale:false, value:'new'});
  assert.deepEqual(await a, {stale:true, value:'old'});
});
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL (modules missing).
- [ ] **Step 3: Implement the four modules.** `nextWeekdayDeparture`: get the Berlin calendar date of `now` with `Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Berlin'})`, step forward one day at a time until Mon to Fri, then read the offset for that date with `timeZoneName:'longOffset'` evaluated at `<date>T07:30:00Z` (always after a 01:00 UTC switch). `GMT+01:00` → `+01:00`.
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Commit** `package.json src/ tests/ docs/` plus `.gitignore` containing `home.local.txt`, `node_modules/`, `.DS_Store`. Message: `feat: departure time, traffic-light rules, latest-only guard`.

---

### Task 2: Network layer and `checkAddress`

**Files:**
- Create: `src/api.js`, `src/check.js`
- Test: `tests/api.test.js`, `tests/check.test.js`, `tests/live.smoke.js` (manual, not in `npm test`)

**Interfaces:**
- Consumes: `DESTINATIONS`, `ENDPOINTS`, `TIMEOUT_MS`, `nextWeekdayDeparture`.
- Produces:
  - `api.js`: `class NotFoundError extends Error`; `geocode(query: string, fetchFn): Promise<{address:string, lat:number, lon:number}>`; `journeyMinutes(journeys: object[]): number|null` (min over journeys of last-leg `arrival ?? plannedArrival` minus first-leg `departure ?? plannedDeparture`, rounded to whole minutes); `transitMinutes(from, dest, departureIso, fetchFn): Promise<number>`; `osrmMinutes(profile:'bike'|'foot', from, dest, fetchFn): Promise<number>` (round `routes[0].duration/60`).
  - `check.js`: `checkAddress(query: string, {fetchFn = fetch, now = new Date()} = {}): Promise<{place:{address,lat,lon}, times:{work:{transit,bike,walk}, hbf:{transit,bike,walk}}, errors:string[]}>`; each time is a number or `null`. Geocoding failure rejects; per-mode failures become `null` plus an `errors` entry (`"Work · public transport: <message>"`). All six lookups run in parallel (`Promise.allSettled`).
- URLs:
  - geocode: `${bvg}/locations?query=<q>&results=1&addresses=true&stops=false&poi=false`
  - transit: `${bvg}/journeys?from.latitude&from.longitude&from.address&departure=<iso>&results=3&stopovers=false&remarks=false` plus `to=<stopId>` for Hbf or `to.latitude&to.longitude&to.address` for work
  - OSRM: `${osrm}/routed-${profile}/route/v1/driving/${lon},${lat};${lon},${lat}?overview=false`
  - every fetch passes `signal: AbortSignal.timeout(TIMEOUT_MS)` and throws on non-2xx.

- [ ] **Step 1: Write failing tests** with a stub `fetchFn` that routes by URL substring and returns canned JSON:
  - `geocode returns the first address hit` → `{address:'Unter den Linden 6, Berlin-Mitte', lat:52.517689, lon:13.393557}`.
  - `geocode throws NotFound on empty result` → `assert.rejects(..., NotFoundError)`.
  - `journeyMinutes picks the shortest journey`: journeys `[08:30→09:05, 08:34→09:02]` → `28`; uses `plannedDeparture` when `departure` is null; `[]` → `null`.
  - `osrmMinutes rounds seconds` (`duration: 590.9` → `10`).
  - `checkAddress keeps partial results`: stub makes the bike URL return HTTP 503 → `times.work.bike === null`, `times.hbf.bike === null`, transit and walk are numbers, `errors.length === 2`.
  - `checkAddress requests Hbf by stop id and departs next weekday 08:30`: assert a requested URL contains `to=900003201` and `departure=2026-11-30T08%3A30%3A00%2B01%3A00` for `now = 2026-11-27T15:00Z`.
- [ ] **Step 2: Run `npm test`.** Expected: new tests FAIL.
- [ ] **Step 3: Implement `api.js` and `check.js`.**
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Live smoke.** `tests/live.smoke.js` calls `checkAddress('Pariser Platz 1, 10117 Berlin')` and prints the result. Run `node tests/live.smoke.js`. Expected: a matched address near Brandenburger Tor; all six times are numbers between 1 and 90; `errors` empty.
- [ ] **Step 6: Commit** `src/api.js src/check.js tests/`. Message: `feat: BVG and OSM lookups with partial-failure handling`.

---

### Task 2b: Cottbus door-to-door light

**Files:**
- Modify: `src/config.js` (add `DESTINATIONS.cottbus = {id:'cottbus', label:'Cottbus Hbf', lat:51.750989, lon:14.324464, stopId:'900470000', mapsQuery:'Cottbus Hauptbahnhof'}`, `THRESHOLDS.cottbus = {green:5, yellow:15}`, `COTTBUS = {departure:'06:30', results:4, samples:[{date, days, note?}]}`)
- Create: `src/cottbus.js`
- Test: `tests/cottbus.test.js`

**Interfaces:**
- Produces:
  - `fastestTrip(journeys): {minutes, line, boardAt} | null`: `boardAt` = origin of the first non-walking leg whose `line.product` is `regional` or `express`, with ` (Berlin)`, `Bhf`, `S+U `, `S ` stripped.
  - `checkCottbus(place, {fetchFn, now, samples}): Promise<{samples: [{date, days, note, minutes|null, line, boardAt}], errors: string[]}>`: only samples whose date is after today's Berlin date; all in parallel.
  - `compareCottbus(newSamples, refByDate: {[date]: minutes}): {newAvg, refAvg, deltaMin, n} | null`: day-weighted averages over dates present on both sides with numbers; rounded to whole minutes; null when n = 0.

- [ ] Tests: `fastestTrip picks the shortest and names the boarding station`; `checkCottbus skips past dates`; `checkCottbus keeps failed dates as null with an error`; `compareCottbus weights by days and ignores dates missing on either side`.
- [ ] Implement, `npm test` all PASS, live smoke from two addresses, commit `feat: Cottbus door-to-door light`.

---

### Task 3: Home reference times

**Files:**
- Create: `tools/make-reference.js`, generated `reference.js`
- Local only (gitignored): `home.local.txt`

**Interfaces:**
- Consumes: `checkAddress`.
- Produces: `reference.js`: `export const REFERENCE = { measured:'2026-11-27', departure:'weekday 08:30', work:{transit, bike, walk}, hbf:{transit, bike, walk}, cottbus:{'YYYY-MM-DD': minutes, …} };` (integers only, no address, no coordinates; the Cottbus boarding station is not stored either).

- [ ] **Step 1: Write `home.local.txt`** (one line, the home address) and confirm `git check-ignore home.local.txt` prints the path.
- [ ] **Step 2: Implement `tools/make-reference.js`**: reads `home.local.txt`, runs `checkAddress`, exits non-zero if any of the six times is `null` or `errors` is non-empty, writes `reference.js`. It prints only the minutes, never the matched address.
- [ ] **Step 3: Run `node tools/make-reference.js`.** Expected: exit 0; `reference.js` has six integers in a plausible range (1 to 90).
- [ ] **Step 4: Leak check.** Run `git add -A && git diff --cached | grep -iF -e "$(cut -d' ' -f1 home.local.txt | tr -d ,)" -e "$(grep -oE '[0-9]{5}' home.local.txt)"` (street name and postcode, read from the local file so the patterns never get committed). Expected: no output. `reference.js` contains no strings other than `measured` and `departure`. Also `git ls-files | grep home` → no output.
- [ ] **Step 5: Commit** `reference.js tools/`. Message: `feat: home reference times (minutes only)`.

---

### Task 4: The page

**Files:**
- Create: `index.html`, `style.css`, `src/app.js`, `README.md`

**Interfaces:**
- Consumes: `checkAddress`, `REFERENCE`, `DESTINATIONS`, `THRESHOLDS`, `commute`, `lightFor`, `latestOnly`.

- [ ] **Step 1: Build the page** (load the `frontend-design` skill first). Content, top to bottom:
  - Title "Location Checker"; one sentence on what it does.
  - Form: one text input (placeholder `e.g. Wiener Str. 10, 10999 Berlin`), button "Check". Enter submits. While running: button disabled, "Checking…".
  - Matched address line ("Checked: <address>") so a wrong match is visible.
  - Two traffic lights side by side: Work (large), Berlin Hbf (smaller). Each is a three-lamp housing with only the active lamp lit, plus a caption: `+4 min vs today` / `same as today` / `−6 min vs today`, and the basis (`faster of public transport and bike`, or `bike only: public transport lookup failed`). Grey housing when `commute` is null.
  - Table per destination: rows public transport / bike / walk; columns new, today, difference; each row ends with an "Open in Google Maps" link (`https://www.google.com/maps/dir/?api=1&origin=<matched address>&destination=<mapsQuery>&travelmode=transit|bicycling|walking`, new tab).
  - Errors from `errors[]` listed under the table in muted text; `NotFoundError` shows "Couldn't find that address in Berlin/Brandenburg. Try adding the postcode."
  - Footer: data credits (VBB/BVG timetables via transport.rest; bike and walking routes © OpenStreetMap contributors, routing by FOSSGIS), "Today's times measured <REFERENCE.measured>, weekday 08:30 departure", and that times can differ from Google Maps by a few minutes.
  - Works on a phone (single column below ~640 px), respects `prefers-color-scheme`, `prefers-reduced-motion`.
- [ ] **Step 2: Browser check.** Serve with `python3 -m http.server 8765`, open `http://localhost:8765/`, check: (a) `Pariser Platz 1, 10117 Berlin` shows two lit lights, six numbers, six working Maps links, no console errors; (b) `asdfghjkl` shows the not-found message and no lights; (c) blocking `routing.openstreetmap.de` shows lights based on public transport only, labeled; (d) two quick submits leave the second address's result on screen; (e) 390 px wide viewport has no horizontal scroll.
- [ ] **Step 3: Write `README.md`**: what it is, live URL, how to run tests, how to regenerate `reference.js` (create `home.local.txt`, run `node tools/make-reference.js`), data sources. No home address.
- [ ] **Step 4: Commit** `index.html style.css src/app.js README.md`. Message: `feat: location checker page`.

---

### Task 5: Publish

- [ ] **Step 1:** Re-run the leak check from Task 3 over the whole history: `git log -p | grep -iF -e "$(cut -d' ' -f1 home.local.txt | tr -d ,)" -e "$(grep -oE '[0-9]{5}' home.local.txt)"`. Expected: no output.
- [ ] **Step 2:** `npm test` all PASS, then `git push -u origin main`.
- [ ] **Step 3:** Pages needs a one-time switch in the repo settings (no `gh` CLI here): the owner sets Settings → Pages → Source "Deploy from a branch", branch `main`, folder `/ (root)`.
- [ ] **Step 4:** Verify `https://philwicke.github.io/location_checker/` loads and a live check works.
