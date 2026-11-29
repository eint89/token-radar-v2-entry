// token-radar-01, model "radar-3".
//
// What this file does, in order:
//   1. reads the sealed snapshot's shape (parseSnapshot),
//   2. splits its protocols into three sets: the live calibration set (a token
//      already trades), the ranked board (records no token and is a launch
//      candidate under the watchlist's own product rule, size floor removed),
//      and the register (records no token but is a wrapped, staked, bridged or
//      exchange product of one that trades, a superseded version, or an
//      exchange's own record — valued by reference, never ranked),
//   3. calibrates a value multiple per category from the live set's own
//      market-cap/TVL ratios, winsorised and shrunk toward the global median,
//   4. prices every board protocol as TVL x multiple x growth x maturity,
//      with a p25-p75 range widened by a five-part confidence score,
//   5. writes an eight-step farm plan per board protocol, every step priced
//      in dollars and minutes from the tables stated below,
//   6. assembles the dashboard's data (buildRadar) and the page script text
//      (dataScript), and re-checks the board against the gate (boardIssue).
//
// Every figure derives from the snapshot alone. Nothing here reads a clock
// or a random source: two runs on the same snapshot write the same bytes.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/** One farm-plan step before it is flattened into the board's string shape. */
interface Step {
  text: string;
  cost: number;
  minutes: number;
}

export interface ConfPart {
  label: string;
  points: number;
  max: number;
  note: string;
}

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  growth_factor: number;
  maturity_factor: number;
  range_low_usd: number;
  range_high_usd: number;
  confidence: number;
}

