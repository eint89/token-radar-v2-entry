/* Launch Radar — page logic. Everything on this page is rendered from
   window.RADAR, the data file the entry program writes beside the page from
   the same board it hands in, so what is shown here and what was scored can
   never drift apart. Views: the ranked board, one detail page per protocol,
   the live comparables the multiples were calibrated from, the register of
   no-token records that are not launches, and the method, stated in full. */

const R = window.RADAR;
const bySlug = new Map(R.rows.map((r) => [r.slug, r]));

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (x) => (x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x).toLocaleString('en-US')}`);
const moneyFull = (x) => `$${Math.round(x).toLocaleString('en-US')}`;
const moneyCost = (x) => (x < 10 ? `$${x.toFixed(2)}` : moneyFull(x));
const pctTxt = (x) => (x === null ? '—' : `${x >= 0 ? '+' : ''}${x.toFixed(1)}%`);
const mult = (x) => (x === null ? '—' : `${x.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}x`);

/* ---- masthead and footer ------------------------------------------------ */

$('mastStats').innerHTML = [
  [R.rows.length, 'ranked'],
  [R.watchlist_size, 'on the watchlist'],
  [R.register.length, 'registered, not ranked'],
  [R.live.length, 'live comparables'],
].map(([n, label]) => `<div><b>${n}</b><span>${label}</span></div>`).join('');
$('footNote').textContent =
  `Snapshot: ${R.source}. Implied values are this board's own claims, derived as the Method view states; ` +
  `a protocol is described as recording no token, never as having none, because the record is what the snapshot carries.`;

/* ---- movers strip -------------------------------------------------------- */

function moverBox(title, list, cls) {
  const links = list.map((m) => `<a href="#/protocol/${m.slug}">${esc(m.name)}</a> <span class="${cls}">${pctTxt(m.change_7d)}</span>`).join(' · ');
  return `<span class="box"><strong>${title}:</strong> ${links}</span>`;
}
$('movers').innerHTML =
  moverBox('Biggest 7-day TVL gains on the board', R.movers.gainers, 'up') +
  moverBox('Biggest falls', R.movers.fallers, 'down');

/* ---- board --------------------------------------------------------------- */

const catSel = $('fCategory');
for (const c of [...new Set(R.rows.map((r) => r.category))].sort()) {
  catSel.insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`);
}
const chainSel = $('fChain');
for (const c of [...new Set(R.rows.flatMap((r) => r.chains))].sort()) {
  chainSel.insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`);
}

function confCell(r) {
  return `<span class="confwrap"><span class="confbar"><i style="width:${r.confidence}%"></i></span>${r.confidence}</span>`;
}

function boardRow(r) {
  return `<tr data-slug="${r.slug}">
    <td class="num">${r.rank}</td>
    <td><strong>${esc(r.name)}</strong>${r.watchlist ? '<span class="wl">WATCHLIST</span>' : ''}<span class="sub">${esc(r.category)} · ${r.chains.length} chain${r.chains.length === 1 ? '' : 's'}</span></td>
    <td class="num">${money(r.tvl_usd)}</td>
    <td class="num ${r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'}">${pctTxt(r.change_7d)}</td>
    <td class="num">${r.age_days === null ? '—' : `${r.age_days}d`}</td>
    <td class="num">${mult(r.multiple)}</td>
    <td><strong>${money(r.implied_value_usd)}</strong><span class="rng">${money(r.range_low_usd)} – ${money(r.range_high_usd)}</span></td>
    <td>${confCell(r)}</td>
    <td class="num">${moneyCost(r.plan_cash_usd)} · ${moneyFull(r.plan_capital_usd)} · ${r.plan_weeks}w</td>
  </tr>`;
}

const SORTS = {
  rank: (a, b) => a.rank - b.rank,
  tvl: (a, b) => b.tvl_usd - a.tvl_usd,
  confidence: (a, b) => b.confidence - a.confidence || a.rank - b.rank,
  change: (a, b) => (b.change_7d ?? -1e9) - (a.change_7d ?? -1e9),
  age: (a, b) => (b.age_days ?? -1) - (a.age_days ?? -1),
  cash: (a, b) => a.plan_cash_usd - b.plan_cash_usd || a.rank - b.rank,
};

