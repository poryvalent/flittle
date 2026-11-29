// Flittle Dashboard demo. Everything here is made-up example data, generated from a seeded random
// source so the page looks the same on every load. No network calls.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rand = rng(20261127);
// the example prices are stored as whole numbers; shown in US dollars
const USD = 1 / 20;
const money = (v) => '$' + (v * USD).toFixed(2);
const pct = (v) => (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(1) + '%';
const pad = (n) => String(n).padStart(2, '0');
const el = (tag, attrs = {}, html) => { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; };

/* a random walk with drift, for price histories */
function walk(n, start, vol, drift = 0, floor = 0) {
  const out = [start];
  for (let i = 1; i < n; i++) out.push(Math.max(floor, out[i - 1] * (1 + drift + (rand() - .5) * vol)));
  return out;
}
function steps(n, start, every, size) {   // shelf prices move in steps, not every day
  const out = [start];
  for (let i = 1; i < n; i++) { let v = out[i - 1]; if (rand() < 1 / every) v += (rand() < .55 ? -1 : 1) * size * (1 + Math.floor(rand() * 2)); out.push(v); }
  return out;
}

/* ---------- data ---------- */
const DAYS60 = Array.from({ length: 60 }, (_, i) => { const d = new Date(2026, 10, 27); d.setDate(d.getDate() - 59 + i); return d; });
const DAYS30 = DAYS60.slice(30);
const fmtDay = (d) => d.getDate() + ' ' + d.toLocaleString('en-US', { month: 'short' });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* rivals' average discount off list price: a base level, daily noise, and sale events */
function discounts(base, sales) {
  return DAYS60.map((_, i) => {
    let v = base + (rand() - .5) * 3;
    sales.forEach(([from, to, depth]) => { if (i >= from && i <= to) v += depth * (1 - Math.abs((i - (from + to) / 2) / ((to - from) / 2 + 1)) * .4); });
    return clamp(v, 0, 70);
  });
}
const discountSeries = {
  'Rival A': discounts(14, [[24, 31, 18], [55, 59, 14]]),
  'Rival B': discounts(19, [[25, 30, 16], [50, 59, 22]]),
  'Rival C': discounts(11, [[26, 29, 12], [57, 59, 20]]),
};

const serumSeries = {
  'You': steps(30, 599, 40, 20),
  'Rival A': steps(30, 549, 9, 25),
  'Rival B': steps(30, 529, 7, 20),
  'Rival C': steps(30, 629, 9, 25),
};
serumSeries['You'] = serumSeries['You'].map(() => 599);
for (let i = 16; i < 30; i++) serumSeries['Rival B'][i] = i < 24 ? 549 : 449;

const products = [
  ['Vitamin C serum', '30 ml', 599, [549, 449, 629]],
  ['Sunscreen SPF 50', '50 g', 449, [399, 429, 475]],
  ['Niacinamide serum', '30 ml', 549, [499, 529, 599]],
  ['Gel face wash', '100 ml', 299, [279, 315, 289]],
  ['Ceramide moisturiser', '50 g', 499, [525, 469, 549]],
  ['Lip balm SPF 30', '4.5 g', 199, [179, 210, 189]],
  ['Hair growth oil', '200 ml', 399, [449, 375, 420]],
];

/* stock: how many of the 3 delivery apps list each product as in stock, per city */
const cities = ['New York', 'Los Angeles', 'London', 'Toronto', 'Sydney'];
const stock = [
  ['Vitamin C serum', [3, 3, 3, 3, 2]],
  ['Sunscreen SPF 50', [3, 3, 1, 3, 3]],
  ['Niacinamide serum', [3, 2, 3, 3, 3]],
  ['Gel face wash', [3, 3, 3, 3, 3]],
  ['Ceramide moisturiser', [3, 3, 3, 3, 3]],
  ['Lip balm SPF 30', [3, 3, 3, 2, 3]],
  ['Hair growth oil', [3, 3, 3, 3, 3]],
];
const stockouts = stock.reduce((n, [, c]) => n + c.reduce((m, v) => m + (3 - v), 0), 0);
const stockCities = cities.filter((_, j) => stock.some(([, c]) => c[j] < 3)).length;

/* reviews: average rating across marketplaces, 60 days */
function ratingWalk(start, drift) {
  const out = [start];
  for (let i = 1; i < 60; i++) out.push(clamp(out[i - 1] + drift + (rand() - .5) * .05, 3.2, 4.9));
  return out;
}
const reviews = [
  { p: 'Vitamin C serum', s: ratingWalk(4.22, .0015), n: 214, best: 4.4, bad: 'turns orange after a month', good: 'visible glow in two weeks' },
  { p: 'Sunscreen SPF 50', s: ratingWalk(4.35, .001), n: 389, best: 4.3, bad: 'white cast on darker skin', good: 'not greasy' },
  { p: 'Niacinamide serum', s: ratingWalk(4.3, -.0022), n: 156, best: 4.4, bad: 'pump leaks', good: 'fades marks' },
  { p: 'Gel face wash', s: ratingWalk(4.45, .0005), n: 302, best: 4.4, bad: 'dries skin in winter', good: 'gentle' },
  { p: 'Ceramide moisturiser', s: ratingWalk(4.05, .001), n: 98, best: 4.3, bad: 'tub is hard to open', good: 'light texture' },
  { p: 'Hair growth oil', s: ratingWalk(3.95, -.0008), n: 121, best: 4.1, bad: 'strong smell', good: 'less hair fall' },
];
const avgRating = (k) => reviews.reduce((a, r) => a + r.s.at(k), 0) / reviews.length;

const sources = [
  { id: 'a', name: 'Rival A website', what: 'prices and launches, 86 products', freq: 'daily 06:00', rows: 86 },
  { id: 'b', name: 'Rival B website', what: 'prices and launches, 112 products', freq: 'daily 06:00', rows: 112 },
  { id: 'c', name: 'Rival C website', what: 'prices and launches, 64 products', freq: 'daily 06:00', rows: 64 },
  { id: 'k', name: 'Marketplace listings', what: 'prices and sellers, 4 marketplaces', freq: 'every 2 hours', rows: 1840 },
  { id: 'q', name: 'Delivery apps', what: 'stock, 3 apps × 5 cities', freq: 'every 2 hours', rows: 105 },
  { id: 'v', name: 'Marketplace reviews', what: 'ratings and new reviews', freq: 'every 6 hours', rows: 340 },
  { id: 'd', name: 'Public ad library', what: 'rival ads, new and stopped', freq: 'daily', rows: 58 },
  { id: 'r', name: 'Search ranks', what: '40 keywords, 2 marketplaces', freq: 'daily', rows: 80 },
  { id: 'p', name: 'Packaging supplier list', what: 'PDF from email inbox', freq: 'on arrival', rows: 36 },
  { id: 's', name: 'Your Shopify store', what: 'orders and returns', freq: 'every 15 min', rows: 2310 },
  { id: 'w', name: 'Warehouse stock sheet', what: 'Google Sheet', freq: 'hourly', rows: 142 },
  { id: 'f', name: 'Courier rates', what: '3 couriers, by zone', freq: 'weekly', rows: 27 },
];

const team = [
  { n: 'Maya Chen', role: 'owner', r: 'Founder', last: 'now' },
  { n: 'Sara Lindqvist', role: 'growth', r: 'Growth', last: '12 min ago' },
  { n: 'Tom Becker', role: 'ops', r: 'Ops', last: '1 hr ago' },
  { n: 'Daniel Okafor', role: 'finance', r: 'Finance', last: 'yesterday' },
];
const access = {
  overview: ['owner', 'growth', 'ops', 'finance'],
  prices: ['owner', 'growth', 'finance'],
  stock: ['owner', 'growth', 'ops'],
  reviews: ['owner', 'growth', 'ops'],
  alerts: ['owner', 'growth', 'ops'],
  sources: ['owner'],
  team: ['owner'],
};
const viewNames = { overview: 'Overview', prices: 'Competitor prices', stock: 'Stock', reviews: 'Reviews', alerts: 'Alert rules', sources: 'Sources', team: 'Team settings' };

const rules = [
  { when: 'Any rival cuts a price by 10% or more', ch: 'WhatsApp', who: 'Sara (Growth)', on: true },
  { when: 'A product is out of stock on 2+ apps in a city', ch: 'Slack #ops-stock', who: 'Ops team', on: true },
  { when: 'A rival launches a product or starts a big ad push', ch: 'Email', who: 'Sara (Growth)', on: true },
  { when: 'Your rating drops below 4.0 on any marketplace', ch: 'WhatsApp', who: 'Maya (Founder)', on: true },
  { when: 'A source fails and cannot repair itself', ch: 'Email', who: 'Maya (Founder)', on: true },
  { when: 'Monday digest: the week in one email', ch: 'Email, Mon 08:00', who: 'Maya, Daniel', on: true },
  { when: 'The same complaint shows up in 5+ new reviews in a day', ch: 'WhatsApp', who: 'Tom (Ops)', on: false },
];
function renderRules() {
  const t = $('[data-table=rules]');
  t.innerHTML = '<thead><tr><th>When</th><th>Send to</th><th>Who</th><th>On</th></tr></thead>';
  const b = el('tbody');
  rules.forEach((r) => {
    const tr = el('tr', {}, `<td class="wrap-cell">${r.when}</td><td>${r.ch}</td><td>${r.who}</td><td></td>`);
    const sw = el('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(r.on), 'aria-label': r.when });
    sw.addEventListener('click', () => { r.on = !r.on; sw.setAttribute('aria-checked', String(r.on)); });
    tr.lastElementChild.appendChild(sw);
    b.appendChild(tr);
  });
  t.appendChild(b);
}
const roleNames = { owner: 'Founder', growth: 'Growth', ops: 'Ops', finance: 'Finance' };
const peopleFor = { owner: 'Maya', growth: 'Sara', ops: 'Tom', finance: 'Daniel' };

/* ---------- line chart ---------- */
function lineChart(host, series, labels, opts = {}) {
  host.innerHTML = '';
  const names = Object.keys(series);
  const all = names.flatMap((k) => series[k]);
  let lo = Math.min(...all), hi = Math.max(...all);
  const padv = (hi - lo) * .12 || 1; lo -= padv; hi += padv;
  const W = Math.max(280, Math.round(host.clientWidth - 6) || 800), H = Math.max(160, Math.round(host.clientHeight - 8) || 230), L = 52, R = 10, T = 10, B = 26;
  const x = (i) => L + (i / (labels.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', opts.label || 'Line chart');
  const g = (cls) => { const e = document.createElementNS(NS, 'g'); e.setAttribute('class', cls); svg.appendChild(e); return e; };
  const grid = g('grid'), axis = g('axis');
  for (let k = 0; k <= 4; k++) {
    const v = lo + (hi - lo) * k / 4, yy = y(v);
    const ln = document.createElementNS(NS, 'line'); ln.setAttribute('x1', L); ln.setAttribute('x2', W - R); ln.setAttribute('y1', yy); ln.setAttribute('y2', yy); grid.appendChild(ln);
    const t = document.createElementNS(NS, 'text'); t.setAttribute('x', L - 8); t.setAttribute('y', yy + 4); t.setAttribute('text-anchor', 'end'); t.textContent = (opts.axis || ((n) => Math.round(n).toLocaleString('en-US')))(v); axis.appendChild(t);
  }
  const every = Math.ceil(labels.length / Math.max(3, Math.min(7, Math.floor(W / 120))));
  labels.forEach((d, i) => { if (i % every && i !== labels.length - 1) return; const t = document.createElementNS(NS, 'text'); t.setAttribute('x', x(i)); t.setAttribute('y', H - 6); t.setAttribute('text-anchor', i === labels.length - 1 ? 'end' : 'middle'); t.textContent = fmtDay(d); axis.appendChild(t); });

  const colors = opts.colors || names.map((_, i) => `rgba(143,216,255,${[1, .62, .38, .22][i] ?? .2})`);
  const lines = g('lines');
  names.forEach((k, j) => {
    const pts = series[k].map((v, i) => [x(i), y(v)]);
    const step = opts.step;
    let d = 'M' + pts[0].join(',');
    for (let i = 1; i < pts.length; i++) d += step ? `H${pts[i][0]}V${pts[i][1]}` : `L${pts[i][0]},${pts[i][1]}`;
    if (j === 0 && opts.area) {
      const a = document.createElementNS(NS, 'path'); a.setAttribute('class', 'area');
      a.setAttribute('d', d + `L${pts.at(-1)[0]},${H - B}L${pts[0][0]},${H - B}Z`); a.setAttribute('fill', 'url(#fade)'); lines.appendChild(a);
    }
    const p = document.createElementNS(NS, 'path'); p.setAttribute('class', 'ln'); p.setAttribute('d', d); p.setAttribute('stroke', colors[j]);
    lines.appendChild(p);
  });
  const defs = document.createElementNS(NS, 'defs');
  defs.innerHTML = '<linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8fd8ff"/><stop offset="1" stop-color="#8fd8ff" stop-opacity="0"/></linearGradient>';
  svg.prepend(defs);

  const cross = document.createElementNS(NS, 'line'); cross.setAttribute('class', 'cross'); cross.setAttribute('y1', T); cross.setAttribute('y2', H - B); cross.style.display = 'none'; svg.appendChild(cross);
  host.appendChild(svg);
  const tip = el('div', { class: 'tip', hidden: '' }); host.appendChild(tip);

  // draw-on: measured in screen space, so the dash length matches the rendered stroke
  if (!reduce) requestAnimationFrame(() => $$('.ln', svg).forEach((p) => {
    const len = Math.ceil(p.getTotalLength()) + 2;
    p.style.setProperty('--len', len); p.classList.add('is-draw');
  }));

  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - L) / (W - L - R)) * (labels.length - 1))));
    cross.style.display = ''; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
    tip.hidden = false;
    tip.innerHTML = `<b>${fmtDay(labels[i])}</b>` + names.map((k, j) => `<span><em style="font-style:normal"><i style="background:${colors[j]}"></i>${k}</em>${(opts.tip || money)(series[k][i])}</span>`).join('');
    const left = (x(i) / W) * r.width;
    tip.style.left = Math.max(75, Math.min(r.width - 75, left)) + 'px';
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerleave', () => { cross.style.display = 'none'; tip.hidden = true; });

  const lg = opts.legend;
  if (lg) lg.innerHTML = names.map((k, j) => `<span><i style="background:${colors[j]}"></i>${k}</span>`).join('');
}