export interface DetailRow extends BoardRow {
  chains: string[];
  listed_at: string | null;
  comp_count: number;
  category_median: number | null;
  conf_parts: ConfPart[];
  plan_cash_usd: number;
  plan_capital_usd: number;
  plan_weeks: number;
  plan_minutes: number;
  week_vs_category: number | null;
  peers: { slug: string; name: string; implied_value_usd: number }[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

export interface RegisterRow {
  slug: string;
  name: string;
  category: string;
  tvl_usd: number;
  reason: string;
  ref_multiple: number | null;
}

export interface Calibration {
  category: string;
  n: number;
  p25: number;
  median: number;
  p75: number;
  used: number;
  used_p25: number;
  used_p75: number;
}

export interface Radar {
  as_of: string;
  source: string;
  floor_usd: number;
  early_size: number;
  live_size: number;
  register_size: number;
  watchlist_size: number;
  global: { p5: number; p25: number; median: number; p75: number; p95: number; n: number };
  calibration: Calibration[];
  rows: DetailRow[];
  live: LiveRow[];
  register: RegisterRow[];
  movers: { gainers: { slug: string; name: string; change_7d: number }[]; fallers: { slug: string; name: string; change_7d: number }[] };
  gas: [string, number][];
  constants: { shrinkage: number; growth_weight: number; growth_floor: number; growth_cap: number; median_age_days: number };
}

// ---------------------------------------------------------------------------
// Stated constants. Each is printed on the dashboard's Method view, so a
// reader can argue with every one of them; none is hidden inside a formula.
// ---------------------------------------------------------------------------

/** Live ratios are clamped into the global [p5, p95] band before any use. */
const BAND_LO_Q = 0.05;
const BAND_HI_Q = 0.95;
/** Category statistics are shrunk toward the global ones by this prior weight. */
const SHRINKAGE = 6;
/** A week of TVL growth moves value by this share of itself, after clamping. */
const GROWTH_WEIGHT = 0.45;
const GROWTH_FLOOR = -50;
const GROWTH_CAP = 150;
/** Maturity: 0.55 + 0.45 * age / (age + median age of dated candidates). */
const MATURITY_BASE = 0.55;
const MATURITY_SPAN = 0.45;
/** Suggested position: this share of the protocol's TVL, floored and capped. */
const POSITION_SHARE = 0.00002;
const POSITION_MIN = 250;
const POSITION_MAX = 25_000;
/** Cost of moving capital between chains once, dollars. */
const BRIDGE_FEE = 4;

/**
 * Typical cost of one simple transaction, in dollars, on each chain the
 * snapshot names — the farm plans' own assumption, stated so it can be
 * argued with. Chains the table does not name pay DEFAULT_GAS.
 */
const GAS_USD: Record<string, number> = {
  Ethereum: 6.4, 'BNB Chain': 0.32, Solana: 0.02, Base: 0.06, Arbitrum: 0.14,
  Optimism: 0.11, Polygon: 0.02, 'Polygon zkEVM': 0.05, Avalanche: 0.24,
  'zkSync Era': 0.09, Linea: 0.07, Scroll: 0.08, Mantle: 0.03, Blast: 0.05,
  Mode: 0.04, Fantom: 0.03, Gnosis: 0.01, Celo: 0.01, Sui: 0.01, Aptos: 0.01,
  Near: 0.01, Tron: 0.9, Bitcoin: 1.2, Starknet: 0.05, Taiko: 0.04, Zora: 0.03,
  Fraxtal: 0.03, Manta: 0.04, Sei: 0.01, Berachain: 0.02, Sonic: 0.01,
  Unichain: 0.03, Ink: 0.03, 'World Chain': 0.03, 'X Layer': 0.02, BOB: 0.04,
  Corn: 0.02, Core: 0.02, 'ZKsync Era': 0.09, Chiliz: 0.02, Moonbeam: 0.03,
  Kava: 0.02, Cronos: 0.03, Aurora: 0.01, Harmony: 0.01, Metis: 0.05,
  Boba: 0.04, Fuse: 0.01, 'XDC Network': 0.01, Hedera: 0.01, Algorand: 0.01,
  Stellar: 0.01, EOS: 0.01, Waves: 0.01, Icon: 0.01, Ontology: 0.01,
  CosmosHub: 0.01, Osmosis: 0.01, Injective: 0.01, Celestia: 0.01,
  'Neutron': 0.01, SeiNetwork: 0.01,
};
const DEFAULT_GAS = 0.5;

/** Categories whose product is a wrapped, staked or exchange form of a token
 *  that already trades — the watchlist rule's own exclusion list. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** The two working actions of a farm plan, per category, in the plan's words.
 *  {a} is the core position's dollars, {b} the second position's dollars. */
const ACTIONS: Record<string, [string, string]> = {
  Lending: [
    'Supply {a} of the deepest deposit asset (the main stablecoin or ETH market) to the money market and leave it supplied',
    'Borrow {b} against the position at under 55% loan-to-value in the same asset and re-supply it once — a single loop, no leverage spiral',
  ],
  Dexs: [
    'Provide {a} of liquidity to the busiest pair, split evenly across both sides, in the range the pool actually trades in',
    'Hold {b} back for real swaps: trade a small amount on each weekly visit so the wallet reads as a user, not only a deposit',
  ],
  Yield: [
    'Deposit {a} into the flagship vault and keep the receipt token in the same wallet for the whole campaign',
    'Place {b} in a second vault of the same protocol and rotate it monthly, so both strategies carry your address',
  ],
  'Yield Aggregator': [
    'Deposit {a} into the aggregator’s main vault for the protocol’s home market',
    'Rotate {b} through a second vault each month instead of chasing the highest printed yield',
  ],
  CDP: [
    'Open a vault with {a} of collateral and mint the protocol’s stablecoin at under half the liquidation ratio',
    'Hold {b} of the minted stablecoin in the protocol’s own stability or staking pool',
  ],
  Derivatives: [
    'Post {a} as margin and trade small, plain size — a few contracts a week, no exotic structures',
    'Keep {b} as a margin buffer and, where an options side exists, buy one small hedge a month instead of more leverage',
  ],
  RWA: [
    'Subscribe {a} to the shortest-duration offering your tier can enter, and hold it to its first distribution',
    'Keep {b} in the protocol’s cash-like product so a second subscription window can be taken without new funding',
  ],
  'Basis Trading': [
    'Open the basis position with {a}: the spot leg and the hedge leg placed in the same session',
    'Reserve {b} purely as the funding buffer, topped up whenever the weekly check shows it drawn down',
  ],
  'Risk Curators': [
    'Allocate {a} through the largest curator’s vault on the main lending market it serves',
    'Split {b} across a second curator on the same market, so two strategies carry the address',
  ],
  'Onchain Capital Allocator': [
    'Deposit {a} into the allocator’s main strategy and leave the position untouched between weekly checks',
    'Direct {b} to its secondary strategy, so the wallet appears in both books',
  ],
  Chain: [
    'Bring {a} of activity onto the chain itself: hold a working balance and make real transactions every week',
    'Spend {b} across the chain’s two busiest native applications, so the activity is not a single contract',
  ],
  'Staking Pool': [
    'Stake {a} through the pool and hold the position for the full campaign window',
    'Commit {b} to the pool’s second product (its bond or vault side) where one is offered',
  ],
  Indexes: [
    'Buy {a} of the flagship index and hold it; an index position is the activity here',
    'Keep {b} for the monthly rebalance fees and one top-up after any large index change',
  ],
  Privacy: [
    'Deposit {a} into the shielded pool in three small tranches a week apart, not one lump',
    'Cycle {b} through one shield and unshield round a month, keeping amounts ordinary',
  ],
};
const DEFAULT_ACTIONS: [string, string] = [
  'Use the protocol’s main product with {a} — the position its own front page leads with',
  'Add a second, smaller position of {b} in its secondary product, so the wallet is not a one-transaction address',
];

// ---------------------------------------------------------------------------
// Small deterministic helpers.
// ---------------------------------------------------------------------------

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

/** Nearest-rank percentile of an ascending array. */
function pct(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const idx = clamp(Math.ceil(q * sortedAsc.length) - 1, 0, sortedAsc.length - 1);
  return sortedAsc[idx]!;
}

function medianOf(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return pct(s, 0.5);
}

/** Whole dollars, grouped, for plan text: $1,250. */
function usd(x: number): string {
  return `$${Math.round(x).toLocaleString('en-US')}`;
}

/** Costs in plan text keep their cents under $10: a $0.02 transaction must
 *  not print as $0, or the plan reads as costless when it is merely cheap. */
function usd2(x: number): string {
  return x < 10 ? `$${x.toFixed(2)}` : usd(x);
}

/** Factors are priced at four decimals: the printed factor and the priced
 *  factor are then the same number, so a reader multiplying the detail
 *  page's waterfall lands on the printed implied value. */
function r4(x: number): number {
  return Math.round(x * 10_000) / 10_000;
}

/** Days between two YYYY-MM-DD dates, UTC, no clock involved. */
function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function gasOf(chain: string): number {
  return GAS_USD[chain] ?? DEFAULT_GAS;
}

/** The protocol's chains ordered cheapest-first, ties by name. */
function chainsByGas(p: Protocol): string[] {
  return [...p.chains].sort((a, b) => gasOf(a) - gasOf(b) || (a < b ? -1 : 1));
}

// ---------------------------------------------------------------------------
// Snapshot parsing and the three-way split.
// ---------------------------------------------------------------------------

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist must be arrays');
  }
  return raw;
}