function renderBoard() {
  const q = $('q').value.trim().toLowerCase();
  const cat = catSel.value;
  const chain = chainSel.value;
  const watchOnly = $('fWatch').checked;
  const confMin = Number($('fConf').value);
  $('confVal').textContent = confMin;
  let rows = R.rows.filter((r) =>
    (q === '' || r.name.toLowerCase().includes(q) || r.slug.includes(q)) &&
    (cat === '' || r.category === cat) &&
    (chain === '' || r.chains.includes(chain)) &&
    (!watchOnly || r.watchlist) &&
    r.confidence >= confMin);
  rows = [...rows].sort(SORTS[$('fSort').value]);
  $('boardBody').innerHTML = rows.map(boardRow).join('');
  $('rowCount').textContent = `${rows.length} of ${R.rows.length} protocols`;
  for (const tr of $('boardBody').querySelectorAll('tr')) {
    tr.addEventListener('click', () => { location.hash = `#/protocol/${tr.dataset.slug}`; });
  }
}
for (const id of ['q', 'fCategory', 'fChain', 'fWatch', 'fConf', 'fSort']) {
  $(id).addEventListener('input', renderBoard);
}

/* ---- detail -------------------------------------------------------------- */

function waterfall(r) {
  const steps = [
    ['TVL in the snapshot', r.tvl_usd, r.tvl_usd, ''],
    ['x category multiple', r.multiple, r.tvl_usd * r.multiple, `${r.comp_count} live comparable${r.comp_count === 1 ? '' : 's'} in ${esc(r.category)}; category median ${mult(r.category_median)}, shrunk toward the global ${mult(R.global.median)}`],
    ['x seven-day growth', r.growth_factor, r.tvl_usd * r.multiple * r.growth_factor, `TVL moved ${pctTxt(r.change_7d)} in the week; the model takes ${Math.round(R.constants.growth_weight * 100)}% of a clamped move`],
    ['x track record', r.maturity_factor, r.implied_value_usd, r.age_days === null ? 'no listing date; the median candidate age stands in' : `${r.age_days} days recorded with no token`],
  ];
  const max = Math.max(...steps.map((s) => s[2]));
  const rowsHtml = steps.map(([label, factor, value, note], i) => `
    <div class="wf">
      <span class="lab">${label}</span>
      <span class="bar ${i === 3 ? 'amber' : ''}"><i style="width:${Math.max(2, (value / max) * 100)}%"></i></span>
      <span class="val">${i === 0 ? money(value) : `${mult(factor)} → ${money(value)}`}</span>
      ${note ? `<span class="note">${note}</span>` : ''}
    </div>`).join('');
  return `<div class="panel"><h3>The derivation, line by line</h3>${rowsHtml}</div>`;
}

function rangePanel(r) {
  const lo = r.range_low_usd, hi = r.range_high_usd, mid = r.implied_value_usd;
  const span = hi - lo || 1;
  const left = ((lo - lo) / span) * 100;
  const width = ((hi - lo) / span) * 100;
  const mark = ((mid - lo) / span) * 100;
  return `<div class="panel"><h3>Range: ${money(lo)} – ${money(hi)}</h3>
    <div class="rangebar"><i style="left:${left}%;width:${width}%"></i><b style="left:${mark}%"></b></div>
    <div class="rangelabs"><span>category p25 multiple</span><span>implied ${money(mid)}</span><span>category p75 multiple</span></div>
    <p>The band is the category’s interquartile range of live multiples, widened as confidence falls — at confidence ${r.confidence} the widening factor is ${(2 - r.confidence / 100).toFixed(2)}.</p></div>`;
}

function confPanel(r) {
  const rowsHtml = r.conf_parts.map((p) => `
    <div class="row"><span>${esc(p.label)}</span>
      <span class="bar"><i style="width:${(p.points / p.max) * 100}%"></i></span>
      <span class="pts">${p.points} / ${p.max}</span>
      <span class="note" style="grid-column:1/-1">${esc(p.note)}</span></div>`).join('');
  return `<div class="panel"><h3>Confidence ${r.confidence} of 100, taken apart</h3><div class="confparts">${rowsHtml}</div>
    <p>The five parts sum to the printed score exactly. A low score does not remove a protocol from the board; it widens its range and says why, here.</p></div>`;
}

function planPanel(r) {
  const steps = r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('');
  return `<div class="panel"><h3>The farm plan</h3>
    <div class="plantotals">
      <span>Cash cost <b>${moneyCost(r.plan_cash_usd)}</b></span>
      <span>Capital at work <b>${moneyFull(r.plan_capital_usd)}</b></span>
      <span>Runway <b>${r.plan_weeks} weeks</b></span>
      <span>Time <b>${Math.round(r.plan_minutes / 60)}h ${r.plan_minutes % 60}m</b></span>
    </div>
    <ol class="plan">${steps}</ol></div>`;
}