/* ---------- views ---------- */
const pctFmt = (v) => Math.round(v) + '%';
const starFmt = (v) => v.toFixed(2) + '★';
function renderDiscounts() {
  lineChart($('[data-chart=overview]'), discountSeries, DAYS60, { legend: $('[data-legend=overview]'), axis: pctFmt, tip: (v) => v.toFixed(1) + '% off', label: 'Average discount off list price at three rival brands over 60 days, example data' });
}
function renderSerum() {
  lineChart($('[data-chart=prices]'), serumSeries, DAYS30, { step: true, axis: (v) => '$' + Math.round(v * USD), tip: money, legend: $('[data-legend=prices]'), colors: ['#f3f5fa', 'rgba(143,216,255,1)', 'rgba(143,216,255,.6)', 'rgba(143,216,255,.32)'], label: 'Vitamin C serum 30 ml selling price, yours versus three rivals, example data' });
}
let reviewPick = 2;
function renderReviewChart() {
  const r = reviews[reviewPick];
  $('[data-reviewtitle]').textContent = r.p;
  lineChart($('[data-chart=reviews]'), { [r.p]: r.s }, DAYS60, { area: true, axis: (v) => v.toFixed(2), tip: starFmt, label: `${r.p} average rating over 60 days, example data` });
}