function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null && p.mcap_usd === null;
}

/** Why a no-token protocol is registered rather than ranked, or null when it
 *  is a launch candidate. The classes are the watchlist rule's own. */
function registerReason(p: Protocol): string | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) {
    if (p.category === 'CEX') return 'an exchange’s own record — custody and order-book balances, not a protocol awaiting a launch';
    if (p.category === 'Bridge' || p.category === 'Canonical Bridge') return 'a bridged form of an asset that already trades — the launch it points at already happened';
    return 'a staked form of an asset that already trades — its value is the underlying token’s, already priced';
  }
  if (VERSION_SUFFIX.test(p.name)) return 'a versioned record of a product whose earlier version is the launch subject — ranking both would count one product twice';
  for (const ex of EXCHANGE_PREFIXES) {
    if (p.name.startsWith(ex)) return 'an exchange’s product wearing the exchange’s name — the asset behind it already trades';
  }
  if (WRAPPED_WORD.test(p.name)) return 'a wrapped or staked product by its own name — the underlying token already trades';
  return null;
}

// ---------------------------------------------------------------------------
// Calibration: what a dollar of TVL is worth, per category, from the live set.
// ---------------------------------------------------------------------------

interface CategoryStats {
  n: number;
  p25: number;
  median: number;
  p75: number;
  dispersion: number;
}