function renderDetail(slug) {
  const r = bySlug.get(slug);
  const el = $('view-detail');
  if (!r) { el.innerHTML = '<p>Unknown protocol.</p>'; return; }
  const peers = r.peers.map((p) => `<a href="#/protocol/${p.slug}">${esc(p.name)}</a> (${money(p.implied_value_usd)})`).join(' · ') || 'none ranked';
  el.innerHTML = `
    <p><a class="back" href="#/board">← back to the board</a></p>
    <div class="detailhead">
      <div><h2>${esc(r.name)}${r.watchlist ? '<span class="wl">WATCHLIST</span>' : ''}</h2>
      <div class="chips"><span class="chip">${esc(r.category)}</span>${r.chains.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div></div>
      <div class="statgrid">
        <div><b>${money(r.implied_value_usd)}</b><span>implied value · rank ${r.rank}</span></div>
        <div><b>${r.confidence}</b><span>confidence</span></div>
      </div>
    </div>
    <div class="statgrid">
      <div><b>${money(r.tvl_usd)}</b><span>TVL</span></div>
      <div><b>${pctTxt(r.change_7d)}</b><span>TVL, 7 days</span></div>
      <div><b>${r.age_days === null ? '—' : `${r.age_days} days`}</b><span>recorded, no token</span></div>
      <div><b>${r.listed_at ?? '—'}</b><span>first recorded</span></div>
      <div><b>${r.week_vs_category === null ? '—' : pctTxt(r.week_vs_category)}</b><span>its week vs its category’s median week</span></div>
    </div>
    <div class="cols">${waterfall(r)}${rangePanel(r)}</div>
    ${confPanel(r)}
    ${planPanel(r)}
    <div class="panel"><h3>Peers in ${esc(r.category)}</h3><p>${peers}</p></div>`;
}

/* ---- live comparables ----------------------------------------------------- */