function tables() {
  // prices
  const pt = $('[data-table=prices]');
  pt.innerHTML = '<thead><tr><th>Product</th><th class="n">You</th><th class="n">Rival A</th><th class="n">Rival B</th><th class="n">Rival C</th><th class="n">Gap to lowest</th></tr></thead>';
  const pb = el('tbody');
  products.forEach(([n, size, you, r]) => {
    const low = Math.min(...r); const gap = ((you - low) / low) * 100;
    pb.appendChild(el('tr', {}, `<td>${n}<span class="sub">${size}</span></td><td class="n">${money(you)}</td>` + r.map((v) => `<td class="n${v === low ? ' low' : ''}">${money(v)}</td>`).join('') +
      `<td class="n"><span class="chip${gap > 10 ? ' chip--hot' : ''}"><i></i>${gap > 0 ? '+' : ''}${gap.toFixed(1)}%</span></td>`));
  });
  pt.appendChild(pb);

  // stock
  const st = $('[data-table=stock]');
  st.innerHTML = '<thead><tr><th>Product</th>' + cities.map((c) => `<th>${c}</th>`).join('') + '</tr></thead>';
  const sb = el('tbody');
  stock.forEach(([n, c]) => {
    sb.appendChild(el('tr', {}, `<td>${n}</td>` + c.map((v) => `<td><span class="chip${v < 2 ? ' chip--hot' : v < 3 ? ' chip--warn' : ''}"><i></i>${v === 3 ? 'all 3 apps' : `${v} of 3 apps`}</span></td>`).join('')));
  });
  st.appendChild(sb);

  // reviews
  const rt = $('[data-table=reviews]');
  rt.innerHTML = '<thead><tr><th>Product</th><th class="n">Rating</th><th class="n">7 days</th><th class="n">Best rival</th><th class="n">New reviews</th><th>Top complaint</th><th>Top praise</th></tr></thead>';
  const rb = el('tbody');
  reviews.forEach((r, i) => {
    const last = r.s.at(-1), wk = last - r.s.at(-8);
    const tr = el('tr', { tabindex: '0', 'aria-selected': String(i === reviewPick) },
      `<td>${r.p}</td><td class="n">${last.toFixed(2)}</td><td class="n ${wk >= 0 ? 'is-up' : 'is-down'}">${wk >= 0 ? '▲' : '▼'} ${Math.abs(wk).toFixed(2)}</td>` +
      `<td class="n${r.best > last ? ' low' : ''}">${r.best.toFixed(1)}</td><td class="n">${r.n}</td><td>“${r.bad}”</td><td>“${r.good}”</td>`);
    const pick = () => { reviewPick = i; $$('tbody tr', rt).forEach((x, j) => x.setAttribute('aria-selected', String(j === i))); renderReviewChart(); };
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    rb.appendChild(tr);
  });
  rt.appendChild(rb);

  renderSources();
  renderTeam();
  renderRules();
}

