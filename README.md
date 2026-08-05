# Slam Scorekeeper

A single-host web app for running live scoring at a poetry slam — individual bouts or NorthBeast-style team bouts — from event setup through advancement (or cumulative team standings) to final results. Ships NorthBeast/PSi conventions as defaults (five judges, drop high & low, 3:00 limit + 0:10 grace, −0.5 per 10 s over, prop/costume/music −1.0, no-mic −0.5), all overridable per event.

## Running it

```bash
npm install
npm run dev
```

`npm test` runs the scoring-engine unit tests; `npm run build` type-checks and builds for production.

## Screens

- **Event Setup** — competition format (individual or team), roster, rounds/rotations, judge panel size, separate drop-highest and drop-lowest rules, time rules (with a worked example), tie-break rules, and per-type violation config (prop, costume, music, access denial, plus custom).
- **Round Control** — the host's live view: timer with grace/penalty signalling and hard stop, **Save time** to store the elapsed time on the performance, no-show handling, violations as per-type checkboxes (every entry records who applied it), and a reading order you can reorder with ↑↓ at any time. A floating corner timer stays visible on every other tab so toggling pages never loses the clock.
- **Judge Entry** — two modes: the pass-the-device **judge pad** (tap or type; Enter submits), and a **score grid** that works like a spreadsheet — every poet × judge cell plus the time, for any round, editable even after a round closes. Re-entering a score logs a visible correction.
- **Results** — live standings that finalize when the round closes, with the drop/sum arithmetic viewable per poet, tie-at-cutoff flags, one-click **tie-breaker round** creation, an editable advance count (before or after closing), next-round seeding, and **Export CSV** / **Copy summary** for sharing full results.
- **Audience** — projector view (opens in its own window and follows the host window live): current poet, score reveal, and final or cumulative standings.

## Scoring rules implemented

- 0.0–10.0 in 0.1 steps; highest and/or lowest dropped (independently configurable) when the panel meets the configurable minimum, remainder summed.
- Automatic time penalty per configurable step over limit + grace (NorthBeast: −0.5 per 10 s past 3:09.99; set grace to 20 s for finals stage).
- Per-type violation deductions logged as checkboxes — prop, costume, music (−1.0 each), access denial (−0.5), custom types — plus optional harsher-if-intentional values and the retroactive mode where an intentional prop violation rescores to two points below the lowest score in the round.
- Tie-break by un-dropped sum of all scores, then either advancing everyone still tied at the cutoff or running a dedicated tie-breaker round.
- No-shows sort last and never advance.

## Team slam (NorthBeast bout)

Switch the format to **Team slam** in Event Setup: the roster becomes teams, rounds become rotations (with a one-click "Add all 4 rotations" using the ABCD · CADB · DCBA · BADC draw for a 4-team bout), every team performs in every rotation, and the winner is the highest **cumulative** total across rotations. Next-rotation seeding offers the finals-stage high-to-low convention. Ties for first can be settled with a tie-breaker round that never adds to cumulative totals.

State persists in `localStorage`; no backend required.