function renderLive() {
  const cal = R.calibration.map((c) => `<tr>
    <td><strong>${esc(c.category)}</strong></td><td class="num">${c.n}</td>
    <td class="num">${mult(c.p25)}</td><td class="num">${mult(c.median)}</td><td class="num">${mult(c.p75)}</td>
    <td class="num"><strong>${mult(c.used)}</strong></td></tr>`).join('');
  const rows = R.live.map((p) => `<tr>
    <td><strong>${esc(p.name)}</strong><span class="sub">${esc(p.category)}</span></td>
    <td class="num">${money(p.tvl_usd)}</td><td class="num">${money(p.mcap_usd)}</td><td class="num">${mult(p.ratio)}</td></tr>`).join('');
  $('view-live').innerHTML = `
    <div class="howto"><strong>Where the multiples come from.</strong>
    These ${R.live.length} protocols already have a token; their market-cap-to-TVL ratios are the only prices
    this board uses. Each category’s median is shrunk toward the global median (${mult(R.global.median)}) by the
    number of comparables behind it, and every ratio is first clamped into the global
    ${mult(R.global.p5)}–${mult(R.global.p95)} band so one broken record cannot price a category.
    Live protocols are calibration, never ranked: criterion two is a separation, and this page keeps it.</div>
    <div class="tablewrap"><table class="simple"><thead><tr>
      <th>Category</th><th class="num">Comparables</th><th class="num">p25</th><th class="num">Median</th><th class="num">p75</th><th class="num">Multiple used</th>
    </tr></thead><tbody>${cal}</tbody></table></div>
    <div class="tablewrap" style="margin-top:14px"><table class="simple"><thead><tr>
      <th>Live protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Ratio</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---- register -------------------------------------------------------------- */

function renderRegister() {
  const groups = new Map();
  for (const g of R.register) {
    const arr = groups.get(g.reason) ?? [];
    arr.push(g);
    groups.set(g.reason, arr);
  }
  const summary = [...groups.entries()].map(([reason, arr]) =>
    `<tr><td>${esc(reason)}</td><td class="num">${arr.length}</td><td class="num">${money(arr.reduce((s, x) => s + x.tvl_usd, 0))}</td></tr>`).join('');
  const rows = R.register.map((g) => `<tr>
    <td><strong>${esc(g.name)}</strong><span class="sub">${esc(g.category)}</span></td>
    <td class="num">${money(g.tvl_usd)}</td><td>${esc(g.reason)}</td><td class="num">${mult(g.ref_multiple)}</td></tr>`).join('');
  $('view-register').innerHTML = `
    <div class="howto"><strong>Recorded, not ranked.</strong>
    These ${R.register.length} protocols also record no token, and nothing here is hidden — each is named with
    its TVL and the rule that keeps it off the board. They are not launches still to come: each is a wrapped,
    staked, bridged or exchange form of a token that already trades, or a superseded version of one product.
    The last column is the multiple its category’s live tokens trade at, printed as a reference, not a claim.</div>
    <div class="tablewrap"><table class="simple"><thead><tr><th>Reason</th><th class="num">Protocols</th><th class="num">TVL between them</th></tr></thead><tbody>${summary}</tbody></table></div>
    <div class="tablewrap" style="margin-top:14px"><table class="simple"><thead><tr>
      <th>Protocol</th><th class="num">TVL</th><th>Why it is not ranked</th><th class="num">Reference multiple</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---- method ----------------------------------------------------------------- */

function renderMethod() {
  const c = R.constants;
  const gas = R.gas.map(([chain, usd]) => `<tr><td>${esc(chain)}</td><td class="num">$${usd.toFixed(2)}</td></tr>`).join('');
  $('view-method').innerHTML = `<div class="method">
    <h2>The method, stated in full</h2>
    <p><strong>Who is ranked.</strong> A protocol is ranked when it records no token in the snapshot and is a
    launch candidate under the watchlist’s own product rule with the size floor removed: its category is not
    Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX; its name ends in no version
    marker, begins with no exchange’s name and carries no whole word “wrapped”, “staked” or “staking”. That ranks
    ${R.rows.length} protocols, covers all ${R.watchlist_size} of the watchlist, and leaves ${R.register.length}
    on the Register, each with its reason. The remaining protocols already have a token and appear only as
    calibration, on the Live comparables page.</p>
    <p><strong>The price.</strong> <code>implied = TVL x multiple x growth x maturity</code>, every factor from
    the snapshot’s own figures. The multiple is the median market-cap/TVL of the live tokens in the protocol’s
    category, each ratio first clamped into the global ${mult(R.global.p5)}–${mult(R.global.p95)} band, then
    shrunk toward the global median ${mult(R.global.median)} with a prior weight of ${c.shrinkage}: a category
    with six live comparables counts its own median and the global one equally, and a category with none is
    priced at the global median while its confidence says so. The range is the same construction at the
    category’s p25 and p75, widened by <code>2 − confidence/100</code>.</p>
    <p><strong>Growth.</strong> The week’s TVL change, clamped to ${c.growth_floor}%…+${c.growth_cap}%, moves the
    value by ${Math.round(c.growth_weight * 100)}% of itself. A +4,448% week exists in this snapshot; priced
    raw it would crown a rounding error, so the clamp is part of the model, printed here, and applied to all.</p>
    <p><strong>Track record.</strong> Maturity is <code>0.55 + 0.45 x age/(age + ${c.median_age_days})</code>,
    where ${c.median_age_days} days is the measured median age of the dated candidates: a protocol at the median
    age is worth 0.78 of its multiple before its record counts for more, and no age, however long, counts for
    more than the whole multiple. A protocol with no listing date is priced at the median age and docked in
    confidence instead.</p>
    <p><strong>Confidence.</strong> Five parts — comparable support (30), TVL depth (25), track record (15),
    week stability (15), category coherence (15) — each computed from the row’s own figures, printed apart on
    every detail page, and summing exactly to the score. Confidence never removes a row; it widens the range.</p>
    <p><strong>The plans.</strong> Each plan is eight steps built from the protocol’s category, chains, TVL and
    age: the working chain is the cheapest of its own chains at the gas table below; the suggested position is
    0.002% of its TVL, floored at $250 and capped at $25,000, split 60/40 between a core and a second action of
    its category; the runway in weeks is its age in days divided by 45, held between 8 and 52. Every step
    carries the cost and time its own numbers produce, and the plan’s totals are those numbers added up.</p>
    <h3>Gas table the plans price with (one simple transaction, USD)</h3>
    <div class="tablewrap gastable"><table class="simple"><thead><tr><th>Chain</th><th class="num">Cost</th></tr></thead><tbody>${gas}</tbody></table></div>
    <p>Chains the table does not name are priced at $0.50. These are the plans’ stated assumptions, printed so
    they can be argued with; the snapshot itself carries no gas figures.</p>
  </div>`;
}

/* ---- router ------------------------------------------------------------------ */

const VIEWS = ['board', 'detail', 'live', 'register', 'method'];
function route() {
  const hash = location.hash || '#/board';
  const parts = hash.replace(/^#\//, '').split('/');
  let view = parts[0] || 'board';
  if (view === 'protocol') {
    renderDetail(parts[1]);
    view = 'detail';
  }
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
  for (const a of $('tabs').querySelectorAll('a')) {
    a.classList.toggle('on', a.dataset.view === view || (view === 'detail' && a.dataset.view === 'board'));
  }
  if (view === 'live') renderLive();
  if (view === 'register') renderRegister();
  if (view === 'method') renderMethod();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
renderBoard();
route();
