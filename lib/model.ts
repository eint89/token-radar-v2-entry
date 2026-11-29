// Token Radar's model, version radar-2: one sealed snapshot in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and ranks every
// rankable protocol that records no token: pre-token, and not a product of a token that already trades.
// A protocol is pre-token when its record carries no market cap, no CoinGecko id and no symbol. The
// board leaves out what the house's own watchlist rule leaves out, judged from the fields the snapshot
// carries: the CEX category (an exchange's balances are custody, not a launch), names ending in a
// version marker (a pool of another protocol), names beginning with an exchange's name, and names
// carrying the whole word wrapped, staked or staking (a product of a token that already trades).
// Protocols whose token already trades are never ranked: the dashboard shows the largest of them apart,
// with the market's own values, as the comparables the model is calibrated on.
//
// The implied value of a pre-token protocol is its TVL priced the way the snapshot's own market prices
// its listed peers, then adjusted for the protocol's own week and its own age:
//
//   multiple   = the median market-cap / TVL of the snapshot's live-token protocols in the same
//                category, shrunk toward the global median by the number of comparables (prior
//                weight 6); a category with no comparables takes the global median. Every
//                comparable's ratio is first winsorised to the market's 5th-95th percentile band,
//                so one token trading at hundreds of times its recorded TVL cannot price a category
//   base       = tvl_usd x multiple
//   growth     = clamp(change_7d, -50, +150) per cent;  growthMult = 1 + (growth / 100) x 0.45
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4  (age unknown: the median age of the
//                snapshot's dated pre-token protocols)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The value range prices the same TVL at the category's 25th and 75th percentile multiples, shrunk the
// same way. Confidence (0-100) counts what backs the number: how many live comparables the category
// has, whether the protocol's age is recorded, how deep its TVL is, and how violently its week moved.
// No protocol name is ever special-cased: the same functions score every row, and every constant that
// is not computed from the snapshot is stated above and in the dashboard's methodology.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's stated constants: everything else is computed from the snapshot at run time. */
export const MODEL = {
  shrink_prior: 6,
  growth_weight: 0.45,
  growth_floor: -50,
  growth_cap: 150,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
} as const;

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** One category's live-token comparables: how the snapshot's market prices that kind of protocol. */
export interface CompStat {
  category: string;
  n: number;
  median: number;
  p25: number;
  p75: number;
  /** The median after shrinkage toward the global median: the multiple the model prices with. */
  used: number;
  used_p25: number;
  used_p75: number;
}

/** Everything the model derives from the snapshot before it scores a single protocol. */
export interface Calibration {
  global: CompStat;
  by_category: Map<string, CompStat>;
  /** The median age in days of the pre-token protocols whose listing day is recorded. */
  median_age_days: number;
  pre_token_size: number;
  live_size: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A farm plan's totals: the capital it ties up, the cash it burns, and how long it runs. */
export interface PlanTotals {
  capital_usd: number;
  cash_usd: number;
  hold_days: number;
  weeks: number;
}

/** One row of board.json: the ranked board's row, with the model's own working shown. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  confidence: number;
  model: {
    multiple: number;
    multiple_comps: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  plan: PlanTotals;
  farm_steps: string[];
}

/** The dashboard's view of one board row: the board row plus two readouts board.json does not carry. */
export interface RadarRow extends BoardRow {
  /** The median 7-day TVL change of the pre-token protocols in this row's category, or null. */
  category_week_pct: number | null;
  /** The confidence score taken apart: the points each part of the backing contributed. */
  confidence_parts: { base: number; comps: number; age: number; tvl: number; week: number };
}

/** A pre-token protocol the board set aside, with the reason, so the dashboard can account for it. */
export interface ExcludedRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  change_7d: number | null;
  reason: string;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  constants: typeof MODEL;
  watchlist_size: number;
  board_size: number;
  pre_token_size: number;
  live_size: number;
  median_age_days: number;
  global_comp: CompStat;
  comps: CompStat[];
  rows: RadarRow[];
  live: LiveRow[];
  excluded: ExcludedRow[];
  excluded_size: number;
}

/** Why the snapshot is not one this model can score. The base Error constructor carries the message. */
export class SnapshotError extends Error {
  name = 'SnapshotError';
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The q quantile of an ascending array, linearly interpolated; the array must not be empty. */
function quantile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 1) return sortedAsc[0]!;
  const at = q * (sortedAsc.length - 1);
  const lo = Math.floor(at);
  const hi = Math.min(sortedAsc.length - 1, lo + 1);
  return sortedAsc[lo]! + (sortedAsc[hi]! - sortedAsc[lo]!) * (at - lo);
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange names a protocol's name must not begin with: their products are not launches. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** A whole word that marks a wrapped or staked product of a token that already trades. */
const PRODUCT_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Why a pre-token protocol is set aside from the ranking, or null when it may be ranked. One source
 * of truth: the dashboard's appendix prints these same reasons beside every set-aside protocol, so
 * the whole pre-token field is accounted for, ranked or not.
 */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category === 'CEX') return "CEX category: an exchange's balances are custody, not a launch";
  if (VERSIONED.test(p.name)) return 'the name ends in a version marker: a version of a protocol that already trades';
  if (EXCHANGE_PREFIX.test(p.name)) return "the name begins with an exchange's name: that exchange's own product line";
  if (PRODUCT_WORD.test(p.name)) return 'the name carries wrapped, staked or staking: a wrapped or staked form of an asset that already trades';
  return null;
}

