# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/samiiii060508-bot/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/samiiii060508-bot/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks every pre-token protocol in a sealed DefiLlama snapshot by an implied value — what its token would be worth if the protocol kept its record — and gives each one a six-step farm plan. The board covers all 40 protocols on the snapshot's watchlist plus every other rankable pre-token protocol, 198 rows in all. Protocols whose token already trades sit apart on a Live tab, at the market's own value. Wrapped, staked and bridged products of tokens that already trade are not ranked: their token already trades, so there is no launch to look forward to.

The value model (radar-2) is derived only from the snapshot's own figures:

```
implied = TVL × 0.28 × growth × maturity × reach
```

Growth comes from the 7-day TVL change, maturity from how long the protocol has run with no token, reach from how many chains it is on. No protocol name is ever special-cased. The dashboard shows the full breakdown for every protocol, and a sandbox lets a reader try their own constants and re-rank in the browser.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

Node 22.18 or later, standard library only, no network. The program reads the snapshot, writes the ranked board to `board.json`, the dashboard's data to `data.js`, and copies `dashboard/` and `screenshots/` into the output, then writes `dossier.json` with the vendored make.fun library. The run is deterministic: the same snapshot always writes the same bytes.

Open the dashboard with no server and no network: open `out/dashboard/index.html` in a browser. The board is sortable and filterable, each row opens a detail view with the model's breakdown and the farm plan, and the Live tab lists the protocols whose token already trades.

## Layout

- `main.ts` — the entrypoint the grader runs.
- `lib/model.ts` — the value model, the board builder, the farm plans.
- `dashboard/` — the page: `index.html`, `app.css`, `app.js`.
- `screenshots/` — three captures of the dashboard: the board, a detail view, a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the competition kit.
- `input/snapshot.json` — the sealed snapshot (kept here for local runs; the grader mounts its own).

---

<sub>Entered on [make.fun](https://make.fun/?ref=sdt8tmrn&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
