# Visual Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the signal heads and tables with ruler rows (bullet graphs), a summary sentence and a Cottbus timeline, without changing data or lookups.

**Architecture:** A new pure module `src/viz.js` computes scales, geometry and the summary sentence and returns SVG strings; it is unit-tested in Node. `src/app.js` only wires results into the new markup. Hand-written SVG, no dependencies.

**Tech Stack:** vanilla JS ES modules, SVG, CSS; `node --test`; dataviz skill validator for the status palette.

**Spec:** `docs/superpowers/specs/2026-11-27-visual-overhaul-design.md`

## Global Constraints

- No change to `src/api.js`, `src/check.js`, `src/cottbus.js` logic, thresholds, `reference.js`.
- Colour only on status marks (green / amber / red / grey); all text in ink tokens. Status always paired with position (mini signal) and a verdict word.
- No cards, shadows, gradients, all-caps labels, decorative icons, monospace labels, `→` on buttons/links (the `→` inside "21 → 33 min" is data, allowed).
- Motion: amber blink while checking; dot slides today → new on result (300 ms); both off with `prefers-reduced-motion`.
- Light and dark palettes each validated with `validate_palette.js` against their surface.
- All strings from the APIs go through `esc()`.

## Review Focus

1. New time far beyond the scale (walking 102 min is not on the ruler, but a commute of 70 vs today 15 is): the dot must stay inside the track; the scale grows to fit. (Task 1 test `scale grows to fit the new value`.)
2. New shorter than today: the segment runs left and is green. (Task 1 test `segment runs left when new is shorter`.)
3. Grey state (no commute): no dot, no segment, caption explains. (Task 2 test `ruler without a new value draws no dot`.)
4. Cottbus samples with nulls / estimated dates: gaps in the new line, hollow dots for estimates. (Task 2 test `timeline breaks the line at missing dates and hollows estimates`.)
5. 320 px width: ruler labels don't collide, timeline month labels thin out. (Task 3 browser check.)

---

### Task 1: Geometry and summary (pure)

**Files:** Create `src/viz.js`; Modify `src/config.js` (add `COTTBUS.window = {from:'2026-11-27', to:'2027-07-31'}` and `COTTBUS.periods`: `[{from, to, kind}]` with kinds `extended` (2026-12-13..23, 2027-01-08..15), `tunnel` (2027-02-18..03-09), `gruenau` (2027-04-19..07-09)); Test `tests/viz.test.js`.

**Interfaces (produces):**
- `rulerScale(today:number, now:number|null, t:{green,yellow}): {min, max, step}`: `min` = 0 when today < 60, else floor to 30 of `0.75 * min(today, now ?? today)`; `max` = ceil to `step` of `1.15 * max(today + t.yellow, now ?? 0)`; `step` = 10 when max ≤ 90 else 30.
- `xOf(v, scale, width): number` clamped to [0, width].
- `summarySentence(deltas:{work?:number|null, hbf?:number|null, cottbus?:number|null}): string`.
- `timelineGeometry(samples, refByDate, {width, height, window, periods}): {points:[{date, x, yNew|null, yRef|null, estimated}], bands:[{kind, x0, x1}], yTicks:[{v, y}], months:[{label, x}]}`; y domain = floor/ceil to 10 of min-10 / max+10 over both series.

- [ ] Tests: `scale for a 21-minute commute is 0..40 in steps of 10` (today 21, now 16, t 3/10 → {0, 40, 10}); `scale grows to fit the new value` (today 15, now 70 → max 90); `cottbus scale starts near the data` (today 131, now 117 → min 60, step 30); `xOf clamps`; `summary names each destination` ("Compared with today: 12 min longer to work, 11 min longer to Hbf, 8 min shorter to Cottbus."), `summary says the same for 0 and skips null`; `timeline maps dates and minutes` (first sample x > 0, later dates larger x, higher minutes smaller y, extended band covers 13–23 Dec).
- [ ] Implement, `npm test` all pass, commit `feat: ruler and timeline geometry`.

### Task 2: SVG builders + palette

**Files:** Modify `src/viz.js`; Test `tests/viz.test.js`.

**Interfaces (produces):**
- `rulerSvg({today, now, scale, thresholds, state, width, height, label}): string`: `<svg role="img" aria-label=…>` with three band `<rect class="band b0|b1|b2">`, today tick `<line class="today">`, segment `<line class="seg">` + dot `<circle class="dot">` (only when `now` is a number), edge labels "today", "+3", "+10"; dot carries `data-from` (today x) for the slide.
- `timelineSvg(geometry, {width, height, label}): string`: bands (`rect.band-extended|band-tunnel|band-gruenau`, gruenau uses a `<pattern>` hatch), today polyline + dots (`.ref`), new polyline split at nulls + dots (`.new`, estimated → `.est` hollow), y ticks, month labels, each point a focusable `<g tabindex="0" data-i>` for tooltips.

- [ ] Tests: `ruler without a new value draws no dot`; `segment runs left when new is shorter` (seg x2 < x1, class green); `ruler has an aria-label with both numbers`; `timeline breaks the line at missing dates and hollows estimates`; `timeline escapes nothing it doesn't own` (no API strings inside the SVG).
- [ ] Validate status palette: `node <dataviz>/scripts/validate_palette.js "<green,amber,red>" --mode light` and `--mode dark`; adjust steps until PASS (record final hexes in style.css comments).
- [ ] Commit `feat: ruler and timeline SVG`.

### Task 3: Page

**Files:** Modify `index.html`, `style.css` (rewrite), `src/app.js` (render functions).

- [ ] Markup: header, sign input, status, `#summary` paragraph, three `<section class="dest" data-weight="1|2|3">` with mini signal (`.sig` three dots), verdict word, headline, ruler slot, modes line; `#timeline` slot with legend (today / new / band kinds), tooltip element, `<details>` "Show as table" holding the existing Cottbus table; footer unchanged.
- [ ] app.js: `renderDest(id, …)` builds headline, ruler, modes line (Maps links); `renderCottbus` adds timeline + tooltip handlers (pointer + focus) and keeps the table inside details; `renderSummary` when both parts are in; slide animation via `data-from` and a CSS transition.
- [ ] style.css: new tokens (cool off-white surface, ink, greys, validated status steps for light/dark), type scale, rows, ruler, timeline, tooltip, ≤ 640 px and ≤ 360 px rules, reduced motion.
- [ ] Browser check (Playwright script): desktop, 390 px, 320 px dark: no horizontal scroll, screenshots reviewed; hover a timeline point shows the tooltip; rapid re-check still shows the latest address; not-found and blocked-router cases still behave.
- [ ] `npm test` passes; leak check; commit `feat: visual overhaul (ruler rows, summary, Cottbus timeline)`; push.