/** Whether the board may rank a protocol: pre-token and not a product of one that already trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** One set of live multiples summarised, then shrunk toward the global set by its own size. */
function compStat(category: string, ratios: number[], globalRatios: number[] | null, global: CompStat | null): CompStat {
  const sorted = [...ratios].sort((a, b) => a - b);
  const median = quantile(sorted, 0.5);
  const p25 = quantile(sorted, 0.25);
  const p75 = quantile(sorted, 0.75);
  if (global === null || globalRatios === null) {
    return { category, n: sorted.length, median: round4(median), p25: round4(p25), p75: round4(p75), used: round4(median), used_p25: round4(p25), used_p75: round4(p75) };
  }
  const k = MODEL.shrink_prior;
  const shrink = (mine: number, all: number) => (sorted.length * mine + k * all) / (sorted.length + k);
  return {
    category,
    n: sorted.length,
    median: round4(median),
    p25: round4(p25),
    p75: round4(p75),
    used: round4(shrink(median, global.median)),
    used_p25: round4(shrink(p25, global.p25)),
    used_p75: round4(shrink(p75, global.p75)),
  };
}

/** The calibration the whole board is priced from: live multiples by category, and the median age. */
export function calibrate(snapshot: Snapshot): Calibration {
  const live = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  // Each comparable's ratio is winsorised to the market's own 5th-95th percentile band before any
  // median is taken: one token trading at 400x its recorded TVL (a data artifact, not a pricing
  // signal) must not be allowed to price a whole category.
  const raw = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const bandLo = quantile(raw, 0.05);
  const bandHi = quantile(raw, 0.95);
  const clampRatio = (r: number) => Math.min(bandHi, Math.max(bandLo, r));
  const allRatios = live.map((p) => clampRatio(p.mcap_usd! / p.tvl_usd));
  const global = compStat('All live tokens', allRatios, null, null);
  const byCategory = new Map<string, CompStat>();
  const grouped = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const list = grouped.get(key) ?? [];
    list.push(clampRatio(p.mcap_usd! / p.tvl_usd));
    grouped.set(key, list);
  }
  for (const [key, ratios] of grouped) byCategory.set(key, compStat(key, ratios, allRatios, global));
  const ages = snapshot.protocols
    .filter(isPreToken)
    .map((p) => ageDays(snapshot.as_of, p.listed_at))
    .filter((a): a is number => a !== null)
    .sort((a, b) => a - b);
  return {
    global,
    by_category: byCategory,
    median_age_days: ages.length > 0 ? Math.round(quantile(ages, 0.5)) : 365,
    pre_token_size: snapshot.protocols.filter(isPreToken).length,
    live_size: snapshot.protocols.filter((p) => !isPreToken(p)).length,
  };
}

/** The multiples one protocol is priced with: its category's, or the global set when it has none. */
function multiplesFor(p: SnapshotProtocol, calib: Calibration): CompStat {
  if (p.category !== null) {
    const stat = calib.by_category.get(p.category);
    if (stat !== undefined) return stat;
  }
  return calib.global;
}