/* ---------- sources + healing ---------- */
let verifiedAt = Date.now() - 74 * 1000;
const state = { broken: null, phase: 'ok' };   // phase: ok | broken | fixing | healed
const runAt = { a: '06:00', b: '06:00', c: '06:00', k: '07:30', q: '07:30', v: '06:00', d: '05:00', r: '05:30', p: '07:12', s: '07:45', w: '07:00', f: 'Mon 09:10' };

function sourceStatus(s) {
  if (state.broken !== s.id) return state.healedId === s.id ? ['healed', 'Repaired itself'] : ['ok', 'Healthy'];
  return { broken: ['broken', 'Page changed, 0 rows'], fixing: ['fixing', 'Repairing…'], healed: ['healed', 'Repaired itself'] }[state.phase] || ['ok', 'Healthy'];
}
function renderSources() {
  const st = $('[data-table=sources]');
  st.innerHTML = '<thead><tr><th>Source</th><th>Refresh</th><th>Last run</th><th class="n">Rows</th><th>Status</th></tr></thead>';
  const b = el('tbody');
  sources.forEach((s) => {
    const [k, label] = sourceStatus(s);
    const rows = k === 'broken' ? 0 : s.rows;
    b.appendChild(el('tr', {}, `<td>${s.name}<span class="sub">${s.what}</span></td><td>${s.freq}</td><td class="num">${runAt[s.id]}</td><td class="n">${rows.toLocaleString('en-IN')}</td>` +
      `<td><span class="chip${k === 'broken' ? ' chip--hot' : k === 'fixing' ? ' chip--fix' : ''}"><i></i>${label}</span></td>`));
  });
  st.appendChild(b);

  const pills = $('[data-pills]');
  pills.innerHTML = '';
  sources.forEach((s) => {
    const [k] = sourceStatus(s);
    pills.appendChild(el('li', { class: 'pill' + (k !== 'ok' ? ' is-' + k : '') }, `<i></i>${s.name}`));
  });
  const healthy = sources.length - (state.phase === 'broken' || state.phase === 'fixing' ? 1 : 0);
  $('[data-kpi=health]').textContent = `${healthy}/${sources.length}`;
  $('[data-hhealthy]').textContent = `${healthy}/${sources.length}`;
  $('[data-hstatus]').classList.toggle('is-bad', healthy < sources.length);
  verifiedAt = Date.now();
  $('[data-kpi=healthnote]').textContent = state.phase === 'broken' ? '1 source broke' : state.phase === 'fixing' ? 'repairing 1 source' : state.phase === 'healed' ? '1 repaired itself today' : 'all ran on time';
  $('[data-kpi=healthnote]').className = 'kpi__d' + (state.phase === 'broken' ? ' is-hot' : '');
  $('[data-srcflag]').hidden = !(state.phase === 'broken' || state.phase === 'fixing');
}