function calibrate(snapshot: Snapshot): {
  global: Radar['global'];
  byCategory: Map<string, CategoryStats>;
  live: LiveRow[];
} {
  const liveAll = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const ratios = liveAll.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const bandLo = pct(ratios, BAND_LO_Q);
  const bandHi = pct(ratios, BAND_HI_Q);
  const winsor = (r: number) => clamp(r, bandLo, bandHi);
  const w = ratios.map(winsor);
  const global = {
    p5: pct(w, 0.05), p25: pct(w, 0.25), median: pct(w, 0.5), p75: pct(w, 0.75), p95: pct(w, 0.95),
    n: liveAll.length,
  };
  const groups = new Map<string, number[]>();
  for (const p of liveAll) {
    const cat = p.category ?? 'Uncategorised';
    const arr = groups.get(cat) ?? [];
    arr.push(winsor(p.mcap_usd! / p.tvl_usd));
    groups.set(cat, arr);
  }
  const byCategory = new Map<string, CategoryStats>();
  for (const [cat, arr] of groups) {
    const s = [...arr].sort((a, b) => a - b);
    const p25 = pct(s, 0.25);
    const p75 = pct(s, 0.75);
    byCategory.set(cat, {
      n: arr.length, p25, median: pct(s, 0.5), p75,
      dispersion: p75 + p25 === 0 ? 0 : (p75 - p25) / (p75 + p25),
    });
  }
  const live: LiveRow[] = liveAll
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category ?? 'Uncategorised',
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd!, ratio: round2(p.mcap_usd! / p.tvl_usd),
    }))
    .sort((a, b) => b.ratio - a.ratio || (a.slug < b.slug ? -1 : 1));
  return { global, byCategory, live };
}

/** A category statistic shrunk toward the global one by the prior weight. */
function shrunk(stats: CategoryStats | undefined, catValue: number, globalValue: number): number {
  const n = stats?.n ?? 0;
  return (n * catValue + SHRINKAGE * globalValue) / (n + SHRINKAGE);
}

// ---------------------------------------------------------------------------
// Confidence: five parts, printed separately, summing exactly to the score.
// ---------------------------------------------------------------------------