/** The confidence score taken apart: the points each part of a row's backing contributes. */
export function confidenceParts(comps: number, age: number | null, tvlUsd: number, change7d: number | null): { base: number; comps: number; age: number; tvl: number; week: number } {
  const parts = { base: 40, comps: 0, age: 0, tvl: 3, week: 0 };
  if (comps >= 10) parts.comps = 22;
  else if (comps >= 5) parts.comps = 16;
  else if (comps >= 2) parts.comps = 10;
  else if (comps === 1) parts.comps = 5;
  if (age !== null) parts.age = 14;
  if (tvlUsd >= 1_000_000_000) parts.tvl = 14;
  else if (tvlUsd >= 100_000_000) parts.tvl = 10;
  else if (tvlUsd >= 10_000_000) parts.tvl = 6;
  const move = change7d === null ? null : Math.abs(change7d);
  if (move === null) parts.week = -4;
  else if (move > 100) parts.week = -12;
  else if (move > 50) parts.week = -6;
  return parts;
}

/** How much the number can be trusted, 0 to 100: comps behind it, a recorded age, TVL depth, a calm week. */
function confidenceFor(p: SnapshotProtocol, comps: number, age: number | null): number {
  const parts = confidenceParts(comps, age, p.tvl_usd, p.change_7d);
  const raw = parts.base + parts.comps + parts.age + parts.tvl + parts.week;
  return Math.max(5, Math.min(97, raw));
}