const now = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
function logLine(list, text, cls = '', at = now()) {
  const empty = $('.log__empty', list); if (empty) empty.remove();
  const li = el('li', { class: cls }, `<time>${at}</time><span>${text}</span>`);
  list.appendChild(li);
  return li;
}
const HEAL_STEPS = [
  [0, 'broken', 'Run started: Rival {N} website, expecting about {R} prices.', ''],
  [900, 'broken', 'Found 0 prices. The page layout has changed since yesterday.', 'is-bad'],
  [1900, 'fixing', 'Paused this source. Yesterday\'s numbers stay on the dashboard, marked as stale.', ''],
  [3000, 'fixing', 'Comparing the new page with the last good copy to find the price field again.', ''],
  [4300, 'fixing', 'Price field found in its new place. Test run on 20 products…', ''],
  [5600, 'fixing', 'Test run matches yesterday within 2%. Fix accepted.', 'is-good'],
  [6500, 'healed', 'Full run: {R} prices collected. No data lost. Owner notified.', 'is-good'],
];
let healing = false;
function simulateBreak() {
  if (healing) return;
  healing = true;
  $$('[data-break]').forEach((b) => (b.disabled = true));
  const pool = sources.filter((s) => 'abc'.includes(s.id));
  const s = pool[Math.floor(Math.random() * pool.length)];
  state.broken = s.id; state.healedId = null;
  const log = $('[data-log]'); log.innerHTML = '';
  const fill = (t) => t.replace('{N}', s.name.split(' ')[1]).replace(/\{R\}/g, s.rows);
  pushAlert({ k: 'k-hot', t: `<b>${s.name} changed its layout.</b> Pipeline is repairing itself.` });
  const speed = reduce ? .35 : 1;
  HEAL_STEPS.forEach(([ms, phase, text, cls]) => setTimeout(() => {
    state.phase = phase; renderSources(); logLine(log, fill(text), cls);
  }, ms * speed));
  setTimeout(() => {
    state.healedId = s.id; state.broken = null; state.phase = 'healed'; renderSources();
    pushAlert({ k: 'k-ok', t: `<b>${s.name} repaired automatically.</b> ${s.rows} prices collected, nothing lost.` });
    $$('[data-break]').forEach((b) => (b.disabled = false));
    healing = false;
  }, 7400 * speed);
}

