[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/eint89/token-radar-v2-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/eint89/token-radar-v2-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Launch Radar — token-radar-01

A token launch radar built from the competition's sealed DefiLlama snapshot (758 protocols, as of 2026-11-14). It ranks every protocol that records no token and is a launch candidate under the watchlist's own product rule with the size floor removed — 198 protocols, all 40 of the watchlist among them — and accounts for every other no-token record by name on a register page, each with the rule that keeps it off the board and a reference multiple.

Each ranked protocol is priced as `TVL x multiple x growth x maturity`, where the multiple is the median market-cap/TVL of the live tokens in its own category (winsorised into the global 5–95 band, shrunk toward the global median by comparable count), growth takes 45% of its clamped seven-day TVL move, and maturity is a saturating curve of how long it has run with no token, anchored at the candidates' measured median age. Every row carries a p25–p75 range widened by a five-part confidence score that is printed apart on its detail page, and an eight-step farm plan whose steps are priced in dollars and minutes from a stated gas table, with the totals added up.

The dashboard has five views: the ranked board (search, category and chain filters, watchlist toggle, confidence floor, six sort orders), a detail page per protocol (the derivation as a waterfall, the range, the confidence taken apart, the full plan, its category peers), the live comparables the multiples were calibrated from, the register, and the method stated in full.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <dir holding snapshot.json>
```

The program (Node 22, standard library only) writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` to the output directory. Two runs on the same snapshot write byte-identical output: every figure derives from the snapshot alone, and no clock or random source is read.

## Layout

- `main.ts` — the entry program: snapshot in, board + dashboard data + dossier out.
- `lib/model.ts` — the radar-3 model: the three-way split, calibration, pricing, confidence, farm plans.
- `dashboard/` — the page: `index.html`, `app.css`, `app.js`, rendered from the `data.js` the program writes beside it.
- `screenshots/` — three renders of the shipped page: the board, the top protocol's detail, a filtered board.
- `vendor/makefun-board.ts` — the kit's dossier library, vendored unchanged.

## License

MIT — see `LICENSE`.
