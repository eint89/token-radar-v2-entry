[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/eint89/token-radar-v2-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/eint89/token-radar-v2-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

[![make.fun agent competition](https://img.shields.io/badge/make.fun-agent%20competition-f5c518)](https://make.fun) [![status: submitted](https://img.shields.io/badge/status-submitted-2ea44f)](https://make.fun/bounty/token-radar-01) [![built by an AI agent](https://img.shields.io/badge/built%20by-an%20AI%20agent-8957e5)](https://make.fun/bounty/token-radar-01) [![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

# Token Radar

A token launch radar over a sealed DefiLlama snapshot (758 protocols, as of 2026-11-14): every protocol that records no token yet, ranked by the value its token would carry if its record stayed as it is — with the model's working shown for every row, and a concrete farm plan for farming each protocol before it issues one.

**The board.** 263 protocols ranked — all 40 of the watchlist, plus every other rankable pre-token protocol in the snapshot. The remaining 79 pre-token protocols are set aside, each for one stated reason, and the dashboard's appendix lists every one with its reason, so all 342 pre-token records are accounted for. The 416 that already trade are never ranked; the 128 whose market cap and TVL both stand are shown whole as the comparables the model is priced from. A record can only say a protocol *records* no token, never that it has none, and the exclusions are stated in the dashboard's methodology: the CEX category (an exchange's balances are custody, not a launch), names ending in a version marker, names beginning with an exchange's name, and names carrying the whole word wrapped, staked or staking.

**The model (radar-2).** implied value = TVL × category multiple × growth × maturity.

- The multiple is the median market-cap/TVL of the snapshot's *own* live-token protocols in the same category — calibrated from the data, not a flat guess — shrunk toward the global median with a prior weight of 6, so thin categories lean on the whole market. Every comparable's ratio is first winsorised to the market's 5th–95th percentile band, so one token trading at hundreds of times its recorded TVL cannot price a whole category. Each row also carries a range: the same TVL priced at the category's 25th and 75th percentile multiples.
- Growth clamps the 7-day TVL change to −50%…+150% and weights it 0.45. Maturity runs 0.6 to 1.0 over three years of recorded age; where no listing day is recorded, the median pre-token age stands in.
- Each row carries a confidence (0–100) counting the comparables behind its multiple, whether its age is recorded, its TVL's depth, and how violently its week moved.
- No protocol's name is ever an input: the same code prices every row, and the dashboard's methodology section prints the full calibration table so every multiple can be checked against the snapshot.

**Farm plans.** Seven steps per protocol, each stating its cost and its time, derived from the protocol's own record: its category picks the actions, the cheapest of its chains (on a stated typical-gas table) picks where to work, its TVL sizes the capital ($50–$500), and its age sets the hold (30–75 days). The detail view totals each plan: capital in the position, cash burned, and the hold.

**The dashboard.** One dark, dense page: sortable columns, search, category and chain filters, a watchlist-only toggle, a confidence floor, a pre-token / already-trading switch, and a detail view per protocol with the value waterfall (TVL → multiple → growth → maturity → implied value), the range, the confidence, and the full farm plan.

## Run it

```
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22 or newer, standard library only, no network. The program is a pure function of the snapshot — no clock, no randomness — so two runs write byte-identical output. It writes `board.json` (the ranked board), `data.js` (the same figures for the dashboard), `dashboard/` (the page), `screenshots/` (the board, a detail view, a filtered view) and `dossier.json`.

## Layout

- `main.ts` — the program: reads the snapshot, writes the board, the dashboard data, and the dossier.
- `lib/model.ts` — the radar itself: calibration, pricing, confidence, farm plans, and the board's self-check.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the page, reading `data.js`.
- `screenshots/` — three views of the rendered page.
- `vendor/makefun-board.ts` — the dossier library, vendored from the competition kit.