/** One protocol priced: the implied value, its range, and every part of the working. */
export function priceProtocol(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  calib: Calibration,
): { implied: number; low: number; high: number; stat: CompStat; growthPct: number; growthMult: number; maturityMult: number; age: number | null; confidence: number } {
  const stat = multiplesFor(p, calib);
  const age = ageDays(snapshot.as_of, p.listed_at);
  const growthPct = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * MODEL.growth_weight;
  const ageForModel = age ?? calib.median_age_days;
  const maturityMult = MODEL.maturity_floor + (Math.min(Math.max(ageForModel, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  const implied = Math.max(1, Math.round(p.tvl_usd * stat.used * growthMult * maturityMult));
  const low = Math.min(implied, Math.max(1, Math.round(p.tvl_usd * stat.used_p25 * growthMult * maturityMult)));
  const high = Math.max(implied, Math.max(1, Math.round(p.tvl_usd * stat.used_p75 * growthMult * maturityMult)));
  return { implied, low, high, stat, growthPct, growthMult, maturityMult, age, confidence: confidenceFor(p, stat.n, age) };
}

/** Typical gas for one transaction on a chain, in dollars: the farm plan's stated price list. */
const GAS_USD: Record<string, number> = {
  Ethereum: 6,
  Solana: 0.05,
  Base: 0.15,
  Arbitrum: 0.25,
  Optimism: 0.2,
  'BNB Chain': 0.3,
  Polygon: 0.05,
  Avalanche: 0.4,
  'zkSync Era': 0.2,
  Linea: 0.2,
  Scroll: 0.25,
  Mantle: 0.1,
  Gnosis: 0.05,
  Celo: 0.05,
  Fantom: 0.05,
  Cronos: 0.1,
};

/** The chain of the protocol's own chains where a transaction costs least, and that cost. */
function cheapestChain(p: SnapshotProtocol): { chain: string; gas: number } {
  let best: { chain: string; gas: number } | null = null;
  for (const chain of p.chains) {
    const gas = GAS_USD[chain] ?? 1;
    if (best === null || gas < best.gas || (gas === best.gas && chain < best.chain)) best = { chain, gas };
  }
  return best ?? { chain: 'its main chain', gas: 1 };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 75;
  if (age < 365) return 60;
  if (age < 730) return 45;
  return 30;
}

/** A dollar figure the way a plan states it: cents only when they are the whole figure. */
function usd(n: number): string {
  return n < 10 ? `$${round2(n).toFixed(2)}` : `$${Math.round(n)}`;
}

/** The category's core action and its follow-up, in words a farmer can follow. */
function actionsFor(p: SnapshotProtocol, capital: number, chain: string): { core: string; second: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      core: `Supply ${usd(capital)} of USDC to ${name} on ${chain} and leave it supplied.`,
      second: `Borrow about 30% of the supplied value in the same ${name} market and re-supply it once, keeping the health factor above 2.`,
    };
  }
  if (c.includes('bridge') || c.includes('canonical')) {
    return {
      core: `Bridge ${usd(capital)} of USDC to ${chain} through ${name} and hold the bridged balance there.`,
      second: `Use the bridged funds in one app on ${chain}, then bridge a small amount back a week later so both directions count.`,
    };
  }
  if (c.includes('staking') || c.includes('restak') || c.includes('staking pool')) {
    return {
      core: `Stake ${usd(capital)} of the chain's gas asset through ${name} on ${chain} and keep the receipt token in the same wallet.`,
      second: `Put the receipt token to work once in a listed money market or pool on ${chain}, so the stake shows real activity.`,
    };
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('farm') || c.includes('liquidity')) {
    return {
      core: `Add ${usd(capital)} of liquidity to ${name}'s busiest USDC pool on ${chain} and keep the LP position open.`,
      second: `Stake the LP receipt in ${name}'s gauge or farm tab, so the position earns and the wallet is counted.`,
    };
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return {
      core: `Deposit ${usd(capital)} of USDC as margin on ${name} on ${chain} and open one small hedged position.`,
      second: `Place one small hedged trade a week on ${name}, each under 10% of the margin, and close none in a loss chase.`,
    };
  }
  if (c.includes('prediction')) {
    return {
      core: `Fund ${name} with ${usd(capital)} on ${chain} and take one position in its most liquid market.`,
      second: `Take a second position in a different ${name} market each week rather than adding to the first.`,
    };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('manager')) {
    return {
      core: `Deposit ${usd(capital)} into a ${name} vault on ${chain} and keep the vault shares in the same wallet.`,
      second: `After two weeks, add a small top-up deposit to the same ${name} vault, so it records a returning wallet.`,
    };
  }
  if (c.includes('rwa')) {
    return {
      core: `Subscribe ${usd(capital)} to ${name}'s yield asset on ${chain} and hold it in the farming wallet.`,
      second: `Finish ${name}'s own onboarding or attestation step if it offers one, and hold through one full distribution.`,
    };
  }
  if (c.includes('stable') || c.includes('wrapper')) {
    return {
      core: `Mint ${usd(capital)} of the stable asset through ${name} on ${chain} and hold it in the farming wallet.`,
      second: `Use the minted stablecoin once in a listed pool or lending market on ${chain}, so the mint is not the wallet's only act.`,
    };
  }
  if (c.includes('insurance')) {
    return {
      core: `Buy ${usd(capital)} of cover from ${name} on ${chain} for the longest term it lists.`,
      second: `Renew or extend the ${name} cover once before it lapses, so the wallet shows two terms.`,
    };
  }
  if (c.includes('chain')) {
    return {
      core: `Bridge ${usd(capital)} of USDC to ${name}'s chain and make it this wallet's home chain for the farm.`,
      second: `Use two different apps on ${name}'s chain in the first week, so the wallet is not a one-transaction address.`,
    };
  }
  return {
    core: `Deposit ${usd(capital)} of USDC into ${name} on ${chain} and keep the position open.`,
    second: `Repeat a smaller deposit into ${name} a week later, so the wallet shows a returning user, not a single touch.`,
  };
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time, and the plan's totals.
 * The plan is derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): { steps: FarmStep[]; totals: PlanTotals } {
  const { chain, gas } = cheapestChain(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.max(2, Math.ceil(hold / 7));
  const { core, second } = actionsFor(p, capital, chain);
  const gasText = usd(gas);
  const steps: FarmStep[] = [
    {
      text: `Open a fresh wallet for ${p.name} alone, write its seed phrase on paper, and fund it on ${chain} with the plan's capital plus gas.`,
      cost: `about ${gasText} of gas to fund`,
      time: '10 minutes',
    },
    {
      text: core,
      cost: `${usd(capital)} of capital and about ${gasText} of gas`,
      time: '15 minutes',
    },
    {
      text: second,
      cost: `about ${gasText} of gas`,
      time: '10 minutes',
    },
    {
      text: `Repeat one small qualifying action on ${p.name} every week — a deposit, a swap, a vote or a claim — for ${weeks} weeks.`,
      cost: `about ${gasText} of gas a week, ${usd(gas * weeks)} over the plan`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days without moving it to another wallet, so the activity spans more than one snapshot.`,
      cost: `the ${usd(capital)} stays in the position; no fee`,
      time: `${hold} days`,
    },
    {
      text: `Once a month, open ${p.name}'s own points or rewards page from its official site and claim only there; never pay a fee or a third-party site to claim.`,
      cost: 'nothing to check; claiming is free when it opens',
      time: '10 minutes a month',
    },
    {
      text: `Keep a farm log (wallet, dates, transaction hashes, amounts) and, when you exit, withdraw in two tranches a week apart so no single failure strands the position.`,
      cost: `about ${gasText} of gas to exit`,
      time: '20 minutes',
    },
  ];
  const cash = round2(gas * (4 + weeks));
  return { steps, totals: { capital_usd: capital, cash_usd: cash, hold_days: hold, weeks } };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, calib: Calibration): BoardRow[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, whatever the board's own rule would say about it.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The radar proper: every rankable protocol that records no token, at any size.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const watchlist = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => ({ p, priced: priceProtocol(p, snapshot, calib) }));
  scored.sort((a, b) => b.priced.implied - a.priced.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const plan = farmPlan(s.p, s.priced.age);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      watchlist: watchlist.has(s.p.slug),
      age_days: s.priced.age,
      implied_value_usd: s.priced.implied,
      value_low_usd: s.priced.low,
      value_high_usd: s.priced.high,
      confidence: s.priced.confidence,
      model: {
        multiple: s.priced.stat.used,
        multiple_comps: s.priced.stat.n,
        growth_pct: s.priced.growthPct,
        growth_multiplier: round4(s.priced.growthMult),
        maturity_multiplier: round4(s.priced.maturityMult),
        age_days: s.priced.age,
      },
      plan: plan.totals,
      farm_steps: plan.steps.map(stepText),
    };
  });
}

