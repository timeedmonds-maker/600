# NBA live on/off impact - parser-first zero-install Vercel build

This version keeps the zero-install Vercel deployment model, but upgrades the reconciliation engine to be more explicitly state-based and auditable.

## What changed in this patch

The parser now treats the problem as **state reconstruction**, not row counting.

It now includes:
- normalized event objects
- same-clock event clustering
- atomic same-team substitution batches
- continuous lineup state tracking
- raw lineup windows
- resolved lineup windows
- canonical possession ledger
- possession score attribution from **score deltas at open/close**
- impossible-possession detection
- narrow box-score-based reconciliation for the **live open stint only**
- expanded debug surfaces

## Core model

The engine is built in this order:
1. normalize live play-by-play rows into structured events
2. group same-clock rows into one cluster
3. process substitutions atomically by team and clock
4. maintain lineup state continuously
5. build lineup windows from structural boundaries
6. build canonical possessions from control state
7. attribute points from possession score deltas
8. aggregate player ON/OFF from counted possessions and resolved windows
9. validate against exact feed minutes, live on-court state, and player plus/minus

## Trust model

The response includes a validation summary and marks the game as:
- `trusted`
- `warning`
- `untrusted`

A game is pushed toward `untrusted` if it has things like:
- invalid lineup states
- impossible possession score deltas
- unreasonable possession-balance drift
- broad player plus/minus mismatches
- large minute deltas

## Box score layering

The box score is used narrowly and audibly:
- starters bootstrap the opening lineup when present
- live `oncourt` flags can patch the **current open stint** only
- exact feed player minutes (`statistics.minutes`) and official plus/minus are used for validation
- rounded box minutes (`minutesCalculated`) are treated as display-only and are ignored for trust

This patch does **not** use the box score as a totals-adjustment hack.
It keeps the live box score overlay narrow, rule-based, and logged under `reconciliationActions`.

## Debug surfaces exposed

The game response now includes:
- `normalizedEvents`
- `clusters`
- `subBatches`
- `rawLineupWindows`
- `resolvedLineupWindows`
- `possessions`
- `reconciliationActions`
- `validation`
- `minuteAudit` (exact feed minutes only)
- `plusMinusAudit`
- `warnings`

## Deploy to Vercel

1. Create a fresh GitHub repo.
2. Extract the contents of this zip directly into the repo root.
3. Push to GitHub.
4. Import that repo into Vercel.

There is no `package.json`, so Vercel should deploy it as a static site with API functions and skip `npm install` entirely.

## How to use

- Open the app.
- The dropdown loads the **current NBA slate** from `todaysScoreboard_00.json`.
- If `ORL @ MIN` is on the current slate, it will be preselected automatically.
- Otherwise enter the 10-digit NBA game ID manually.
- Click **Load game**.

## Important note on dates / timezone

The NBA "current slate" can differ from New Zealand local calendar dates.
A game that was on **Sunday, March 8, 2026 in New Zealand** can still belong to the NBA's **Saturday, March 7, 2026 U.S. slate**.

So if you are testing a game that happened "today" in NZ and it is not in the current dropdown anymore, that does not necessarily mean the parser failed — it may have rolled off the live slate feed.

## Files

- `index.html` – app shell
- `styles.css` – styling
- `app.js` – client-side UI
- `api/scoreboard.js` – current slate fetch
- `api/game.js` – game fetch + reconciliation
- `api/_lib/reconcile.js` – parser-first state engine
- `api/_lib/store.js` – in-memory snapshot journal for live open-stint patching


## Player forensic patch

This package adds a selected-player forensic audit surface:
- On offensive possessions vs On defensive possessions are shown separately
- On PF / PA and Off PF / PA are shown directly in the main table
- When the player filter resolves to a single player, the UI rebuilds that player's on/off score split and possession counts from canonical possessions
- Boundary sub batches for that player are highlighted alongside the nearest possessions

This is intended to localize discrepancies like a player having correct minutes but incorrect counted offensive/defensive possessions or plus-minus.


## Boundary ownership patch

This package adds a narrow same-clock boundary resolver for counted possession ownership:
- possessions that start on the same clock as a substitution batch now carry the opening event order
- same-clock clusters expose `firstSubOrder`, pre-sub control evidence, and post-sub control evidence
- counted lineup ownership for a possession can be reassigned to the pre-sub or post-sub lineup when the opening control event clearly sits on one side of the sub batch
- those actions are logged as `boundary_possession_reassign`
- the selected-player forensic panel now shows whether nearby possessions were boundary-resolved and whether the engine treated them as `pre_sub` or `post_sub`

This is meant to attack the specific class of discrepancy where minutes are correct, but offensive/defensive possession ownership or plus-minus drifts at same-clock sub boundaries.


## Retained-control continuation patch

This package adds a retained-control continuation layer for possessions that should survive dead-ball events:
- `take`, `technical`, `clear path`, and `away from play` foul contexts can lock a possession as retained-control
- final made free throws no longer automatically close the possession when retained control is active
- offensive rebound chains and dead-ball stoppages can be preserved under the same possession via `continuationType`
- the forensic UI now surfaces retained-control possessions and their continuation type

This targets the class of errors where a real possession is incorrectly split into multiple counted possessions because of dead-ball lineup changes, stoppages, or retained-possession foul sequences.


Patch: zero-net pending-control compression now suppresses pending_control possessions that are 0-0 and only resolve via defensive rebound/turnover without offensive live evidence.


Patch: adds stretch-chain compression for adjacent same-lineup possessions when one side is a zero-net pending-control bridge closed only by turnover/defensive rebound.
