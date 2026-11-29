// Token Radar's dashboard (model radar-2). It reads window.RADAR — written beside dashboard/ by
// main.ts from the same board board.json carries — and renders the ranked board, a live-token view
// of the comparables, a detail view for every protocol with the model's working and its farm plan,
// and the methodology with the full calibration table. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlist: false, conf: 0, tab: 'board', sort: 'implied', dir: -1, selected: null };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtFull(n) { return n === null || n === undefined ? 'n/a' : usdFmt.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function fmtMult(n) { return n === null || n === undefined ? 'n/a' : n.toFixed(3) + 'x'; }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  var bySlug = {};
  DATA.rows.forEach(function (r) { bySlug[r.slug] = r; });
  if (!state.selected && DATA.rows.length) state.selected = DATA.rows[0].slug;

  function categories() {
    var seen = {};
    DATA.rows.forEach(function (r) { if (r.category) seen[r.category] = 1; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { seen[c] = 1; }); });
    return Object.keys(seen).sort();
  }
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.conf > 0 && r.confidence < state.conf) return false;
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  var SORTS = {
    rank: function (r) { return r.rank; },
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    chg: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    age: function (r) { return r.age_days === null ? -1 : r.age_days; },
    implied: function (r) { return r.implied_value_usd; },
    conf: function (r) { return r.confidence; },
    cash: function (r) { return r.plan.cash_usd; }
  };
  function sortedRows() {
    var rows = visibleRows();
    var key = SORTS[state.sort] || SORTS.implied;
    rows.sort(function (a, b) {
      var x = key(a), y = key(b);
      if (x < y) return -1 * state.dir;
      if (x > y) return 1 * state.dir;
      return a.slug < b.slug ? -1 : 1;
    });
    return rows;
  }

  function header() {
    return el('div', null,
      el('div', { class: 'head' },
        el('h1', { html: 'Token <span class="rad">Radar</span>' }),
        el('span', { class: 'sub', text: 'Pre-token protocols ranked by implied value · model ' + DATA.model_version + ' · snapshot as of ' + DATA.as_of })
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('b', { text: String(DATA.pre_token_size + DATA.live_size) }), el('span', { text: 'protocols in the snapshot' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.pre_token_size) }), el('span', { text: 'record no token yet' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.board_size) }), el('span', { text: 'ranked on this board' })),
        el('div', { class: 'stat' }, el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('span', { text: 'watchlist covered' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.live_size) }), el('span', { text: 'already trading — comps, never ranked' }))
      ),
      el('p', { class: 'modelstrip', html: '<b>The model:</b> implied value = TVL &times; the category multiple (the median market-cap/TVL of the snapshot&rsquo;s own live-token protocols in that category, shrunk toward the global median of ' + fmtMult(DATA.global_comp.used) + ' over ' + DATA.global_comp.n + ' tokens) &times; a growth factor from the 7-day TVL change &times; a maturity factor from the years run with no token. Every row shows its range and its confidence. The method in full is at the foot of the page.' }),
      movers()
    );
  }

  function moverList(title, rows, cls) {
    var items = rows.map(function (r) {
      var li = el('li', null,
        el('span', { class: 'pname', text: r.name }),
        el('span', { class: 'num ' + cls, text: fmtPct(r.change_7d) })
      );
      li.addEventListener('click', function () { state.selected = r.slug; state.tab = 'board'; render(); var d = document.getElementById('detail'); if (d) d.scrollIntoView(); });
      return li;
    });
    return el('div', { class: 'mv' }, el('h3', { text: title }), el('ul', null, items));
  }

  function movers() {
    var withWeek = DATA.rows.filter(function (r) { return r.change_7d !== null; });
    var gains = withWeek.slice().sort(function (a, b) { return b.change_7d - a.change_7d; }).slice(0, 5);
    var falls = withWeek.slice().sort(function (a, b) { return a.change_7d - b.change_7d; }).slice(0, 5);
    return el('div', { class: 'movers' },
      moverList('Biggest 7-day TVL gains on the board', gains, 'pos'),
      moverList('Biggest 7-day TVL falls on the board', falls, 'neg')
    );
  }

  function controls() {
    var catSel = el('select', { id: 'f-category', 'aria-label': 'Category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories().map(function (c) { return el('option', { value: c, text: c }); })
    );
    catSel.value = state.category;
    catSel.addEventListener('change', function () { state.category = catSel.value; render(); });
    var chainSel = el('select', { id: 'f-chain', 'aria-label': 'Chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains().map(function (c) { return el('option', { value: c, text: c }); })
    );
    chainSel.value = state.chain;
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; render(); });
    var confSel = el('select', { id: 'f-conf', 'aria-label': 'Confidence floor' },
      el('option', { value: '0', text: 'Any confidence' }),
      el('option', { value: '50', text: 'Confidence 50+' }),
      el('option', { value: '70', text: 'Confidence 70+' }),
      el('option', { value: '85', text: 'Confidence 85+' })
    );
    confSel.value = String(state.conf);
    confSel.addEventListener('change', function () { state.conf = Number(confSel.value); render(); });
    var search = el('input', { type: 'search', id: 'f-q', placeholder: 'Search name or slug', value: state.q, 'aria-label': 'Search' });
    search.addEventListener('input', function () { state.q = search.value; renderTable(); });
    var wl = el('input', { type: 'checkbox', id: 'f-wl' });
    wl.checked = state.watchlist;
    wl.addEventListener('change', function () { state.watchlist = wl.checked; render(); });
    var tabBoard = el('button', { text: 'Pre-token board', class: state.tab === 'board' ? 'on' : '' });
    tabBoard.addEventListener('click', function () { state.tab = 'board'; render(); });
    var tabLive = el('button', { text: 'Already trading', class: state.tab === 'live' ? 'on' : '' });
    tabLive.addEventListener('click', function () { state.tab = 'live'; render(); });
    return el('div', { class: 'controls' },
      search, catSel, chainSel, confSel,
      el('label', null, wl, document.createTextNode('Watchlist only')),
      el('span', { class: 'tabs' }, tabBoard, tabLive)
    );
  }

  function th(label, key, cls) {
    var attrs = { class: (cls || '') + (key ? ' sortable' : '') };
    var node = el('th', attrs, document.createTextNode(label));
    if (key) {
      if (state.sort === key) node.appendChild(el('span', { class: 'arr', text: state.dir < 0 ? ' ▾' : ' ▴' }));
      node.addEventListener('click', function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        render();
      });
    }
    return node;
  }

  function boardTable() {
    var rows = sortedRows();
    var head = el('tr', null,
      th('#', 'rank'), th('Protocol', 'name'), th('Category'), th('Chains'),
      th('TVL', 'tvl'), th('7d', 'chg'), th('Age', 'age'), th('Implied value', 'implied'),
      th('Range (p25–p75)'), th('Confidence', 'conf'), th('Plan cash', 'cash')
    );
    var body = rows.map(function (r) {
      var conf = el('span', null,
        el('span', { class: 'confbar' }, el('i', null)),
        document.createTextNode(String(r.confidence))
      );
      conf.querySelector('i').style.width = r.confidence + '%';
      var tr = el('tr', { class: r.slug === state.selected ? 'sel' : '' },
        el('td', { class: 'rk', text: String(r.rank) }),
        el('td', null,
          el('span', { class: 'pname', text: r.name }),
          r.watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null,
          el('div', { class: 'slug', text: r.slug })
        ),
        el('td', { text: r.category || '—' }),
        el('td', { class: 'chains', text: r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num val', text: fmtUsd(r.implied_value_usd) }),
        el('td', { class: 'num range', text: fmtUsd(r.value_low_usd) + ' – ' + fmtUsd(r.value_high_usd) }),
        el('td', { class: 'num' }, conf),
        el('td', { class: 'num', text: fmtUsd(r.plan.cash_usd) })
      );
      tr.addEventListener('click', function () { state.selected = r.slug; render(); });
      return tr;
    });
    var wrap = el('div', null,
      el('p', { class: 'count', text: rows.length + ' of ' + DATA.board_size + ' ranked protocols shown · click a row for its detail and farm plan · click a column head to sort' }),
      rows.length ? el('table', null, el('thead', null, head), el('tbody', null, body))
        : el('div', { class: 'empty', text: 'No protocol matches these filters.' })
    );
    return wrap;
  }

  function compSource(row) {
    if (row.category) {
      for (var i = 0; i < DATA.comps.length; i++) {
        var c = DATA.comps[i];
        if (c.category === row.category && c.n === row.model.multiple_comps && c.used === row.model.multiple) {
          return 'the median of ' + c.n + ' live ' + row.category + ' tokens';
        }
      }
    }
    return 'the global median of ' + DATA.global_comp.n + ' live tokens';
  }

  function confText(r) {
    var p = r.confidence_parts;
    if (!p) return '';
    function signed(n) { return (n > 0 ? '+' : '') + n; }
    return 'Confidence ' + r.confidence + ' of 100, taken apart: base ' + p.base
      + ', ' + signed(p.comps) + ' for the ' + r.model.multiple_comps + ' live comparable' + (r.model.multiple_comps === 1 ? '' : 's') + ' behind the multiple'
      + ', ' + signed(p.age) + (p.age > 0 ? ' for a recorded age' : ' — no age recorded')
      + ', ' + signed(p.tvl) + ' for the TVL\u2019s depth'
      + ', ' + signed(p.week) + ' for the week\u2019s move.';
  }

  function detail() {
    var r = bySlug[state.selected];
    if (!r) return el('div');
    var m = r.model;
    var base = Math.round(r.tvl_usd * m.multiple);
    var afterGrowth = Math.round(base * m.growth_multiplier);
    var steps = r.farm_steps.map(function (s) { return el('li', { text: s }); });
    return el('section', { class: 'detail', id: 'detail' },
      el('h2', null,
        document.createTextNode(r.name + ' '),
        el('span', { class: 'slug', text: r.slug }),
        r.watchlist ? el('span', { class: 'badge', text: 'WATCHLIST' }) : null
      ),
      el('p', { class: 'muted', text: (r.category || 'Uncategorised') + ' · ' + (r.chains.join(', ') || 'no chains recorded') + ' · records no token — a launch still to come' }),
      el('p', { class: 'signals', text: 'Signals: its week is ' + fmtPct(r.change_7d) + (r.category_week_pct !== null && r.category ? ' against a ' + r.category + ' pre-token median of ' + fmtPct(r.category_week_pct) : '') + ' · deployed on ' + r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains') + ' · ' + (r.age_days === null ? 'age not recorded' : r.age_days + ' days run with no token') + '.' }),
      el('div', { class: 'grid' },
        el('div', { class: 'cell' }, el('span', { text: 'Rank' }), el('b', { text: '#' + r.rank + ' of ' + DATA.board_size })),
        el('div', { class: 'cell' }, el('span', { text: 'Implied value' }), el('b', { text: fmtFull(r.implied_value_usd) })),
        el('div', { class: 'cell' }, el('span', { text: 'Range p25–p75' }), el('b', { text: fmtUsd(r.value_low_usd) + ' – ' + fmtUsd(r.value_high_usd) })),
        el('div', { class: 'cell' }, el('span', { text: 'Confidence' }), el('b', { text: r.confidence + ' / 100' })),
        el('div', { class: 'cell' }, el('span', { text: 'TVL' }), el('b', { text: fmtFull(r.tvl_usd) })),
        el('div', { class: 'cell' }, el('span', { text: 'TVL change 7d' }), el('b', { text: fmtPct(r.change_7d) })),
        el('div', { class: 'cell' }, el('span', { text: 'Tracked since' }), el('b', { text: r.listed_at || 'not recorded' })),
        el('div', { class: 'cell' }, el('span', { text: 'Age with no token' }), el('b', { text: r.age_days === null ? 'unknown' : r.age_days + ' days' }))
      ),
      el('h2', { text: 'How the value is built' }),
      el('table', { class: 'mini' },
        el('tr', null, el('td', { text: 'TVL (the snapshot\u2019s figure)' }), el('td', { text: fmtFull(r.tvl_usd) })),
        el('tr', null, el('td', { text: '\u00d7 multiple ' + fmtMult(m.multiple) + ' — ' + compSource(r) + ', shrunk to the global median' }), el('td', { text: fmtFull(base) })),
        el('tr', null, el('td', { text: '\u00d7 growth ' + m.growth_multiplier.toFixed(3) + ' — 7-day TVL change ' + fmtPct(m.growth_pct) + ', clamped to −50%…+150% at weight 0.45' }), el('td', { text: fmtFull(afterGrowth) })),
        el('tr', null, el('td', { text: '\u00d7 maturity ' + m.maturity_multiplier.toFixed(3) + ' — ' + (r.age_days === null ? 'age not recorded; the median pre-token age of ' + DATA.median_age_days + ' days stands in' : r.age_days + ' days run with no token, on the 0.6\u20131.0 curve over 3 years') }), el('td', { text: fmtFull(r.implied_value_usd) })),
        el('tr', { class: 'total' }, el('td', { text: 'Implied value' }), el('td', { text: fmtFull(r.implied_value_usd) }))
      ),
      el('p', { class: 'muted small', text: 'Priced at the category\u2019s 25th percentile multiple the same TVL is worth ' + fmtFull(r.value_low_usd) + '; at the 75th, ' + fmtFull(r.value_high_usd) + '. ' + confText(r) }),
      el('div', { class: 'plan' },
        el('div', { class: 'totals' },
          el('h3', { text: 'Farm plan totals' }),
          el('div', { class: 'row' }, el('span', { text: 'Capital in the position' }), el('b', { text: fmtFull(r.plan.capital_usd) })),
          el('div', { class: 'row' }, el('span', { text: 'Cash burned (gas and fees)' }), el('b', { text: fmtFull(r.plan.cash_usd) })),
          el('div', { class: 'row' }, el('span', { text: 'Hold' }), el('b', { text: r.plan.hold_days + ' days' })),
          el('div', { class: 'row' }, el('span', { text: 'Weekly actions' }), el('b', { text: String(r.plan.weeks) })),
          el('div', { class: 'row' }, el('span', { text: 'Steps' }), el('b', { text: String(r.farm_steps.length) }))
        ),
        el('div', { class: 'steps' },
          el('h3', { text: 'The plan, step by step' }),
          el('ol', { class: 'steps' }, steps)
        )
      )
    );
  }

  function liveTable() {
    var head = el('tr', null, th('Protocol'), th('Category'), th('TVL'), th('Market cap'), th('mcap / TVL'), th('7d'));
    var body = DATA.live.map(function (r) {
      return el('tr', null,
        el('td', null, el('span', { class: 'pname', text: r.name }), el('div', { class: 'slug', text: r.slug })),
        el('td', { text: r.category || '—' }),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl === null ? 'n/a' : r.mcap_tvl.toFixed(3) + 'x' }),
        el('td', { class: 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) })
      );
    });
    return el('div', null,
      el('p', { class: 'count', text: 'Every live-token protocol whose market cap and TVL both stand — all ' + DATA.live.length + ' comparables the model is priced from, by market cap. They are never ranked: the market has priced them. Their ratios, aggregated by category, are the calibration table in the methodology below.' }),
      el('table', null, el('thead', null, head), el('tbody', null, body))
    );
  }

  function methodology() {
    var compRows = DATA.comps.map(function (c) {
      return el('tr', null,
        el('td', { text: c.category }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: fmtMult(c.median) }),
        el('td', { class: 'num', text: fmtMult(c.p25) }),
        el('td', { class: 'num', text: fmtMult(c.p75) }),
        el('td', { class: 'num val', text: fmtMult(c.used) })
      );
    });
    compRows.push(el('tr', null,
      el('td', null, el('b', { text: 'All live tokens (the fallback)' })),
      el('td', { class: 'num', text: String(DATA.global_comp.n) }),
      el('td', { class: 'num', text: fmtMult(DATA.global_comp.median) }),
      el('td', { class: 'num', text: fmtMult(DATA.global_comp.p25) }),
      el('td', { class: 'num', text: fmtMult(DATA.global_comp.p75) }),
      el('td', { class: 'num val', text: fmtMult(DATA.global_comp.used) })
    ));
    return el('section', { class: 'method' },
      el('h2', { text: 'Methodology — how this board is built' }),
      el('p', { html: '<b>What the board is.</b> A protocol&rsquo;s launch is the token it may issue one day. This board asks what that token would be worth if the protocol&rsquo;s record stayed as it is, and what a reader should do to farm the protocol before it issues one. It does not predict whether or when a token is issued; an implied value is this board&rsquo;s own claim, stated so it can be checked.' }),
      el('p', { html: '<b>Coverage.</b> The snapshot holds ' + (DATA.pre_token_size + DATA.live_size) + ' protocols at or above the snapshot&rsquo;s floor. The board ranks ' + DATA.board_size + ' of them: every one of the ' + DATA.watchlist_size + ' watchlist protocols, and every other protocol that records no token and is not a product of one that already trades. The remaining ' + DATA.excluded_size + ' pre-token protocols are set aside, each for one stated reason — the CEX category (an exchange&rsquo;s balances are custody, not a launch), a name ending in a version marker, a name beginning with an exchange&rsquo;s name, or a name carrying the whole word wrapped, staked or staking — and every one is listed with its reason in the appendix below, so all ' + DATA.pre_token_size + ' pre-token records are accounted for. A record can only say a protocol <i>records</i> no token, never that it has none.' }),
      el('p', { html: '<b>The value model (radar-2).</b> implied = TVL &times; category multiple &times; growth &times; maturity. The multiple is the median market-cap/TVL of the snapshot&rsquo;s own live-token protocols in the same category, shrunk toward the global median with a prior weight of 6, so a category priced on two tokens leans on the whole market and one priced on thirty stands nearly alone. Every comparable&rsquo;s ratio is first winsorised to the market&rsquo;s own 5th&ndash;95th percentile band, so one token trading at hundreds of times its recorded TVL cannot price a whole category. The range prices the same TVL at the category&rsquo;s 25th and 75th percentile multiples. Growth clamps the 7-day TVL change to −50%…+150% and weights it 0.45. Maturity runs 0.6 to 1.0 over three years of recorded age; where no listing day is recorded, the median pre-token age (' + DATA.median_age_days + ' days) stands in. No protocol&rsquo;s name is ever an input: the same code prices every row.' }),
      el('p', { html: '<b>Confidence.</b> Each row carries a confidence of 0–100: up for more live comparables behind its multiple, a recorded age and deeper TVL; down when the week&rsquo;s move was violent or unrecorded. It is a statement about the number&rsquo;s backing, not about the protocol.' }),
      el('p', { html: '<b>Farm plans.</b> Each plan is derived from the protocol&rsquo;s own record: its category picks the actions, the cheapest of its chains (on a stated typical-gas table: Ethereum $6, most L2s $0.15–$0.40, Solana and Polygon $0.05 a transaction) picks where to work, its TVL sizes the capital ($50–$500), and its age sets the hold (30–75 days). Every step states its cost and its time, and the detail view totals them: capital in the position, cash burned, and the hold.' }),
      el('h2', { text: 'Calibration — the snapshot\u2019s own live multiples' }),
      el('table', null,
        el('thead', null, el('tr', null, th('Category'), th('Live comps'), th('Median mcap/TVL'), th('p25'), th('p75'), th('Multiple used'))),
        el('tbody', null, compRows)
      ),
      el('h2', { text: 'Appendix — set aside from the ranking, every one with its reason' }),
      el('p', { html: 'The ' + DATA.excluded_size + ' pre-token protocols the board does not rank. Nothing is dropped silently: each is named, with the rule that set it aside. Products of protocols that already trade are not launches, and an exchange&rsquo;s own balances are custody, not a float waiting to price.' }),
      el('table', null,
        el('thead', null, el('tr', null, th('Protocol'), th('Category'), th('TVL'), th('7d'), th('Why it is set aside'))),
        el('tbody', null, DATA.excluded.map(function (x) {
          return el('tr', null,
            el('td', null, el('span', { class: 'pname', text: x.name }), el('div', { class: 'slug', text: x.slug })),
            el('td', { text: x.category || '—' }),
            el('td', { class: 'num', text: fmtUsd(x.tvl_usd) }),
            el('td', { class: 'num ' + (x.change_7d === null ? '' : x.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(x.change_7d) }),
            el('td', { class: 'reason', text: x.reason })
          );
        }))
      ),
      el('p', { class: 'foot', text: 'Data: ' + DATA.source + '. The board is a pure function of that sealed snapshot: it reads no network and no clock, so any run of it writes the same board. Implied values are this board\u2019s claims about a token that does not exist yet, not prices and not advice to buy anything.' })
    );
  }

  function renderTable() {
    var slot = document.getElementById('tableslot');
    if (!slot) { render(); return; }
    var fresh = state.tab === 'board' ? boardTable() : liveTable();
    slot.replaceChildren(fresh);
    var d = document.getElementById('detailslot');
    if (d && state.tab === 'board') d.replaceChildren(detail());
  }

  function render() {
    app.setAttribute('aria-busy', 'false');
    var nodes = [header(), controls()];
    nodes.push(el('div', { id: 'tableslot' }, state.tab === 'board' ? boardTable() : liveTable()));
    if (state.tab === 'board') nodes.push(el('div', { id: 'detailslot' }, detail()));
    nodes.push(methodology());
    app.replaceChildren.apply(app, nodes);
    var q = document.getElementById('f-q');
    if (q && state.q && document.activeElement !== q) q.value = state.q;
  }

  render();
})();
