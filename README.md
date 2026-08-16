# Slam Scorekeeper

**Run a poetry slam from a laptop.** One host, one browser tab: roster and rules before the
show, a live score sheet during it, and a projector screen the room can read — through to final
standings and a CSV you can send out afterwards.

It ships with NorthBeast/PSi conventions already set up (five judges, drop the high and the low,
3:00 + 0:10 grace, −0.5 per 10 seconds over, prop/costume/music −1.0, no-mic −0.5) and lets you
change every one of them. No backend, no accounts, no network — the whole event lives in your
browser's local storage.

![The live score sheet: timer in grace, spreadsheet score entry, per-type deductions, and last round's finals alongside](docs/score-sheet.png)

## Try it

```bash
npm install
npm run dev
```

Then open the printed URL. Add a few poets in **Setup**, hit **Random draw** to build a round, and
start typing scores.

## The night, screen by screen

### Score sheet — where you spend the show

Everything the host touches is on one page. The timer strip runs the clock for whoever is on the
mic and turns amber in the grace period, red once a penalty is owed. The grid below is a
spreadsheet: type `9.4`, press Enter or an arrow key, move on. Times accept `3:07` or raw seconds.
Deduction chips toggle per poet, per type. Rows drag to reorder mid-round, because reading orders
change. Editing a posted score keeps the old value in a visible correction log rather than
silently rewriting it.

### Results — the arithmetic, shown

![Round results with advancing and tie-at-cutoff flags, and one poet's score breakdown expanded](docs/results.png)

Standings build live and finalize when the round closes. Open **math** on any poet to see the
struck high and low, the kept sum, and each deduction line by line — the answer to "how did you
get that number?" is one click away, on stage. Ties at the advancement cutoff are flagged, and you
can either advance everyone tied or spin up a tie-breaker round. **Export CSV** and **Copy
summary** get the results off the laptop.

### Audience screen — for the projector

![Projector view: the poet's name and their revealed score, large, over drifting aurora artwork](docs/audience.png)

Opens in its own window (drag it to the second display) and follows the host window live. Shows
who is up, reveals a score the moment you post it, and switches to standings when the round
closes. Six background treatments if you want the room to look like something.

### Setup — rules first, so the show doesn't argue about them

![Event setup: competition format, judge and drop rules, time rules, violation types, and roster](docs/setup.png)

Judge panel size, drop-highest and drop-lowest as separate switches, time limit / grace / penalty
step / hard stop, tie-break behaviour, and violation types with their own deduction values. A
worked example next to the time rules tells you exactly what 3:13 and 3:29 will cost under the
current settings.

## What the scoring engine actually does

- Scores run 0.0–10.0 in 0.1 steps. The highest and/or lowest are dropped — independently
  configurable — once the panel meets the minimum size, and the rest are summed.
- Time penalties apply automatically from the saved time: `ceil(over ÷ step) × penalty`, where
  "over" starts after the limit *and* the full grace period. NorthBeast defaults make 3:13 cost
  0.5 and 3:29 cost 1.0; set grace to 20 s for a finals stage.
- Violations deduct per type. Types can carry a harsher intentional value, and an intentional prop
  violation can be set to rescore retroactively to two points below the lowest score in the round.
- Ties break on the un-dropped sum of every judge's score; still-tied poets at the cutoff either
  all advance or settle it in a tie-breaker round.
- No-shows sort last and never advance.

The engine is pure functions in [src/engine.ts](src/engine.ts) with unit tests covering the drop
rules, penalty steps, retroactive rescoring, and ranking edge cases:

```bash
npm test
```

## Team bouts

Switch **Competition format** to *Team slam* and the roster becomes teams, rounds become
rotations, and the winner is the highest cumulative total across all of them. Add four teams and
the NorthBeast 4×4 bout builds itself — all four rotations, ordered ABCD · CADB · DCBA · BADC, one
button to redraw who is A. Next-rotation seeding offers the finals-stage high-to-low convention,
and a tie for first can be settled with a tie-breaker round that never touches the cumulative
totals.

## Notes

- **Your data stays put.** State is written to `localStorage` on every change — close the tab,
  reload, lose power, the event is still there. Nothing is sent anywhere. Copy the CSV out before
  you clear your browser data.
- **One host, one machine.** The audience window syncs from the host window via storage events, so
  both need to be the same browser on the same computer. This is not a multi-device app.
- **Built with** React 19, TypeScript, and Vite. No runtime dependencies beyond React.

```
src/
  engine.ts      scoring, ranking, and time-penalty maths (pure, tested)
  store.tsx      reducer + localStorage persistence
  export.ts      CSV and text summary
  components/    EventSetup · LiveRound · RoundResults · AudienceDisplay · FloatingTimer
```

`npm run build` type-checks and builds to `dist/`; `npm run lint` runs oxlint.