/* ---------- team / roles ---------- */
let invited = 0;
function renderTeam() {
  const tt = $('[data-table=team]');
  tt.innerHTML = '<thead><tr><th>Name</th><th>Role</th><th>Can open</th><th>Last active</th></tr></thead>';
  const b = el('tbody');
  team.forEach((p) => {
    const can = Object.keys(access).filter((v) => access[v].includes(p.role)).map((v) => viewNames[v]).join(', ');
    b.appendChild(el('tr', {}, `<td>${p.n}</td><td><span class="chip"><i></i>${p.r}</span></td><td class="wrap-cell">${can}</td><td>${p.last}</td>`));
  });
  tt.appendChild(b);
  $('[data-seats]').textContent = `${team.length} of 15 logins used`;
}
$('[data-invite]').addEventListener('click', () => {
  if (team.length >= 15) return;
  invited++;
  team.push({ n: `New teammate ${invited}`, role: 'growth', r: 'Growth', last: 'invite sent' });
  renderTeam();
});

function matrix() {
  const m = $('[data-matrix]');
  const roles = Object.keys(roleNames);
  const thead = el('thead', {}, '<tr><th scope="col"><span class="sr-only">View</span></th>' + roles.map((r) => `<th scope="col">${roleNames[r]}<small>${peopleFor[r]}</small></th>`).join('') + '</tr>');
  const tbody = el('tbody');
  Object.keys(access).forEach((v) => {
    tbody.appendChild(el('tr', {}, `<th scope="row">${viewNames[v]}</th>` + roles.map((r) => access[v].includes(r)
      ? '<td><svg class="ic" role="img" aria-label="Yes"><use href="#i-check"/></svg></td>'
      : '<td><span class="no" role="img" aria-label="No"></span></td>').join('')));
  });
  m.append(thead, tbody);
}

