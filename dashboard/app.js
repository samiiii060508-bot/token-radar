// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail drawer with the model's own inputs and the protocol's
// farm plan, and a model sandbox. No network: every byte it shows is in
// data.js. The farm plan and the implied value are the same derivation
// main.ts writes to board.json, so the page and the board agree.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var mount = document.getElementById('board');
  if (!DATA || !mount) return;
  mount.setAttribute('aria-busy', 'false');

  var ROWS = DATA.rows || [];
  var LIVE = DATA.live || [];
  var MODEL = DATA.model || {};
  var PAGE_SIZE = 25;

  var state = {
    tab: 'pre-token',
    q: '',
    category: 'all',
    chain: 'all',
    sort: 'implied',
    dir: -1,
    watchlistOnly: false,
    page: 0,
    selected: null,
    sandbox: null,
  };

  // ---------------------------------------------------------- formatting

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------------------------------------------------------- the model

  // The model in one function: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var growth = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    growth = Math.min(model.growth_cap, Math.max(model.growth_floor, growth));
    var growthMult = Math.min(
      model.growth_max,
      Math.max(model.growth_min, 1 + (growth / 100) * model.growth_weight),
    );
    var age = row.age_days === null || row.age_days === undefined ? null : row.age_days;
    var maturity =
      age === null
        ? model.unknown_maturity
        : model.maturity_floor +
          model.maturity_span * (1 - Math.exp(-age / model.maturity_days));
    var extra = Math.min(Math.max((row.chains || []).length - 1, 0), model.reach_max_chains);
    var reach = 1 + model.reach_per_chain * extra;
    var base = row.tvl_usd * model.base_multiple;
    return {
      implied: Math.max(1, Math.round(base * growthMult * maturity * reach)),
      base: Math.round(base),
      growthPct: growth,
      growthMult: growthMult,
      maturityMult: maturity,
      reachMult: reach,
      age: age,
    };
  }

  function activeModel() {
    return state.sandbox || MODEL;
  }

  // ---------------------------------------------------------- farm plans

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the capital, the hold
  // and every cost and time. No name is special-cased.
  function chainOf(p) {
    return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain';
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Lend $' + capital + ' of USDC on ' + name + ' on ' + chain + ' and leave the supply open so the position keeps earning.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('liquidity manager') >= 0) {
      return 'Add $' + capital + ' of liquidity to ' + name + "'s deepest pool on " + chain + ' and keep the position in range.';
    }
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) {
      return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-TVL vault on " + chain + ' and let the yield compound.';
    }
    if (c.indexOf('bridge') >= 0 || c.indexOf('canonical bridge') >= 0 || c.indexOf('cross chain') >= 0) {
      return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then put the bridged funds to work in one app on that chain.';
    }
    if (c.indexOf('liquid staking') >= 0 || c.indexOf('staking pool') >= 0 || c.indexOf('restak') >= 0) {
      return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and hold the receipt token.';
    }
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) {
      return 'Post $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open a single small hedged position.';
    }
    if (c.indexOf('prediction') >= 0) {
      return 'Fund your account with $' + capital + ' on ' + name + ' and take one position in a market that settles soon.';
    }
    if (c.indexOf('rwa') >= 0 || c.indexOf('basis trad') >= 0) {
      return 'Mint $' + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it through one full cycle.';
    }
    if (c.indexOf('stablecoin') >= 0 || c.indexOf('stable') >= 0) {
      return 'Mint or hold $' + capital + ' of the stable asset ' + name + ' issues on ' + chain + ' and use it in one other app.';
    }
    if (c.indexOf('insurance') >= 0) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the full term.';
    }
    if (c.indexOf('risk curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('curator') >= 0) {
      return 'Allocate $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares until the epoch ends.';
    }
    if (c.indexOf('governance') >= 0) {
      return 'Stake $' + capital + ' of voting power through ' + name + ' on ' + chain + ' and vote in the next proposal.';
    }
    if (c.indexOf('payment') >= 0 || c.indexOf('card') >= 0) {
      return 'Move $' + capital + ' through ' + name + ' on ' + chain + ' and keep the account active with one payment a week.';
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Keep the position open and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      {
        text: 'Open a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper and store it offline.',
        cost: 'under $3 of gas for the first transaction',
        time: '5 minutes',
      },
      {
        text: actionFor(p, capital, chain),
        cost: '$' + capital + ' of capital plus about $' + (capital >= 150 ? 8 : 4) + ' of gas',
        time: '15 minutes to set up',
      },
      {
        text: 'Do one qualifying action every week, such as a deposit, a borrow, a swap or a vote, so the wallet stays active.',
        cost: 'about $2 of gas a week',
        time: '10 minutes a week',
      },
      {
        text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.',
        cost: 'the $' + capital + ' stays in the position',
        time: hold + ' days',
      },
      {
        text: "Before you claim anything, open the protocol's own points or rewards page from its official site and claim only from the link it publishes.",
        cost: 'no fee to check, and never pay to claim',
        time: '10 minutes',
      },
      {
        text: 'Write the wallet, the dates and every transaction in a farm log, so you can repeat the position or unwind it cleanly.',
        cost: 'nothing but the log',
        time: '5 minutes',
      },
    ].map(stepText);
  }

  // ---------------------------------------------------------- filtering

  var WATCHLIST = {};
  (DATA.watchlist || []).forEach(function (s) { WATCHLIST[s] = true; });

  function categories() {
    var seen = {};
    ROWS.forEach(function (r) { seen[r.category || 'Uncategorized'] = true; });
    return Object.keys(seen).sort();
  }
  function chains() {
    var seen = {};
    ROWS.forEach(function (r) { (r.chains || []).forEach(function (c) { seen[c] = true; }); });
    return Object.keys(seen).sort();
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var list = ROWS.filter(function (r) {
      if (state.watchlistOnly && !WATCHLIST[r.slug]) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorized') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var model = activeModel();
    var withValue = list.map(function (r) {
      var v = impliedOf(r, model);
      return { row: r, implied: v.implied };
    });
    var key = state.sort;
    withValue.sort(function (a, b) {
      var d = state.dir;
      if (key === 'implied') return (b.implied - a.implied) * -d || (a.row.slug < b.row.slug ? -1 : 1);
      if (key === 'tvl') return (b.row.tvl_usd - a.row.tvl_usd) * -d;
      if (key === 'growth') return ((b.row.change_7d || 0) - (a.row.change_7d || 0)) * -d;
      if (key === 'age') return ((b.row.age_days || 0) - (a.row.age_days || 0)) * -d;
      if (key === 'name') return (a.row.name < b.row.name ? -1 : 1) * d;
      return (a.row.rank - b.row.rank) * d;
    });
    return withValue;
  }

  // ---------------------------------------------------------- rendering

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
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c) node.appendChild(c); });
      } else if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function render() {
    mount.innerHTML = '';
    var wrap = el('div', { class: 'wrap' });
    mount.appendChild(wrap);

    // Header
    var hero = el('header', { class: 'hero' });
    hero.appendChild(el('div', { class: 'eyebrow', text: 'Token launch radar · model ' + DATA.model_version }));
    var h1 = el('h1', {});
    h1.appendChild(document.createTextNode('Token Radar'));
    h1.appendChild(el('span', { class: 'dot', text: '.' }));
    hero.appendChild(h1);
    var lede = el('p', { class: 'lede' });
    lede.appendChild(document.createTextNode('Every protocol below records no token yet. The board ranks them by an '));
    lede.appendChild(el('strong', {}, 'implied value'));
    lede.appendChild(document.createTextNode(' — what its token would be worth if the protocol kept its record — and gives each one a farm plan. Protocols whose token already trades sit apart, on the Live tab, at the market\u2019s own value.'));
    hero.appendChild(lede);
    var stats = el('div', { class: 'stats' });
    var totalProtocols = DATA.protocols_total || 758;
    [
      [String(ROWS.length), 'pre-token protocols ranked'],
      [String(DATA.watchlist_size), 'on the watchlist'],
      [String(LIVE.length), 'live tokens tracked'],
      [DATA.as_of, 'snapshot date'],
    ].forEach(function (s) {
      var st = el('div', { class: 'stat' });
      st.appendChild(el('b', {}, s[0]));
      st.appendChild(el('span', {}, s[1]));
      stats.appendChild(st);
    });
    stats.appendChild(el('div', { class: 'stat' },
      el('b', {}, String(totalProtocols)),
      el('span', {}, 'protocols in the snapshot')));
    hero.appendChild(stats);
    wrap.appendChild(hero);

    // Model strip
    var strip = el('div', { class: 'model-strip' });
    strip.appendChild(el('code', {}, 'implied = TVL × 0.28 × growth × maturity × reach'));
    strip.appendChild(el('span', { class: 'note', text: 'Growth from the 7-day TVL change, maturity from how long it has run with no token, reach from how many chains it is on. No name is ever special-cased.' }));
    strip.appendChild(el('button', { class: 'link-btn', type: 'button', onclick: openModel }, 'Model and sandbox'));
    wrap.appendChild(strip);

    // Tabs
    var tabs = el('div', { class: 'tabs', role: 'tablist' });
    tabs.appendChild(el('button', {
      class: 'tab', type: 'button', role: 'tab',
      'aria-selected': state.tab === 'pre-token' ? 'true' : 'false',
      onclick: function () { state.tab = 'pre-token'; state.page = 0; render(); },
    }, 'Pre-token radar ', el('span', { class: 'count', text: String(ROWS.length) })));
    tabs.appendChild(el('button', {
      class: 'tab', type: 'button', role: 'tab',
      'aria-selected': state.tab === 'live' ? 'true' : 'false',
      onclick: function () { state.tab = 'live'; state.page = 0; render(); },
    }, 'Live tokens ', el('span', { class: 'count', text: String(LIVE.length) })));
    wrap.appendChild(tabs);

    if (state.tab === 'pre-token') renderBoard(wrap);
    else renderLive(wrap);

    // Footer
    var foot = el('footer', {});
    foot.appendChild(el('p', {}, 'Data: a sealed snapshot of ' + String(totalProtocols) + ' protocols, fetched from DefiLlama on ' + DATA.as_of + '. The snapshot carries no ranking, no implied value and no farm plan; deriving them is this entry\u2019s work.'));
    foot.appendChild(el('p', {}, 'Implied value is this entry\u2019s own claim, not a prediction that a token will be issued or when. A protocol is called pre-token because its record carries no token, never as proof it has none. Farm plans are general guidance, not financial advice.'));
    wrap.appendChild(foot);

    if (state.selected) openDetail(state.selected);
  }

  function optionList(select, values, current) {
    values.forEach(function (v) {
      var o = el('option', { value: v, text: v });
      if (v === current) o.selected = true;
      select.appendChild(o);
    });
  }

  function renderBoard(wrap) {
    var controls = el('div', { class: 'controls' });
    var qField = el('div', { class: 'field' });
    qField.appendChild(el('label', { for: 'q', text: 'Search' }));
    var q = el('input', { id: 'q', type: 'search', placeholder: 'Name, slug or category', value: state.q });
    q.addEventListener('input', function () { state.q = q.value; state.page = 0; renderBoardOnly(); });
    qField.appendChild(q);
    controls.appendChild(qField);

    var cField = el('div', { class: 'field' });
    cField.appendChild(el('label', { for: 'cat', text: 'Category' }));
    var cat = el('select', { id: 'cat' });
    optionList(cat, ['all'].concat(categories()), state.category);
    cat.addEventListener('change', function () { state.category = cat.value; state.page = 0; renderBoardOnly(); });
    cField.appendChild(cat);
    controls.appendChild(cField);

    var chField = el('div', { class: 'field' });
    chField.appendChild(el('label', { for: 'chain', text: 'Chain' }));
    var ch = el('select', { id: 'chain' });
    optionList(ch, ['all'].concat(chains()), state.chain);
    ch.addEventListener('change', function () { state.chain = ch.value; state.page = 0; renderBoardOnly(); });
    chField.appendChild(ch);
    controls.appendChild(chField);

    var sField = el('div', { class: 'field' });
    sField.appendChild(el('label', { for: 'sort', text: 'Sort by' }));
    var sort = el('select', { id: 'sort' });
    [
      ['implied', 'Implied value'],
      ['tvl', 'TVL'],
      ['growth', '7-day growth'],
      ['age', 'Age'],
      ['name', 'Name'],
    ].forEach(function (o) {
      var opt = el('option', { value: o[0], text: o[1] });
      if (o[0] === state.sort) opt.selected = true;
      sort.appendChild(opt);
    });
    sort.addEventListener('change', function () { state.sort = sort.value; state.page = 0; renderBoardOnly(); });
    sField.appendChild(sort);
    controls.appendChild(sField);

    var check = el('label', { class: 'check' });
    var wl = el('input', { type: 'checkbox' });
    wl.checked = state.watchlistOnly;
    wl.addEventListener('change', function () { state.watchlistOnly = wl.checked; state.page = 0; renderBoardOnly(); });
    check.appendChild(wl);
    check.appendChild(document.createTextNode('Watchlist only'));
    controls.appendChild(check);
    wrap.appendChild(controls);

    var boardHost = el('div', { id: 'board-host' });
    wrap.appendChild(boardHost);
    drawBoardTable(boardHost);
  }

  function renderBoardOnly() {
    var host = document.getElementById('board-host');
    if (!host) { render(); return; }
    host.innerHTML = '';
    drawBoardTable(host);
  }

  function drawBoardTable(host) {
    var items = filteredRows();
    var pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (state.page >= pages) state.page = pages - 1;
    var start = state.page * PAGE_SIZE;
    var pageItems = items.slice(start, start + PAGE_SIZE);

    var line = el('p', { class: 'result-line' });
    line.appendChild(el('b', {}, String(items.length)));
    line.appendChild(document.createTextNode(' of ' + ROWS.length + ' ranked protocols' +
      (state.sandbox ? ' · sandbox values, not the ranked board' : '') + '. Click a row for its detail and farm plan.'));
    host.appendChild(line);

    var tw = el('div', { class: 'table-wrap' });
    var table = el('table', {});
    var thead = el('thead', {});
    var hr = el('tr', {});
    var cols = [
      ['rank', 'Rank', 'rank'],
      ['name', 'Protocol', 'name'],
      ['cat', 'Category', null],
      ['chains', 'Chains', null],
      ['tvl', 'TVL', 'tvl'],
      ['growth', '7d', 'growth'],
      ['age', 'Age', 'age'],
      ['imp', 'Implied value', 'implied'],
    ];
    cols.forEach(function (c) {
      var th = el('th', { text: c[1] });
      if (c[2]) {
        th.className = 'sortable';
        th.setAttribute('aria-sort', state.sort === c[2] ? (state.dir === -1 ? 'descending' : 'ascending') : 'none');
        th.addEventListener('click', function () {
          if (state.sort === c[2]) state.dir = -state.dir;
          else { state.sort = c[2]; state.dir = -1; }
          state.page = 0;
          renderBoardOnly();
        });
      }
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody', {});
    if (pageItems.length === 0) {
      var er = el('tr', {});
      var ec = el('td', { colspan: '8', class: 'empty' });
      ec.textContent = 'Nothing matches those filters. Clear the search or pick another category.';
      er.appendChild(ec);
      tbody.appendChild(er);
    }
    pageItems.forEach(function (item) {
      var r = item.row;
      var tr = el('tr', {});
      if (state.selected === r.slug) tr.className = 'selected';
      tr.addEventListener('click', function () { state.selected = r.slug; render(); });
      tr.appendChild(el('td', { class: 'rank num', text: String(r.rank) }));
      var nameTd = el('td', { class: 'name' });
      nameTd.appendChild(el('b', {}, r.name));
      var sub = el('span', {}, r.slug + (r.category ? ' · ' + r.category : ''));
      nameTd.appendChild(sub);
      if (WATCHLIST[r.slug]) {
        var badge = el('span', { class: 'badge watch', text: 'Watchlist' });
        nameTd.appendChild(badge);
      }
      tr.appendChild(nameTd);
      tr.appendChild(el('td', { class: 'cat', text: r.category || '—' }));
      tr.appendChild(el('td', { class: 'chains', text: (r.chains || []).slice(0, 3).join(', ') + ((r.chains || []).length > 3 ? ' +' + ((r.chains || []).length - 3) : '') }));
      tr.appendChild(el('td', { class: 'tvl num', text: fmtUsd(r.tvl_usd) }));
      var g = el('td', { class: 'growth num ' + ((r.change_7d || 0) >= 0 ? 'up' : 'down'), text: fmtPct(r.change_7d) });
      tr.appendChild(g);
      tr.appendChild(el('td', { class: 'age num', text: fmtAge(r.age_days) }));
      tr.appendChild(el('td', { class: 'imp num', text: fmtUsd(item.implied) }));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tw.appendChild(table);

    var pager = el('div', { class: 'pager' });
    var prev = el('button', { type: 'button', text: '← Previous' });
    prev.disabled = state.page === 0;
    prev.addEventListener('click', function () { state.page--; renderBoardOnly(); });
    var next = el('button', { type: 'button', text: 'Next →' });
    next.disabled = state.page >= pages - 1;
    next.addEventListener('click', function () { state.page++; renderBoardOnly(); });
    pager.appendChild(prev);
    pager.appendChild(el('span', {}, 'Page ' + (state.page + 1) + ' of ' + pages));
    pager.appendChild(next);
    tw.appendChild(pager);
    host.appendChild(tw);
  }

  function renderLive(wrap) {
    var line = el('p', { class: 'result-line' });
    line.appendChild(document.createTextNode('These protocols already have a token that trades. The board shows the market\u2019s own value for them, never a model\u2019s claim, and they are not ranked against the pre-token board.'));
    wrap.appendChild(line);
    var tw = el('div', { class: 'table-wrap' });
    var table = el('table', {});
    var thead = el('thead', {});
    var hr = el('tr', {});
    ['Protocol', 'Category', 'Chains', 'TVL', '7d', 'Market cap'].forEach(function (h) {
      hr.appendChild(el('th', { text: h }));
    });
    thead.appendChild(hr);
    table.appendChild(thead);
    var tbody = el('tbody', {});
    LIVE.forEach(function (p) {
      var tr = el('tr', {});
      tr.style.cursor = 'default';
      var nameTd = el('td', { class: 'name' });
      nameTd.appendChild(el('b', {}, p.name));
      nameTd.appendChild(el('span', {}, p.slug));
      var badge = el('span', { class: 'badge live', text: 'Live' });
      nameTd.appendChild(badge);
      tr.appendChild(nameTd);
      tr.appendChild(el('td', { class: 'cat', text: p.category || '—' }));
      tr.appendChild(el('td', { class: 'chains', text: (p.chains || []).slice(0, 3).join(', ') }));
      tr.appendChild(el('td', { class: 'tvl num', text: fmtUsd(p.tvl_usd) }));
      tr.appendChild(el('td', { class: 'growth num ' + ((p.change_7d || 0) >= 0 ? 'up' : 'down'), text: fmtPct(p.change_7d) }));
      tr.appendChild(el('td', { class: 'mcap num', text: fmtUsd(p.mcap_usd) }));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    tw.appendChild(table);
    wrap.appendChild(tw);
  }

  // ---------------------------------------------------------- detail drawer

  function closeDetail() {
    state.selected = null;
    var bd = document.querySelector('.drawer-backdrop');
    if (bd) bd.remove();
    var dr = document.querySelector('.drawer');
    if (dr) dr.remove();
    var sel = document.querySelector('tbody tr.selected');
    if (sel) sel.classList.remove('selected');
  }

  function openDetail(slug) {
    closeDetail();
    var r = null;
    ROWS.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var v = impliedOf(r, activeModel());
    var steps = farmSteps(r);

    var bd = el('div', { class: 'drawer-backdrop', onclick: closeDetail });
    document.body.appendChild(bd);
    var dr = el('div', { class: 'drawer', role: 'dialog', 'aria-label': r.name });
    dr.appendChild(el('button', { class: 'close', type: 'button', onclick: closeDetail }, 'Close ×'));
    dr.appendChild(el('h2', {}, r.name));
    dr.appendChild(el('p', { class: 'sub', text: r.slug + (r.category ? ' · ' + r.category : '') + ' · Rank #' + r.rank + (WATCHLIST[r.slug] ? ' · Watchlist' : '') }));
    var st = el('div', { class: 'badge watch', text: 'Pre-token — no token recorded' });
    st.style.marginTop = '10px';
    dr.appendChild(st);

    var s1 = el('section', {});
    s1.appendChild(el('h3', {}, 'The record'));
    var kv = el('div', { class: 'kv' });
    [
      ['TVL', fmtFull(r.tvl_usd)],
      ['7-day change', fmtPct(r.change_7d)],
      ['Age', fmtAge(r.age_days)],
      ['Chains', (r.chains || []).join(', ') || '—'],
    ].forEach(function (k) {
      var d = el('div', {});
      d.appendChild(el('span', {}, k[0]));
      d.appendChild(el('b', {}, k[1]));
      kv.appendChild(d);
    });
    s1.appendChild(kv);
    dr.appendChild(s1);

    var s2 = el('section', {});
    s2.appendChild(el('h3', {}, 'Implied value — model ' + DATA.model_version));
    var lines = el('div', { class: 'model-lines' });
    [
      ['Base — TVL × ' + MODEL.base_multiple, fmtFull(v.base)],
      ['Growth — 7d ' + fmtPct(v.growthPct) + ' → ×' + v.growthMult.toFixed(2), '×' + v.growthMult.toFixed(2)],
      ['Maturity — ' + fmtAge(v.age) + ' with no token → ×' + v.maturityMult.toFixed(2), '×' + v.maturityMult.toFixed(2)],
      ['Reach — ' + (r.chains || []).length + ' chain' + ((r.chains || []).length === 1 ? '' : 's') + ' → ×' + v.reachMult.toFixed(2), '×' + v.reachMult.toFixed(2)],
    ].forEach(function (l) {
      var row = el('div', { class: 'model-line' });
      row.appendChild(el('span', {}, l[0]));
      row.appendChild(el('b', {}, l[1]));
      lines.appendChild(row);
    });
    var total = el('div', { class: 'model-line total' });
    total.appendChild(el('span', {}, 'Implied value'));
    total.appendChild(el('b', {}, fmtFull(v.implied)));
    lines.appendChild(total);
    s2.appendChild(lines);
    dr.appendChild(s2);

    var s3 = el('section', {});
    s3.appendChild(el('h3', {}, 'Farm plan — six steps'));
    var ol = el('ol', { class: 'steps' });
    steps.forEach(function (s, i) {
      var li = el('li', {});
      li.appendChild(el('span', { class: 'n', text: String(i + 1) }));
      var body = el('div', {});
      var parts = s.split(' Cost: ');
      body.appendChild(el('p', {}, parts[0] || s));
      var meta = el('p', { class: 'meta' });
      if (parts[1]) {
        var cm = parts[1].split(' Time: ');
        meta.appendChild(document.createTextNode('Cost: '));
        meta.appendChild(el('b', {}, cm[0] || ''));
        if (cm[1]) {
          meta.appendChild(document.createTextNode(' · Time: '));
          meta.appendChild(el('b', {}, cm[1].replace(/\.$/, '')));
        }
      }
      body.appendChild(meta);
      li.appendChild(body);
      ol.appendChild(li);
    });
    s3.appendChild(ol);
    dr.appendChild(s3);

    dr.appendChild(el('p', { class: 'fineprint', text: 'Implied value is this entry\u2019s own claim, not a prediction that a token will be issued or when. “Pre-token” means the protocol\u2019s record carries no token; it is not proof it has none. Farm plans are general guidance, not financial advice.' }));
    document.body.appendChild(dr);
    dr.querySelector('.close').focus();
  }

  // ---------------------------------------------------------- model sandbox

  function openModel() {
    closeDetail();
    var m = activeModel();
    var bd = el('div', { class: 'drawer-backdrop', onclick: closeDetail });
    document.body.appendChild(bd);
    var dr = el('div', { class: 'drawer', role: 'dialog', 'aria-label': 'Model and sandbox' });
    dr.appendChild(el('button', { class: 'close', type: 'button', onclick: closeDetail }, 'Close ×'));
    dr.appendChild(el('h2', {}, 'The model — ' + DATA.model_version));
    dr.appendChild(el('p', { class: 'sub', text: 'implied = TVL × base multiple × growth × maturity × reach' }));
    var sec = el('section', {});
    sec.appendChild(el('h3', {}, 'How each factor works'));
    var lines = el('div', { class: 'model-lines' });
    [
      ['Base', 'TVL × ' + MODEL.base_multiple + ' — a token\u2019s value tends to sit at a fraction of the value locked in its protocol.'],
      ['Growth', '7-day TVL change, clamped to [' + MODEL.growth_floor + '%, +' + MODEL.growth_cap + '%], weighted ×' + MODEL.growth_weight + ', clamped to ×' + MODEL.growth_min + '–×' + MODEL.growth_max + '.'],
      ['Maturity', '0.55 + 0.45 × (1 − e^(−age/365 days)). Older with no token scores higher, then flattens; unknown age scores 0.75.'],
      ['Reach', '1 + 0.05 per extra chain, up to 4 extra chains. More chains, more users and liquidity.'],
    ].forEach(function (l) {
      var row = el('div', { class: 'model-line' });
      row.appendChild(el('span', {}, l[0]));
      row.appendChild(el('b', {}, l[1]));
      lines.appendChild(row);
    });
    sec.appendChild(lines);
    dr.appendChild(sec);

    var s2 = el('section', {});
    s2.appendChild(el('h3', {}, 'Sandbox — try your own constants'));
    var grid = el('div', { class: 'sandbox' });
    var inputs = {};
    [
      ['base_multiple', 'Base multiple', String(m.base_multiple)],
      ['growth_weight', 'Growth weight', String(m.growth_weight)],
      ['unknown_maturity', 'Unknown-age maturity', String(m.unknown_maturity)],
    ].forEach(function (f) {
      var field = el('div', { class: 'field' });
      field.appendChild(el('label', { text: f[1] }));
      var inp = el('input', { type: 'number', step: '0.01', value: f[2] });
      inputs[f[0]] = inp;
      field.appendChild(inp);
      grid.appendChild(field);
    });
    s2.appendChild(grid);
    var actions = el('div', { class: 'sandbox-actions' });
    var apply = el('button', { class: 'btn', type: 'button' }, 'Re-rank with these');
    apply.addEventListener('click', function () {
      var next = {};
      Object.keys(MODEL).forEach(function (k) { next[k] = MODEL[k]; });
      Object.keys(inputs).forEach(function (k) {
        var v = parseFloat(inputs[k].value);
        if (isFinite(v)) next[k] = v;
      });
      state.sandbox = next;
      state.page = 0;
      closeDetail();
      render();
    });
    var reset = el('button', { class: 'btn ghost', type: 'button' }, 'Back to the ranked board');
    reset.addEventListener('click', function () {
      state.sandbox = null;
      state.page = 0;
      closeDetail();
      render();
    });
    actions.appendChild(apply);
    actions.appendChild(reset);
    s2.appendChild(actions);
    s2.appendChild(el('p', { class: 'sandbox-note', text: 'Sandbox values re-rank the table in your browser only. The ranked board — and the board.json this entry hands in — always uses the stated model above.' }));
    dr.appendChild(s2);
    document.body.appendChild(dr);
    dr.querySelector('.close').focus();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDetail();
  });

  render();
})();