/**
 * The live-token protocols the model is priced from, by market cap: every live protocol whose market
 * cap and TVL both stand, so its mcap/TVL ratio exists. These are the comparables themselves, shown
 * whole — the dashboard's Live view is the calibration set, never a ranking.
 */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: round4(p.mcap_usd! / p.tvl_usd),
    }));
}

/** The median 7-day change of the pre-token protocols in each category: the week a row is read against. */
function categoryWeeks(snapshot: Snapshot): Map<string, number> {
  const grouped = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) || p.category === null || p.change_7d === null) continue;
    const list = grouped.get(p.category) ?? [];
    list.push(p.change_7d);
    grouped.set(p.category, list);
  }
  const out = new Map<string, number>();
  for (const [category, values] of grouped) {
    const sorted = [...values].sort((a, b) => a - b);
    out.set(category, round2(quantile(sorted, 0.5)));
  }
  return out;
}

/** Every pre-token protocol the board did not rank, with its reason, in TVL order. */
export function excludedRows(snapshot: Snapshot, board: BoardRow[]): ExcludedRow[] {
  const ranked = new Set(board.map((r) => r.slug));
  return snapshot.protocols
    .filter((p) => isPreToken(p) && !ranked.has(p.slug))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      reason: exclusionReason(p) ?? 'set aside',
    }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const calib = calibrate(snapshot);
  const board = buildBoard(snapshot, calib);
  const comps = [...calib.by_category.values()].sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));
  const weeks = categoryWeeks(snapshot);
  const rows: RadarRow[] = board.map((r) => ({
    ...r,
    category_week_pct: r.category !== null ? weeks.get(r.category) ?? null : null,
    confidence_parts: confidenceParts(r.model.multiple_comps, r.age_days, r.tvl_usd, r.change_7d),
  }));
  const excluded = excludedRows(snapshot, board);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    constants: MODEL,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    pre_token_size: calib.pre_token_size,
    live_size: calib.live_size,
    median_age_days: calib.median_age_days,
    global_comp: calib.global,
    comps,
    rows,
    live: liveRows(snapshot),
    excluded,
    excluded_size: excluded.length,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