/* ---------- tabs ---------- */
const app = $('[data-app]');
let current = 'overview';
const drawn = new Set();
function show(view) {
  const role = app.dataset.role;
  current = view;
  $$('[role=tab]', app).forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === view)));
  const allowed = access[view].includes(role);
  $$('[data-panel]', app).forEach((p) => (p.hidden = allowed ? p.dataset.panel !== view : p.dataset.panel !== 'locked'));
  if (!allowed) { $('[data-lockedwho]').textContent = `${peopleFor[role]}'s`; return; }
  if (!drawn.has(view)) {
    drawn.add(view);
    if (view === 'overview') renderDiscounts();
    if (view === 'prices') renderSerum();
    if (view === 'reviews') renderReviewChart();
  }
}
$$('[role=tab]', app).forEach((t) => t.addEventListener('click', () => show(t.dataset.view)));
$('[role=tablist]', app).addEventListener('keydown', (e) => {
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const tabs = $$('[role=tab]', app); const i = tabs.indexOf(document.activeElement); if (i < 0) return;
  e.preventDefault();
  const n = tabs[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
  n.focus(); show(n.dataset.view);
});
function applyRole(role) {
  app.dataset.role = role;
  $$('[role=tab]', app).forEach((t) => t.classList.toggle('is-locked', !access[t.dataset.view].includes(role)));
  show(current);
}
$('[data-who]').addEventListener('change', (e) => applyRole(e.target.value));
$$('[data-break]').forEach((b) => b.addEventListener('click', simulateBreak));
$$('[data-export]').forEach((b) => b.addEventListener('click', () => {
  const label = b.textContent;
  b.textContent = b.dataset.export === 'Google Sheets' ? 'Synced (demo)' : `${b.dataset.export} ready (demo)`;
  b.disabled = true;
  setTimeout(() => { b.textContent = label; b.disabled = false; }, 2200);
}));

/* ---------- live feed ---------- */
const feed = $('[data-feed]');
let bell = 3;
function pushAlert({ k, t, at }) {
  const d = new Date();
  const li = el('li', { class: k + ' is-new' }, `<span>${t}</span><time>${at || pad(d.getHours()) + ':' + pad(d.getMinutes())}</time>`);
  feed.prepend(li);
  requestAnimationFrame(() => requestAnimationFrame(() => li.classList.add('is-settled')));
  while (feed.children.length > 7) feed.lastElementChild.remove();
  $('[data-bellcount]').textContent = ++bell;
}
[
  { k: 'k-price', t: '<b>Rival B cut Vitamin C serum 30 ml to $22.45</b>, now 25% below you.', at: '07:41' },
  { k: 'k-hot', t: '<b>Sunscreen SPF 50 out of stock in London</b> on 2 of 3 apps.', at: '07:30' },
  { k: '', t: '<b>9 new reviews mention “pump leaks”</b> on niacinamide serum.', at: '06:52' },
  { k: 'k-price', t: '<b>Rival A launched 2 products</b> and started 14 new ads.', at: '06:31' },
  { k: '', t: '<b>Morning summary sent</b> to 4 people.', at: '06:15' },
].forEach((a) => feed.appendChild(el('li', { class: a.k }, `<span>${a.t}</span><time>${a.at}</time>`)));

const ticker = [
  { k: 'k-price', t: '<b>Rival C started a 30% off sale</b> across its site.' },
  { k: '', t: '<b>Sunscreen SPF 50 back in stock</b> in London on 1 more app.' },
  { k: 'k-price', t: '<b>Rival A raised sunscreen 50 g</b> to $23.75.' },
  { k: '', t: '<b>You moved to #3</b> for “vitamin c serum” on a marketplace.' },
  { k: 'k-hot', t: '<b>Packaging supplier raised pump bottles</b> by 6 cents a unit.' },
  { k: '', t: '<b>12 new 5-star reviews</b> on gel face wash today.' },
];
let ti = 0;

/* ---------- clock + small live movement ---------- */
function tick() {
  let sec = Math.round((Date.now() - verifiedAt) / 1000);
  if (sec >= 180) { verifiedAt = Date.now(); sec = 0; }   // the demo re-checks every few minutes
  $('[data-verified]').textContent = sec < 5 ? 'just now' : sec < 60 ? `${sec}s ago` : `${Math.floor(sec / 60)} min ago`;
}

/* ---------- pipeline wires ---------- */
function wires() {
  const flow = $('[data-flow]'), svg = $('[data-wires]');
  if (!flow || getComputedStyle(svg).display === 'none') return;
  const fr = flow.getBoundingClientRect();
  const core = $('[data-node=core]').getBoundingClientRect();
  const rel = (r) => ({ l: r.left - fr.left, r: r.right - fr.left, y: r.top - fr.top + r.height / 2 });
  const c = rel(core);
  let html = '';
  const paths = [];
  $$('[data-node=in]', flow).forEach((n, i) => { const a = rel(n.getBoundingClientRect()); const cy = c.y + (i - 2) * 14; const mx = (a.r + c.l) / 2; paths.push(`M${a.r},${a.y} C${mx},${a.y} ${mx},${cy} ${c.l},${cy}`); });
  $$('[data-node=out]', flow).forEach((n, i) => { const a = rel(n.getBoundingClientRect()); const cy = c.y + (i - 1.5) * 16; const mx = (c.r + a.l) / 2; paths.push(`M${c.r},${cy} C${mx},${cy} ${mx},${a.y} ${a.l},${a.y}`); });
  paths.forEach((d, i) => {
    html += `<path id="w${i}" d="${d}"/>`;
    if (!reduce) html += `<circle r="2.6"><animateMotion dur="${2.6 + (i % 3) * .5}s" begin="${(i * .37).toFixed(2)}s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#w${i}"/></animateMotion></circle>`;
  });
  svg.setAttribute('viewBox', `0 0 ${fr.width} ${fr.height}`);
  svg.innerHTML = html;
}

/* ---------- self-healing replay ---------- */
const REPLAY = [
  ['06:00:02', 'Run started: Rival B website, expecting about 112 prices.', ''],
  ['06:00:09', 'Found 0 prices. The page layout has changed since yesterday.', 'is-bad'],
  ['06:00:09', 'Paused this source. Yesterday\'s numbers stay up, marked as stale.', ''],
  ['06:00:14', 'Comparing the new page with the last good copy.', ''],
  ['06:00:31', 'Price field found in its new place. Test run on 20 products…', ''],
  ['06:00:38', 'Test run matches yesterday within 2%. Fix accepted.', 'is-good'],
  ['06:01:52', '112 prices collected. Nothing lost. Owner notified.', 'is-good'],
  ['', 'Repaired without anyone touching it. If it could not fix itself, a Flittle engineer would have been alerted at 06:00:40.', 'is-done'],
];
let replayTimers = [];
function replay() {
  const list = $('[data-replaylog]');
  replayTimers.forEach(clearTimeout); replayTimers = [];
  list.innerHTML = '';
  REPLAY.forEach(([t, text, cls], i) => replayTimers.push(setTimeout(() => {
    const li = el('li', { class: cls }, (t ? `<time>${t}</time>` : '') + `<span>${text}</span>`);
    if (!t) li.style.gridTemplateColumns = '1fr';
    list.appendChild(li);
  }, reduce ? 0 : i * 850)));
}

/* ---------- boot ---------- */
const rNow = avgRating(-1), rWk = rNow - avgRating(-8);
$('[data-kpi=rating]').textContent = rNow.toFixed(2) + '★';
const rNote = $('[data-kpi=ratingnote]');
rNote.textContent = `${rWk >= 0 ? '▲' : '▼'} ${Math.abs(rWk).toFixed(2)} this week`; rNote.className = 'kpi__d ' + (rWk >= 0 ? 'is-up' : 'is-down');
$('[data-kpi=stock]').textContent = stockouts;
$('[data-kpi=stocknote]').textContent = `app listings, in ${stockCities} cities`;

tables();
matrix();
applyRole('owner');
tick();
setInterval(tick, 1000);
if (!reduce) setInterval(() => { if (document.hidden) return; pushAlert(ticker[ti++ % ticker.length]); }, 9000);

wires();
let wt, lastW = innerWidth;
addEventListener('resize', () => { clearTimeout(wt); wt = setTimeout(() => {
  wires();
  if (innerWidth === lastW) return; lastW = innerWidth;   // phones fire resize on scroll; only redraw on a real width change
  drawn.clear(); show(current);
}, 150); });
document.fonts?.ready.then(wires);

const rp = $('[data-replay]');
let replayed = false;
new IntersectionObserver((es, io) => es.forEach((e) => { if (e.isIntersecting && !replayed) { replayed = true; replay(); io.disconnect(); } }), { threshold: .35 }).observe(rp);
$('[data-replaybtn]').addEventListener('click', replay);

// pre-fill the email with the spec questions, wherever an email link is shown
const mail = $('[data-mail]');
if (mail) mail.href = 'mailto:hello@flittle.space?subject=' + encodeURIComponent('Dashboard enquiry') + '&body=' + encodeURIComponent(
  'Hi Flittle,\n\nWhat we track by hand today:\n\nWhere that data comes from (websites, marketplaces, apps, PDFs, Excel):\n\nHow often we need it updated:\n\nHow many people need a login:\n\nCompany and phone:\n');
$('[data-year]').textContent = new Date().getFullYear();
