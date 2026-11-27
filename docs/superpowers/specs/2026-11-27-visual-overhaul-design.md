# Location Checker: visual overhaul (short design)

Date: 2026-11-27. Status: direction A chosen by the owner; details below are the builder's calls, awaiting approval.

## Why

The current page answers *whether* a new address is worse (three big signal heads) but only says *how much*
in small text, spends most of its ink on dark housings (one lamp of three carries data), and shows the
"new vs today" comparison as tables of numbers to subtract. The Cottbus closures are an 18-row table.
Goal: same information, read at a glance; minimal but fresh; no generic AI-site look.

Principles used: Few's bullet graph (value + comparison marker + qualitative bands instead of
lights/gauges), Tufte's data-ink and small multiples, status never by colour alone (shape/position + word),
a plain-text summary first, change over time on a time axis (FT Visual Vocabulary).

## Approaches considered

- **A. Ruler rows (chosen).** One row per destination: mini signal + verdict word + headline minutes, and
  a bullet-graph ruler (today tick, new dot, verdict-coloured segment, grey bands). Cottbus adds a timeline.
- B. One scoreboard: all three deltas on a shared diverging axis. Fastest comparison, loses absolute times.
- C. Keep the signal heads smaller, add summary + comparison lines. Least change; lights stay the hero.

## Design (A)

**Top:** title, one-line purpose, the street-sign address field (kept), status line.
**Summary sentence** after a check, in plain words with numbers:
"Compared with today: 12 min longer to work, 11 min longer to Hbf, 8 min shorter to Cottbus."

**Destination rows**, in order of weight; type size and ruler height step down (work > Hbf > Cottbus):
- Mini signal: three small vertical dots, the active one lit (position + colour), plus the verdict word
  ("About the same or better" / "A bit further" / "Much further").
- Headline: new commute in minutes, large; "today 21 min, +12" small.
- Ruler (bullet graph): track from 0 to a rounded max (≥ today + yellow limit, ≥ new, with headroom).
  Background bands in three steps of one neutral grey (lightest = fine) with small edge labels
  "today", "+3", "+10". Today = 2px ink tick. New = 10px dot in the verdict colour with a 2px surface ring,
  joined to the tick by a 3px segment in the verdict colour. On result the dot slides from the today tick
  to its position (300 ms, skipped with reduced motion). This is the only motion besides the amber blink
  while checking.
- Mode line under each ruler, quiet text: "Public transport 21 → 33 min (+12)", "Bike …", "Walking …",
  each with a Google Maps link (no tables any more for work/Hbf).
- Partial failures and grey state as now (light grey dot, reason in the caption).

**Cottbus timeline** under the Cottbus row: x = real dates Dec 2026 to Jul 2027, y = minutes.
Two series: today (grey line + dots) and new (ink line + dots); legend plus direct end labels.
Closure periods as shaded vertical bands; the two extended closures darker and labelled;
Grünauer Kreuz hatched (announced, details missing). Estimated dates (≈) as hollow dots.
Hover/focus tooltip per date: date, new, today, difference, route ("RE20 from Potsdamer Platz").
The full table stays available behind "Show as table".

**Visual language:** light, quiet surface (cool off-white, not cream), one ink colour for text, neutral greys
for structure; colour only on status marks (green/amber/red, validated for colour-blind separation and
contrast in light and dark mode). Barlow stays. No cards, shadows, gradients, all-caps labels or icons
for decoration. Dark mode gets its own validated steps.

**Accessibility:** every row has a text equivalent (verdict word + numbers); SVGs carry `role="img"` and an
`aria-label`; timeline has a table view; keyboard focus on timeline points.

## Non-goals

No change to data, lookups, thresholds or the Cottbus model. No new dependencies (hand-written SVG).

## Left to the builder

Exact spacing and type scale, tick label density on narrow screens, tooltip styling.