function confidenceParts(args: {
  compN: number;
  tvl: number;
  ageDays: number | null;
  change: number | null;
  dispersion: number;
  medianAge: number;
}): { parts: ConfPart[]; total: number } {
  const { compN, tvl, ageDays, change, dispersion, medianAge } = args;
  const raw: { label: string; max: number; value: number; note: string }[] = [
    {
      label: 'Comparable support', max: 30,
      value: 30 * (compN / (compN + SHRINKAGE)),
      note: compN === 0
        ? 'no live comparable trades in this category; the global median stands in'
        : `${compN} live comparable${compN === 1 ? '' : 's'} in its category`,
    },
    {
      label: 'TVL depth', max: 25,
      value: 25 * clamp(Math.log10(Math.max(tvl, 1) / 5_000_000) / Math.log10(1_000_000_000 / 5_000_000), 0, 1),
      note: 'TVL on the scale from the snapshot’s $5M floor to $1B',
    },
    {
      label: 'Track record', max: 15,
      value: ageDays === null ? 4 : 15 * (ageDays / (ageDays + medianAge)),
      note: ageDays === null ? 'no listing date reported' : `recorded for ${ageDays} days with no token`,
    },
    {
      label: 'Week stability', max: 15,
      value: change === null ? 7 : 15 - 12 * (clamp(Math.abs(change), 0, 150) / 150),
      note: change === null ? 'no seven-day figure reported' : `TVL moved ${change >= 0 ? '+' : ''}${round2(change)}% in the week`,
    },
    {
      label: 'Category coherence', max: 15,
      value: 15 * (1 - clamp(dispersion, 0, 1)),
      note: 'how tightly its category’s live multiples agree with each other',
    },
  ];
  const rawTotal = raw.reduce((s, r) => s + r.value, 0);
  const total = Math.round(rawTotal);
  // Largest-remainder rounding: integer parts that sum exactly to the total.
  const floors = raw.map((r) => Math.floor(r.value));
  let rest = total - floors.reduce((s, x) => s + x, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r.value - Math.floor(r.value) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  const points = [...floors];
  for (const o of order) {
    if (rest <= 0) break;
    points[o.i]! += 1;
    rest -= 1;
  }
  return {
    total,
    parts: raw.map((r, i) => ({ label: r.label, points: points[i]!, max: r.max, note: r.note })),
  };
}

// ---------------------------------------------------------------------------
// Farm plans: eight steps, each carrying its own cost and time.
// ---------------------------------------------------------------------------

function farmPlan(p: Protocol, ageDays: number | null): { steps: Step[]; cash: number; capital: number; weeks: number; minutes: number } {
  const chains = chainsByGas(p);
  const cheap = chains[0] ?? 'Ethereum';
  const home = p.chains[0] ?? cheap;
  const gas = gasOf(cheap);
  const capital = clamp(Math.round((p.tvl_usd * POSITION_SHARE) / 10) * 10, POSITION_MIN, POSITION_MAX);
  const core = Math.round(capital * 0.6);
  const second = capital - core;
  const weeks = ageDays === null ? 16 : clamp(Math.round(ageDays / 45), 8, 52);
  const [coreAction, secondAction] = ACTIONS[p.category ?? ''] ?? DEFAULT_ACTIONS;
  const fill = (t: string) => t.replace('{a}', usd(core)).replace('{b}', usd(second));
  const cat = p.category ?? 'its category';

  const steps: Step[] = [];
  steps.push({
    text: `Set up one fresh wallet for ${p.name} alone and fund it on ${cheap}, the cheapest of its ${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} at ${usd2(gas)} a transaction. Cost: ${usd2(gas * 2)} for the funding moves. Time: 20 minutes.`,
    cost: round2(gas * 2), minutes: 20,
  });
  if (cheap !== home) {
    steps.push({
      text: `Bridge the working capital from ${home}, where its TVL record is heaviest, to ${cheap} once, and keep every later action on ${cheap}. Cost: ${usd2(BRIDGE_FEE)} bridge fee plus ${usd2(gas)} gas. Time: 15 minutes.`,
      cost: round2(BRIDGE_FEE + gas), minutes: 15,
    });
  } else {
    steps.push({
      text: `Read the live contract addresses on the protocol’s own site and verify them against its documentation before any deposit; save both in the log. Cost: $0. Time: 25 minutes.`,
      cost: 0, minutes: 25,
    });
  }
  steps.push({
    text: `${fill(coreAction)}. Cost: ${usd2(gas * 2)} for the approval and the deposit. Time: 30 minutes to set up.`,
    cost: round2(gas * 2), minutes: 30,
  });
  steps.push({
    text: `${fill(secondAction)}. Cost: ${usd2(gas * 2)} for its two transactions. Time: 20 minutes to set up.`,
    cost: round2(gas * 2), minutes: 20,
  });
  const weeklyCost = round2(gas * 3);
  steps.push({
    text: `Hold the position for ${weeks} weeks — a runway scaled to its ${ageDays === null ? 'unreported' : `${ageDays}-day`} record — and make three small transactions a week on ${cheap} so the activity never goes quiet. Cost: ${usd2(weeklyCost)} a week, ${usd2(weeklyCost * weeks)} over the campaign. Time: 15 minutes a week.`,
    cost: round2(weeklyCost * weeks), minutes: 15 * weeks,
  });
  steps.push({
    text: `Keep a dated log of every transaction, balance and announcement for ${p.name}; eligibility snapshots are taken without warning and memory is not evidence. Cost: $0. Time: 10 minutes a week, ${10 * weeks} minutes in all.`,
    cost: 0, minutes: 10 * weeks,
  });
  steps.push({
    text: `When a token or points claim is announced, take the link only from the protocol’s own domain or its verified account, and check the contract address character by character before signing anything. Cost: $0. Time: 30 minutes, once.`,
    cost: 0, minutes: 30,
  });
  steps.push({
    text: `Claim on the first day the claim opens, swap half of any reward on ${cheap} within the week, and unwind the ${usd(capital)} position over the following two weeks rather than in one transaction. Cost: ${usd2(gas * 4)} for claim, swap and exits. Time: 45 minutes across the exit.`,
    cost: round2(gas * 4), minutes: 45,
  });
  void cat;
  const cash = round2(steps.reduce((s, x) => s + x.cost, 0));
  const minutes = steps.reduce((s, x) => s + x.minutes, 0);
  return { steps, cash, capital, weeks, minutes };
}

// ---------------------------------------------------------------------------
// The radar itself.
// ---------------------------------------------------------------------------

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: Radar } {
  const { global, byCategory, live } = calibrate(snapshot);
  const watch = new Set(snapshot.watchlist);

  const dated = snapshot.protocols
    .filter((p) => recordsNoToken(p) && p.listed_at !== null)
    .map((p) => daysBetween(p.listed_at!, snapshot.as_of))
    .sort((a, b) => a - b);
  const medianAge = Math.round(pct(dated, 0.5));

  const catWeek = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (recordsNoToken(p) && p.change_7d !== null) {
      const arr = catWeek.get(p.category ?? 'Uncategorised') ?? [];
      arr.push(p.change_7d);
      catWeek.set(p.category ?? 'Uncategorised', arr);
    }
  }

  const details: DetailRow[] = [];
  const register: RegisterRow[] = [];

  for (const p of snapshot.protocols) {
    if (!recordsNoToken(p)) continue;
    const reason = registerReason(p);
    const stats = byCategory.get(p.category ?? 'Uncategorised');
    if (reason !== null) {
      register.push({
        slug: p.slug, name: p.name, category: p.category ?? 'Uncategorised', tvl_usd: p.tvl_usd,
        reason, ref_multiple: stats ? round2(shrunk(stats, stats.median, global.median)) : round2(global.median),
      });
      continue;
    }
    const cat = p.category ?? 'Uncategorised';
    const multiple = r4(shrunk(stats, stats?.median ?? global.median, global.median));
    const m25 = r4(shrunk(stats, stats?.p25 ?? global.p25, global.p25));
    const m75 = r4(shrunk(stats, stats?.p75 ?? global.p75, global.p75));
    const growth = r4(1 + (GROWTH_WEIGHT * clamp(p.change_7d ?? 0, GROWTH_FLOOR, GROWTH_CAP)) / 100);
    const ageDays = p.listed_at === null ? null : daysBetween(p.listed_at, snapshot.as_of);
    const ageForCurve = ageDays ?? medianAge;
    const maturity = r4(MATURITY_BASE + MATURITY_SPAN * (ageForCurve / (ageForCurve + medianAge)));
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth * maturity));
    const conf = confidenceParts({
      compN: stats?.n ?? 0, tvl: p.tvl_usd, ageDays, change: p.change_7d,
      dispersion: stats?.dispersion ?? (global.p75 - global.p25) / (global.p75 + global.p25),
      medianAge,
    });
    // Widening is done on the log scale: the band's distance from the implied
    // value grows by the factor (2 - confidence/100) as a ratio, never as a
    // subtraction, so a weak row's low stays a positive share of its value
    // instead of collapsing through zero.
    const widen = 2 - conf.total / 100;
    const rawLow = p.tvl_usd * m25 * growth * maturity;
    const rawHigh = p.tvl_usd * m75 * growth * maturity;
    const low = Math.max(1, Math.round(implied * Math.pow(rawLow / implied, widen)));
    const high = Math.round(implied * Math.pow(rawHigh / implied, widen));
    const plan = farmPlan(p, ageDays);
    const weekArr = catWeek.get(cat) ?? [];
    details.push({
      slug: p.slug, name: p.name, rank: 0, implied_value_usd: implied,
      farm_steps: plan.steps.map((s) => s.text),
      category: cat, tvl_usd: p.tvl_usd, change_7d: p.change_7d, age_days: ageDays,
      watchlist: watch.has(p.slug),
      multiple, growth_factor: growth, maturity_factor: maturity,
      range_low_usd: low, range_high_usd: high, confidence: conf.total,
      chains: p.chains, listed_at: p.listed_at,
      comp_count: stats?.n ?? 0,
      category_median: stats ? round2(stats.median) : null,
      conf_parts: conf.parts,
      plan_cash_usd: plan.cash, plan_capital_usd: plan.capital,
      plan_weeks: plan.weeks, plan_minutes: plan.minutes,
      week_vs_category: p.change_7d === null || weekArr.length === 0
        ? null
        : round2(p.change_7d - medianOf(weekArr)),
      peers: [],
    });
  }

  details.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  details.forEach((d, i) => { d.rank = i + 1; });
  for (const d of details) {
    d.peers = details
      .filter((o) => o.category === d.category && o.slug !== d.slug)
      .slice(0, 5)
      .map((o) => ({ slug: o.slug, name: o.name, implied_value_usd: o.implied_value_usd }));
  }
  register.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));

  const ranked = details.filter((d) => d.change_7d !== null);
  const movers = {
    gainers: [...ranked].sort((a, b) => b.change_7d! - a.change_7d!).slice(0, 5)
      .map((d) => ({ slug: d.slug, name: d.name, change_7d: d.change_7d! })),
    fallers: [...ranked].sort((a, b) => a.change_7d! - b.change_7d!).slice(0, 5)
      .map((d) => ({ slug: d.slug, name: d.name, change_7d: d.change_7d! })),
  };

  const calibration: Calibration[] = [...byCategory.entries()]
    .map(([category, s]) => ({
      category, n: s.n, p25: round2(s.p25), median: round2(s.median), p75: round2(s.p75),
      used: round2(shrunk(s, s.median, global.median)),
      used_p25: round2(shrunk(s, s.p25, global.p25)),
      used_p75: round2(shrunk(s, s.p75, global.p75)),
    }))
    .sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));

  const board: BoardRow[] = details.map((d) => ({
    slug: d.slug, name: d.name, rank: d.rank, implied_value_usd: d.implied_value_usd,
    farm_steps: d.farm_steps, category: d.category, tvl_usd: d.tvl_usd,
    change_7d: d.change_7d, age_days: d.age_days, watchlist: d.watchlist,
    multiple: d.multiple, growth_factor: d.growth_factor, maturity_factor: d.maturity_factor,
    range_low_usd: d.range_low_usd, range_high_usd: d.range_high_usd, confidence: d.confidence,
  }));

  const radar: Radar = {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    early_size: details.length, live_size: live.length, register_size: register.length,
    watchlist_size: snapshot.watchlist.length,
    global: { p5: round2(global.p5), p25: round2(global.p25), median: round2(global.median), p75: round2(global.p75), p95: round2(global.p95), n: global.n },
    calibration, rows: details, live, register, movers,
    gas: Object.entries(GAS_USD).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)),
    constants: {
      shrinkage: SHRINKAGE, growth_weight: GROWTH_WEIGHT,
      growth_floor: GROWTH_FLOOR, growth_cap: GROWTH_CAP, median_age_days: medianAge,
    },
  };
  return { board, radar };
}

/** The dashboard's data as a script the page loads: window.RADAR = {...}. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** A plain-language reason the gate would refuse this board, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, outside 100-4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'a slug appears twice';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) if (!known.has(r.slug)) return `${r.slug} is not in the snapshot`;
  for (const s of snapshot.watchlist) if (!slugs.has(s)) return `watchlist protocol ${s} is missing`;
  const ranks = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i]!.rank !== i + 1) return `ranks are not exactly 1..${ranks.length}`;
    if (i > 0 && ranks[i]!.implied_value_usd > ranks[i - 1]!.implied_value_usd) return 'implied value rises as rank ascends';
  }
  if (new Set(board.map((r) => r.implied_value_usd)).size < 2) return 'every implied value is the same';
  for (const r of board) {
    if (r.implied_value_usd < 1 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug}: implied value out of range`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug}: ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim().length;
      if (t < 20 || t > 600) return `${r.slug}: a farm step trims to ${t} characters`;
    }
  }
  return null;
}
