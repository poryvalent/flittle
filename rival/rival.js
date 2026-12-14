// Rival Watch: send the website to /api/rival and draw the answer. Every string that came from
// the store (titles, product types, links, image addresses) is escaped or checked before it
// touches the page, because the store is whoever the visitor typed in.

import { contactLinks } from '/products.js';

const $ = (s, r = document) => r.querySelector(s);
const form = $('[data-form]');
const input = $('#rw-url');
const go = $('[data-go]');
const status = $('[data-status]');
const result = $('[data-result]');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.toString() : null; } catch { return null; } };
const thumb = (u) => { const s = safeUrl(u); if (!s || !s.startsWith('https:')) return null; try { const x = new URL(s); if (/cdn\.shopify\.com|\/cdn\/shop\//.test(s)) x.searchParams.set('width', '96'); return x.toString(); } catch { return null; } };

let money = (v) => (v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));
function setCurrency(code) {
  try {
    if (!code) return;
    const f = new Intl.NumberFormat(undefined, { style: 'currency', currency: code, minimumFractionDigits: 0, maximumFractionDigits: 2 });
    money = (v) => v == null ? '–' : f.format(v);
  } catch { /* unknown code: keep plain numbers */ }
}
const pct = (v) => (v == null ? '–' : (Math.round(v * 10) / 10).toLocaleString(undefined) + '%');
const num = (v) => Number(v || 0).toLocaleString(undefined);

/* ---------- progress ---------- */
const STEPS = ['Finding the store', 'Reading its public catalogue', 'Working out prices and sales'];
let stepTimer = null, clockRaf = 0;
function showSteps() {
  status.innerHTML = `<div class="rw-run"><div class="rw-run__bar" aria-hidden="true"><i></i></div>
    <div class="rw-run__row"><ol class="rw-steps">${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol><span class="rw-run__clock" aria-hidden="true">0.00 s</span></div></div>`;
  const clock = status.querySelector('.rw-run__clock'), t0 = performance.now();
  const tick = () => { clock.textContent = `${((performance.now() - t0) / 1000).toFixed(2)} s`; clockRaf = requestAnimationFrame(tick); };
  if (!reduce) clockRaf = requestAnimationFrame(tick);
  const lis = status.querySelectorAll('li');
  let i = 0;
  const advance = () => {
    lis.forEach((li, j) => { li.classList.toggle('is-done', j < i); li.classList.toggle('is-on', j === i); });
    if (i < lis.length - 1) { i++; stepTimer = setTimeout(advance, i === 1 ? 700 : 1400); }
  };
  advance();
}
function stopSteps() { clearTimeout(stepTimer); cancelAnimationFrame(clockRaf); }

/* ---------- messages ---------- */
function note(title, text, { bad = false, host = '' } = {}) {
  const msg = host ? `Please track ${host} for me` : 'Hi Flittle';
  status.innerHTML = `<div class="rw-note${bad ? ' rw-note--bad' : ''}" role="${bad ? 'alert' : 'status'}"><b>${esc(title)}</b><p>${esc(text)}</p>
    ${host ? `<div class="close__ctas">${contactLinks(msg, { large: false })}</div>` : ''}</div>`;
}

const GRADE = {
  page: ['Seen on their pages', 'is-page'],
  feed: ['From their catalogue', 'is-feed'],
  advertised: ['Advertised, not tested', 'is-adv'],
  unknown: ['Can’t tell from outside', 'is-unk'],
};
const gradeChip = (g) => { const [t, c] = GRADE[g] || GRADE.feed; return `<span class="rx-grade ${c}">${t}</span>`; };
const claimList = (list) => `<ol class="rx-claims">${list.map((k) => `<li>${gradeChip(k.g)}<span>${esc(k.t)}</span></li>`).join('')}</ol>`;
const smallRange = (d) => (d.smallMin == null ? '' : Math.round(d.smallMin) === Math.round(d.smallMax) ? `${Math.round(d.smallMin)}%` : `${Math.round(d.smallMin)}–${Math.round(d.smallMax)}%`);

/* ---------- bundles against their items, and multi-packs ---------- */
function bundleTable(r) {
  const b = r.bundles;
  if (!b || !b.count) return '';
  const verdict = (x) => x.realMin == null ? '<span class="rx-grade is-unk">Items not identified</span>'
    : x.check === 'costs-more' ? '<span class="rx-grade is-warn">Costs more than its items</span>'
    : x.check === 'inflated' ? '<span class="rx-grade is-warn">Claims more than it saves</span>'
    : x.check === 'understated' ? '<span class="rx-grade is-feed">Saves more than it claims</span>'
    : x.check === 'matches' ? '<span class="rx-grade is-page">Claim matches its items</span>' : '';
  return `<div><h4>Bundles against their items <small>claimed = vs their own crossed-out price · real = vs the items bought separately</small></h4>
    <div class="tbl-wrap"><table class="rx-table rx-bundles">
      <thead><tr><th>Bundle</th><th class="n">Price</th><th class="n">Claimed</th><th class="n">Items total</th><th class="n">Real</th><th>Check</th></tr></thead>
      <tbody>${b.rows.map((x) => `<tr><td>${esc(x.title.split('|')[0].trim())}<small>${x.items ? esc(x.items.join(' + ')) : esc(x.why || '')}${x.available ? '' : ' · sold out'}</small></td>
        <td class="n">${money(x.price)}</td><td class="n">${x.claimed ? `−${pct(x.claimed)}` : '–'}</td><td class="n">${x.itemsTotal ? money(x.itemsTotal) : x.itemsMin != null ? `${money(x.itemsMin)}–${money(x.itemsMax)}` : '–'}</td>
        <td class="n">${x.real != null ? (x.real < 0 ? `+${pct(-x.real)} dearer` : `−${pct(x.real)}`) : x.realMin != null ? `${pct(x.realMin)}–${pct(x.realMax)} off<small>depends on sizes</small>` : '–'}</td><td>${verdict(x)}</td></tr>`).join('')}</tbody>
    </table></div></div>`;
}
function packTable(r) {
  const k = r.packs;
  if (!k || !k.count) return '';
  return `<div><h4>Multi-packs <small>saving per unit against buying one at a time</small></h4>
    <div class="rx-packs">${k.rows.map((x) => `<div><b>${esc(x.title.split('|')[0].trim())}</b><span>1 for ${money(x.single)}</span>${x.packs.map((q) => `<span>${q.n} for ${money(q.price)} <em>−${pct(q.perUnit)} each</em>${q.available ? '' : ' <i>sold out</i>'}</span>`).join('')}</div>`).join('')}</div></div>`;
}

/* ---------- the tape and the product map ---------- */
/** A ticker of real products: marked-down first, then new, then the rest, scrolling across the report. */
function tape(r) {
  const list = (r.map || []).slice();
  if (list.length < 4 || reduce) return '';
  const off = (k) => list.filter((x) => x.k === k && x.d > 0).sort((a, b) => b.d - a.d);
  const order = [...off('s'), ...list.filter((x) => !(x.d > 0) && x.n), ...off('b'), ...list.filter((x) => !(x.d > 0) && !x.n)].slice(0, 28);
  const chip = (x) => `<span class="rx-tape__i"><em>${x.k === 'b' ? 'BNDL' : x.n ? 'NEW' : 'SKU'}</em>${esc(x.t.length > 38 ? x.t.slice(0, 37) + '…' : x.t)}<b>${money(x.p)}</b>${x.d > 0 ? `<i class="${x.k === 'b' ? 'is-b' : 'is-d'}">−${pct(x.d)}</i>` : x.a ? '<i class="is-f">list</i>' : '<i class="is-o">sold out</i>'}</span>`;
  const run = order.map(chip).join('');
  return `<div class="rx-tape" aria-hidden="true"><div class="rx-tape__run" style="--dur:${Math.max(30, order.length * 3.2)}s">${run}${run}</div></div>`;
}
/** Every product as one square: depth of markdown, bundles, sold out and new, in the store's price order. */
function productMap(r) {
  const list = r.map || [];
  if (!list.length) return '';
  const cells = list.map((x, i) => {
    const cls = [x.k === 'b' ? 'b' : 's', x.d > 0 ? 'off' : '', !x.a ? 'oos' : '', x.n ? 'new' : ''].filter(Boolean).join(' ');
    const o = x.d > 0 ? (x.d > (r.discount.saleMin ?? 10.5) ? Math.min(1, 0.75 + x.d / 200) : 0.4).toFixed(2) : '';
    return `<i class="${cls}" data-i="${i}"${o ? ` style="--o:${o}"` : ''}></i>`;
  }).join('');
  const singles = list.filter((x) => x.k === 's').length;
  return `<div class="rx-map">
    <div class="rx-map__h"><h4>Every product, one square <small>${num(list.length)} products · singles then bundles · cheapest first</small></h4>
      <ul class="rx-map__key"><li><i class="s"></i>List price</li><li><i class="s off" style="--o:.4"></i>Up to 10% off</li><li><i class="s off" style="--o:1"></i>On sale, over 10%</li><li><i class="b off" style="--o:.6"></i>Bundle saving</li><li><i class="s oos"></i>Sold out</li><li><i class="s new"></i>New, 30 days</li></ul></div>
    <div class="rx-map__grid" style="--cell:${list.length < 40 ? 26 : list.length < 150 ? 18 : list.length < 400 ? 14 : 11}px" role="img" aria-label="${num(list.length)} products: ${num(list.filter((x) => x.d > 0 && x.k === 's').length)} of ${num(singles)} single products marked down, ${num(list.filter((x) => !x.a).length)} sold out">${cells}</div>
    <div class="rx-map__tip" hidden></div>
  </div>`;
}
function wireMap(root, r) {
  const grid = root.querySelector('.rx-map__grid'), tip = root.querySelector('.rx-map__tip');
  if (!grid || !tip) return;
  grid.addEventListener('pointerover', (e) => {
    const cell = e.target.closest('i[data-i]'); if (!cell) return;
    const x = r.map[Number(cell.dataset.i)]; if (!x) return;
    tip.innerHTML = `<b>${esc(x.t)}</b><span>${money(x.p)}${x.z ? ` · ${esc(x.z)}` : ''}${x.d > 0 ? ` · −${pct(x.d)}${x.k === 'b' ? ' bundle saving' : ''}` : ''}${!x.a ? ' · sold out' : ''}${x.n ? ' · new' : ''}</span>`;
    tip.hidden = false;
    const g = grid.parentElement.getBoundingClientRect(), c = cell.getBoundingClientRect();
    const left = Math.min(Math.max(0, c.left - g.left - 20), g.width - 260);
    tip.style.left = `${left}px`; tip.style.top = `${c.bottom - g.top + 10}px`;
  });
  grid.addEventListener('pointerleave', () => { tip.hidden = true; });
}

/* ---------- result ---------- */
function itemRow(p, mode) {
  const href = safeUrl(p.url);
  const img = thumb(p.image);
  const title = href ? `<a href="${esc(href)}" target="_blank" rel="noopener nofollow">${esc(p.title)}</a>` : `<span>${esc(p.title)}</span>`;
  const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const sub = mode === 'new' && (p.liveAt || p.createdAt) ? `<small>Live ${day(p.liveAt || p.createdAt)}${p.liveAt && p.createdAt && day(p.liveAt) !== day(p.createdAt) ? ` · added ${day(p.createdAt)}` : ''}</small>`
    : mode === 'oos' ? '<small>Out of stock</small>' : mode === 'deep' && p.size ? `<small>${esc(p.size)}</small>` : '';
  const price = `<span class="rw-price">${money(p.price)}${p.compareAt ? `<s>${money(p.compareAt)}</s>` : ''}</span>`;
  const off = mode === 'deep' && p.discount ? `<span class="rw-off">−${pct(p.discount)}</span>` : '';
  return `<div class="rw-item">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="40" height="40">` : '<span class="rw-noimg"></span>'}
    <div>${title}${sub}</div><div>${price}${off}</div></div>`;
}
function items(list, mode, empty) {
  return list && list.length ? `<div class="rw-items">${list.map((p) => itemRow(p, mode)).join('')}</div>` : `<p class="rw-empty">${empty}</p>`;
}
/* ---------- small drawing helpers (all values come from our own API, strings are escaped) ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateShort = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const daysAgo = (iso) => { if (!iso) return '–'; const d = Math.round((Date.now() - Date.parse(iso)) / 864e5); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };
const bandLabel = (x) => (x.to == null ? `${money(x.from)}+` : `${money(x.from)}–${money(x.to)}`);

function stat(label, value, sub = '', cls = '', meter = null) {
  const m = meter == null ? '' : `<i class="rx-meter" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, meter))}%"></i></i>`;
  return `<div class="rx-stat ${cls}"><span>${label}</span><b>${value}</b>${m}${sub ? `<small>${sub}</small>` : ''}</div>`;
}

/** Numbers count up from zero once, keeping their own prefix, suffix, decimals and grouping. */
function countUp(root) {
  if (reduce) return;
  for (const el of root.querySelectorAll('.rx-stat b, .rx-compare b')) {
    const text = el.textContent, tokens = text.match(/\d[\d,]*(?:\.\d+)?/g);
    if (!tokens || tokens.length !== 1) continue;
    const tok = tokens[0], at = text.indexOf(tok), end = parseFloat(tok.replace(/,/g, ''));
    if (!Number.isFinite(end) || end === 0) continue;
    const dec = (tok.split('.')[1] || '').length, grouped = tok.includes(','), pre = text.slice(0, at), post = text.slice(at + tok.length);
    const fmt = (v) => grouped ? v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v.toFixed(dec);
    const t0 = performance.now(), dur = 900 + Math.random() * 300;
    const step = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(2, -10 * k); el.textContent = pre + fmt(k >= 1 ? end : end * e) + post; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}
/** Horizontal bars: rows of { label, value, note } scaled to the largest value. */
function hbars(rows, { fmt = num, max } = {}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return `<div class="rx-hbars">${rows.map((r, i) => `<div class="rx-hbar"><span class="rx-hbar__l">${r.label}</span>
    <span class="rx-hbar__t"><i style="width:${Math.max(1.5, (r.value / top) * 100)}%;animation-delay:${i * 60}ms"></i></span>
    <b>${fmt(r.value)}</b>${r.note != null ? `<em>${r.note}</em>` : ''}</div>`).join('')}</div>`;
}
/** Vertical bars with labels underneath. */
function vbars(rows, { hot } = {}) {
  const top = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="rx-vbars" style="--cols:${rows.length}">${rows.map((r, i) => `<div class="rx-vbar${hot && hot(r, i) ? ' is-hot' : ''}">
    <b>${r.value ? num(r.value) : ''}</b><span class="rx-vbar__t"><i style="height:${(r.value / top) * 100}%;animation-delay:${i * 45}ms"></i></span><small>${r.label}</small></div>`).join('')}</div>`;
}
/** The price ladder: min, p10, p25, median, p75, p90, max on one scale (log, since ranges are wide). */
function ladder(p) {
  const lo = Math.max(1, p.min), hi = Math.max(lo * 1.01, p.max);
  const x = (v) => ((Math.log(Math.max(v, lo)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * 100;
  const marks = [['Cheapest', p.min], ['10%', p.p10], ['25%', p.p25], ['Median', p.median], ['75%', p.p75], ['90%', p.p90], ['Dearest', p.max]];
  return `<div class="rx-ladder">
    <div class="rx-ladder__track">
      <i class="rx-ladder__whisker" style="left:${x(p.p10)}%;width:${x(p.p90) - x(p.p10)}%"></i>
      <i class="rx-ladder__box" style="left:${x(p.p25)}%;width:${x(p.p75) - x(p.p25)}%"></i>
      <i class="rx-ladder__mid" style="left:${x(p.median)}%"></i>
    </div>
    <div class="rx-ladder__marks">${marks.map(([l, v]) => `<div><span>${l}</span><b>${money(v)}</b></div>`).join('')}</div>
    <p class="rx-note">Half of all products sit between ${money(p.p25)} and ${money(p.p75)}. Scale is logarithmic.</p>
  </div>`;
}
function section(id, title, kicker, body) {
  return `<section class="rx-sec" id="rx-${id}" aria-labelledby="rx-${id}-h"><header class="rx-sec__h"><h3 id="rx-${id}-h">${title}</h3><span>${kicker}</span></header>${body}</section>`;
}

/* ---------- the report ---------- */
function render(r) {
  setCurrency(r.store.currency);
  const host = r.store.host.replace(/^www\./, '');
  const storeUrl = safeUrl(r.store.url) || `https://${r.store.host}`;
  const fetched = new Date(r.fetchedAt);
  const when = fetched.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const shareUrl = `${location.origin}/rival/?u=${encodeURIComponent(host)}`;
  const c = r.counts, p = r.price, d = r.discount, L = r.launches, m = r.method;
  const what = c.basis === 'single' ? 'single products' : 'products';
  const nav = [['overview', 'Overview'], ['pricing', 'Pricing'], ['discounts', 'Discounts'], ['range', 'Range'],
    ...(L ? [['launches', 'Launches']] : []), ['stock', 'Stock'], ['listings', 'Listings'], ['method', 'Method']];

  /* overview */
  const mix = [c.singles != null ? `${num(c.singles)} single` : '', c.bundles ? `${num(c.bundles)} bundles` : ''].filter(Boolean).join(' · ');
  const log = [
    ['robots.txt', 'checked · allowed'],
    [m.platform === 'Shopify' ? 'products.json' : 'store api', `${num(m.pages)} page${m.pages === 1 ? '' : 's'} · ${num(m.kilobytes)} KB`],
    ['parsed', `${num(c.products + (c.freebies || 0))} products · ${num(c.variants)} SKUs`],
    ...(c.freebies ? [['dropped', `${num(c.freebies)} free gift${c.freebies === 1 ? '' : 's'}`]] : []),
    ...(c.bundles ? [['split out', `${num(c.bundles)} bundles and kits`]] : []),
    ['priced', `${num(c.discountBase ?? c.products)} ${what} · main size`],
    ['on sale > 10%', `${num(c.onSale)}${c.onSale ? ` · typically ${pct(d.saleMedian)}` : ''}`],
    ['small ≤ 10%', `${num(c.smallMarkdowns ?? 0)}${c.smallMarkdowns ? ` · ${smallRange(d)}` : ''}`],
    ['homepage', r.promos.homepageRead ? `${num(r.promos.codes.length)} code${r.promos.codes.length === 1 ? '' : 's'} · ${num(r.promos.offers.length)} offer${r.promos.offers.length === 1 ? '' : 's'}` : 'not read'],
    ...(r.verify ? [['price check', `${num(r.verify.matched)} of ${num(r.verify.checked)} pages match`]] : []),
    ...(r.bundles.checked ? [['bundles', `${num(r.bundles.checked)} checked vs items`]] : []),
    ['done', `${m.seconds} s · ${num(m.requests)} requests`],
  ];
  const heads = (r.claims || []).filter((k) => ['markdowns', 'codes', 'offers'].includes(k.k));
  const rest = (r.claims || []).filter((k) => !['markdowns', 'codes', 'offers'].includes(k.k));
  const overview = `
    <div class="rx-headline" aria-label="Headline">${claimList(heads)}</div>
    <div class="rx-top">
      <div class="rx-kpis">
        ${stat('Products', `${num(c.products)}${r.truncated ? '+' : ''}`, mix || `${num(c.types)} categories`)}
        ${stat('SKUs', num(c.variants), `${p.multiVariant}% come in options`, '', p.multiVariant)}
        ${stat('On sale · over 10% off', `${num(c.onSale)} of ${num(c.discountBase ?? c.products)}`, c.onSale ? `${what} · typically ${pct(d.saleMedian)} off` : `${what} · none right now`, c.onSale ? 'is-hot' : '', d.share)}
        ${stat('Small markdowns · up to 10%', num(c.smallMarkdowns ?? 0), c.smallMarkdowns ? `${smallRange(d)} under the crossed-out price` : 'none', '', d.smallShare)}
        ${stat('Median price', money(p.median), c.basis === 'single' ? 'single products' : `average ${money(p.mean)}`)}
        ${stat('Core range', `${money(p.p10)}–${money(p.p90)}`, p.coreCount != null ? `${num(p.coreCount)} of ${num(p.coreBase)} ${what} sit here` : '80% sit here')}
        ${stat('New, 30 days', L ? num(L.last30) : '–', L ? `${L.perMonth} a month` : 'no dates published')}
        ${stat('SKUs in stock', pct(r.stock.variantRate), `${num(c.fullyOut)} fully sold out`, '', r.stock.variantRate)}
      </div>
      <ol class="rx-log" aria-label="What was read">${log.map(([k, v], i) => `<li style="--i:${i}"><span>${esc(k)}</span><b>${v}</b></li>`).join('')}</ol>
    </div>
    ${productMap(r)}
    <div class="rx-cols rx-cols--wide">
      <div class="rx-insights"><b>What stands out</b>${claimList(rest)}</div>
      <div class="rx-quote"><b>Safe to quote</b><p>Only what we saw on their pages or read from their catalogue. Leave advertised codes and unknowns out of messages to prospects.</p>
        <ul>${(r.quote || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <button class="btn btn--quiet" type="button" data-copyquote><svg class="ic"><use href="#i-copy"/></svg>Copy these lines</button></div>
    </div>`;

  /* pricing */
  const pricing = `
    ${ladder(p)}
    <div class="rx-cols">
      <div><h4>Products per price band <small>and how much of each band is on sale</small></h4>
        ${hbars(r.bands.map((b) => ({ label: bandLabel(b), value: b.count, note: b.count ? `${b.onSale}% on sale${b.small ? ` · ${b.small} small markdown${b.small === 1 ? '' : 's'}` : ''}` : '' })))}</div>
      <div><h4>How prices end <small>share of products</small></h4>
        ${hbars(r.endings.map((e) => ({ label: esc(e.label), value: e.share })), { fmt: pct, max: 100 })}</div>
    </div>
    <div class="rx-cols">
      <div><h4>Most used price points</h4>
        <div class="rx-points">${r.points.map((x) => `<span><b>${money(x.price)}</b><small>${num(x.count)} products · ${pct(x.share)}</small></span>`).join('')}</div></div>
      <div><h4>Options and variants</h4>
        <div class="rx-mini">
          ${stat('Products with options', pct(p.multiVariant))}
          ${stat('Price spread within a product', p.variantSpread ? `${p.variantSpread}×` : '–', 'dearest option vs cheapest, median')}
          ${stat('SKUs per product', (c.variants / c.products).toFixed(1))}
        </div></div>
    </div>`;

  /* discounts */
  const discounts = `
    <div class="rx-mini rx-mini--5">
      ${stat('On sale · over 10% off', `${num(c.onSale)} of ${num(c.discountBase ?? c.products)}`, c.onSale ? `typically ${pct(d.saleMedian)} off` : 'none right now', '', d.share)}
      ${stat('Small markdowns · up to 10%', num(c.smallMarkdowns ?? 0), c.smallMarkdowns ? smallRange(d) : 'none', '', d.smallShare)}
      ${stat('Any crossed-out price', pct(d.markedShare ?? d.share), `${num(c.markedDown ?? c.onSale)} ${what} · main size`, '', d.markedShare ?? d.share)}
      ${stat('Typical saving', money(d.medianSaving), 'per discounted product')}
      ${stat('Deepest', pct(d.max), `sizes with a crossed-out price: ${pct(d.variantShare)}`)}
    </div>
    <div class="rx-cols">
      <div><h4>How deep the markdowns go <small>products by % off · over 10% counts as a sale</small></h4>
        ${vbars(d.bins.map((b) => ({ label: b.to == null ? `${b.from}%+` : `${b.from}–${b.to}%`, value: b.count })), { hot: (b) => b.label.startsWith('50') })}</div>
      <div><h4>Deepest discounts <small>main size, price now vs crossed-out price</small></h4>${items(r.deepest.slice(0, 6), 'deep', 'Nothing is marked down right now.')}</div>
    </div>
    ${d.standing ? `<p class="rx-flag">Almost everything carries the same crossed-out price. That usually means a standing list price, not a time-limited sale.</p>` : ''}
    ${d.withheld ? `<p class="rx-flag">Prices on ${num(r.verify.checked - r.verify.matched)} of ${num(r.verify.checked)} product pages differ from the catalogue feed, so the markdown figures above are withheld.</p>` : ''}
    ${bundleTable(r)}
    ${packTable(r)}
    <div><h4>Sales by price band <small>share over 10% off</small></h4>
      ${hbars(r.bands.map((b) => ({ label: bandLabel(b), value: b.onSale, note: [b.medianDiscount ? `typically ${pct(b.medianDiscount)} off` : '', b.small ? `${b.small} small markdown${b.small === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || 'no markdowns' })), { fmt: pct, max: 100 })}</div>`;

  /* range */
  const range = `
    <div class="tbl-wrap"><table class="rx-table">
      <thead><tr><th>Category</th><th class="n">Products</th><th class="n">Median price</th><th>On sale</th><th class="n">Typical off</th><th>In stock</th>${L ? '<th class="n">New, 90 days</th>' : ''}</tr></thead>
      <tbody>${r.types.map((t) => `<tr><td>${esc(t.type)}<small>${pct(t.share)} of range</small></td><td class="n">${num(t.count)}</td><td class="n">${money(t.medianPrice)}</td>
        <td><span class="rx-cell"><i style="width:${t.onSale}%"></i></span>${pct(t.onSale)}</td><td class="n">${t.medianDiscount ? pct(t.medianDiscount) : '–'}</td>
        <td><span class="rx-cell rx-cell--ok"><i style="width:${t.inStock}%"></i></span>${pct(t.inStock)}</td>${L ? `<td class="n">${num(t.new90)}</td>` : ''}</tr>`).join('')}</tbody>
    </table></div>
    <div class="rx-cols">
      <div><h4>Bundles and sets vs single products</h4>
        <div class="rx-compare">
          <div><span>Bundles and kits</span><b>${num(r.bundles.count)}</b><small>${pct(r.bundles.share)} of range · median ${money(r.bundles.medianPrice)} · typically ${pct(r.bundles.saleDepth)} below their crossed-out price</small></div>
          <div><span>Single products</span><b>${num(c.singles ?? c.products - r.bundles.count)}</b><small>median ${money(r.bundles.singleMedianPrice)} · typically ${pct(r.bundles.singleSaleDepth)} off when marked down</small></div>
        </div></div>
      <div><h4>Brands in the store</h4>${r.vendors.length ? hbars(r.vendors.map((v) => ({ label: esc(v.label), value: v.count }))) : '<p class="rw-empty">Not published.</p>'}
        ${r.options.length ? `<h4 style="margin-top:22px">What shoppers choose between</h4><div class="rw-types">${r.options.map((o) => `<span>${esc(o.label)}<b>${pct(o.share)}</b></span>`).join('')}</div>` : ''}</div>
    </div>
    ${r.tags.length ? `<div><h4>Most used tags <small>how the store labels its own products</small></h4><div class="rw-types rx-tags">${r.tags.map((t) => `<span>${esc(t.label)}<b>${num(t.count)}</b></span>`).join('')}</div></div>` : ''}`;

  /* launches */
  const launches = L ? `
    <div class="rx-mini rx-mini--5">
      ${stat('Last 30 days', num(L.last30), 'new products')}
      ${stat('Last 90 days', num(L.last90))}
      ${stat('Last 12 months', num(L.last365), `${L.perMonth} a month`)}
      ${stat('Latest launch', daysAgo(L.lastLaunch), dateShort(L.lastLaunch))}
      ${stat('Catalogue since', L.oldest ? new Date(L.oldest).getFullYear() : '–', 'oldest product still listed')}
    </div>
    <div class="rx-cols">
      <div><h4>Products added per month <small>last 12 months</small></h4>
        ${vbars(L.months.map((m) => ({ label: MONTHS[Number(m.key.slice(5, 7)) - 1], value: m.count })), { hot: (_, i) => i === L.months.length - 1 })}</div>
      <div><h4>Newest products</h4>${items(r.newest.slice(0, 6), 'new', '')}</div>
    </div>` : '';

  /* stock */
  const st = r.stock;
  const stock = `
    <div class="rx-mini rx-mini--4">
      ${stat('Products available', pct(st.productRate), `${num(c.available)} of ${num(c.products)}`)}
      ${stat('SKUs available', pct(st.variantRate), `${num(c.variantsAvailable)} of ${num(c.variants)}`)}
      ${stat('Fully sold out', num(st.fullyOut), 'every option unavailable', st.fullyOut ? 'is-hot' : '')}
      ${stat('Partly sold out', num(st.partlyOut), 'some options unavailable')}
    </div>
    <div class="rx-cols">
      <div><h4>Stock by category <small>products available</small></h4>
        ${hbars(r.types.slice(0, 8).map((t) => ({ label: esc(t.type), value: t.inStock })), { fmt: pct, max: 100 })}</div>
      <div><h4>Sold out right now <small>your opening</small></h4>${items(r.outOfStock.slice(0, 6), 'oos', 'Everything is in stock.')}</div>
    </div>`;

  /* listings */
  const li = r.listing;
  const listings = `
    <div class="rx-mini rx-mini--4">
      ${stat('Photos per product', li.avgImages, `median ${li.medianImages}`)}
      ${stat('One photo or none', pct(li.oneOrNoImage), 'of products')}
      ${stat('Six photos or more', pct(li.sixPlusImages), 'of products')}
      ${stat('Brands', num(c.vendors), 'in this store')}
    </div>
    <div class="rx-cols">
      <div><h4>Their most expensive products</h4>${items(r.priciest, 'plain', '')}</div>
      <div><h4>Most options per product</h4>${r.mostVariants.length ? `<div class="rw-items">${r.mostVariants.map((x) => itemRow({ ...x, title: x.title }, 'plain').replace('</div><div><span class="rw-price">', `<small>${num(x.variants)} options</small></div><div><span class="rw-price">`)).join('')}</div>` : '<p class="rw-empty">No products with options.</p>'}</div>
    </div>`;

  /* method */
  const method = `
    <div class="rx-method">
      <dl>
        <div><dt>Source</dt><dd>${esc(m.platform)} public catalogue: <code>${esc(m.source)}</code></dd></div>
        <div><dt>Read</dt><dd>${num(m.requests)} requests, ${num(m.pages)} catalogue page${m.pages === 1 ? '' : 's'}, ${num(m.kilobytes)} KB, in ${m.seconds} s</dd></div>
        <div><dt>Products analysed</dt><dd>${num(c.products)} products (${num(c.singles ?? c.products)} single, ${num(c.bundles ?? 0)} bundles and kits), ${num(c.variants)} SKUs${c.freebies ? `; ${num(c.freebies)} free gift${c.freebies === 1 ? '' : 's'} left out` : ''}${r.truncated ? ' (first part of a very large catalogue)' : ''}</dd></div>
        <div><dt>Homepage</dt><dd>${r.promos.homepageRead ? `Read for codes and offers: ${num(r.promos.codes.length)} code${r.promos.codes.length === 1 ? '' : 's'}, ${num(r.promos.offers.length)} other offer${r.promos.offers.length === 1 ? '' : 's'}${r.store.homepageTitle ? ` · page title “${esc(r.store.homepageTitle)}”` : ''}` : esc(m.homepage || 'not read')}</dd></div>
        <div><dt>Product pages</dt><dd>${r.verify ? `${num(r.verify.checked)} checked against the feed, ${num(r.verify.matched)} match${r.verify.mismatches && r.verify.mismatches.length ? `; differs: ${r.verify.mismatches.map((x) => esc(x.title)).join(', ')}` : ''}` : 'not checked for this platform'}</dd></div>
        <div><dt>Classified</dt><dd>${num(c.singles ?? 0)} single, ${num(c.bundles ?? 0)} bundles (${num(r.bundles.checked || 0)} with identified items), ${num(c.freebies || 0)} free gifts${c.addons ? `, ${num(c.addons)} checkout add-ons` : ''}</dd></div>
        <div><dt>Not knowable from outside</dt><dd>Whether a code works at checkout, sales volumes, exact stock levels, and codes shown only on other pages or in emails.</dd></div>
        <div><dt>robots.txt</dt><dd>Checked and followed: access allowed</dd></div>
        <div><dt>Read at</dt><dd>${fetched.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
      </dl>
      <p class="rx-note">Everything above comes from what the store publishes to any visitor: prices, original prices, stock flags, categories, tags, options and dates. No logins, no estimates. Discounts are read on each product's main size, the one its page opens on, and compared on the exact figure. More than 10% off counts as a sale; up to 10% is a small markdown (a half-point of slack keeps a 10% cut that lands on a price like 1,079 in the small tier). Bundles and kits are counted apart. Where we can identify the items inside (from the bundle's title or description), the saving is measured against those items' current prices, not the crossed-out figure the store typed in. Codes and offers come from the homepage's visible text and are never tested at checkout. A crossed-out price can also be a standing list price; one reading can't tell that from a time-limited sale, which is what daily tracking is for. Discounts above 85% are counted but kept out of the "deepest" list, since they are usually data slips in the store.</p>
    </div>`;

  result.innerHTML = `
    <article class="rw-card rx" aria-label="${esc(r.store.name)}, full catalogue report">
      <div class="rw-card__top">
        <div class="rw-store"><b>${esc(r.store.name)}</b><a href="${esc(storeUrl)}" target="_blank" rel="noopener nofollow">${esc(host)} · ${esc(r.store.platform)} <svg class="ic"><use href="#i-ext"/></svg></a></div>
        <span class="rw-live"><i aria-hidden="true"></i>Live public data · read at ${when} · ${num(c.products)} products, ${num(c.variants)} SKUs analysed${r.verify && r.verify.checked ? ` · ${num(r.verify.matched)} of ${num(r.verify.checked)} product pages match` : ''}</span>
      </div>
      ${tape(r)}
      <nav class="rx-nav" aria-label="Report sections">${nav.map(([id, l]) => `<a href="#rx-${id}">${l}</a>`).join('')}</nav>
      ${section('overview', 'Overview', 'the store at a glance', overview)}
      ${section('pricing', 'Pricing', 'where their prices sit and how they set them', pricing)}
      ${section('discounts', 'Discounts', 'how much is marked down, and how deep', discounts)}
      ${section('range', 'Range', 'what they sell and how it is organised', range)}
      ${L ? section('launches', 'Launches', 'how fast the range is growing', launches) : ''}
      ${section('stock', 'Stock', 'what they have, and what they have run out of', stock)}
      ${section('listings', 'Listings', 'how they present products', listings)}
      ${section('method', 'Method', 'exactly what we read', method)}
      <div class="rw-card__foot">
        <p><b>This is one moment.</b> Want to know what ${esc(r.store.name)} changes tomorrow? We'll track it for 14 days, free, and send you what moved each morning.</p>
        <div class="rw-card__ctas">${contactLinks(`Please track ${host} for me for 14 days`, { large: false })}
          <button class="btn btn--quiet" type="button" data-copy="${esc(shareUrl)}"><svg class="ic"><use href="#i-copy"/></svg>Copy link</button></div>
      </div>
    </article>`;
  result.hidden = false;
  countUp(result);
  wireMap(result, r);
  const cq = result.querySelector('[data-copyquote]');
  cq?.addEventListener('click', async () => {
    const text = (r.quote || []).join('\n');
    try { await navigator.clipboard.writeText(text); cq.lastChild.textContent = 'Copied'; } catch { cq.lastChild.textContent = 'Select the lines above to copy'; }
  });
  const copy = result.querySelector('[data-copy]');
  copy?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copy.dataset.copy); copy.lastChild.textContent = 'Link copied'; }
    catch { copy.lastChild.textContent = copy.dataset.copy; }
  });
  // section links scroll inside the page without changing the shareable URL
  result.querySelectorAll('.rx-nav a').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }));
}

/* ---------- the lookup ---------- */
let busy = false;
async function lookup(value, { push = true } = {}) {
  const site = String(value || '').trim();
  if (!site) { note('Type a website first', 'For example the address you would type to visit your competitor’s shop.'); input.focus(); return; }
  if (busy) return;
  busy = true; go.disabled = true; result.hidden = true;
  showSteps();
  if (push) history.replaceState(null, '', `/rival/?u=${encodeURIComponent(site)}`);
  const hp = form.elements.website.value;
  let body = null, failed = false;
  try {
    // v= changes whenever the response shape changes, so cached answers from an older version are never reused
    const res = await fetch(`/api/rival?v=6&u=${encodeURIComponent(site)}&hp=${encodeURIComponent(hp)}`, { headers: { accept: 'application/json' } });
    body = await res.json().catch(() => null);
    failed = !res.ok;
  } catch { failed = true; }
  stopSteps(); busy = false; go.disabled = false;
  const host = site.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!body) return note('We couldn’t finish that lookup', 'Check your connection and try again.', { bad: true });
  if (failed || body.ok === false) return note('That didn’t work', body.message || 'Try again in a moment.', { bad: true, host: body.code === 'input' || body.code === 'blocked' ? '' : host });
  if (!body.supported) {
    const title = body.reason === 'robots' ? 'This store opts out' : body.reason === 'empty' ? 'Nothing to read here' : body.reason === 'slow' ? 'That store is slow to answer' : body.reason === 'refused' ? 'That store turned us away' : 'We can’t read this one instantly';
    const extra = body.reason === 'robots' ? '' : ' Send it to us and we’ll build a tracker for it by hand.';
    note(title, body.message + extra, { host: body.reason === 'robots' ? '' : body.host || host });
    if (body.reason === 'refused') {
      const wait = body.retryAfter;
      const when = wait == null ? 'in a few minutes' : wait < 90 ? 'in a minute' : `in about ${Math.ceil(wait / 60)} minutes`;
      const box = document.createElement('p');
      box.className = 'rw-suggest';
      box.innerHTML = `Stores sometimes turn readers away for a while when they’re busy. Try again ${esc(when)}. <button type="button" class="btn btn--quiet">Try again</button>`;
      box.querySelector('button').addEventListener('click', () => lookup(site, { push: false }));
      status.querySelector('.rw-note')?.append(box);
    }
    if (body.suggestion) {
      const sg = body.suggestion;
      const box = document.createElement('p');
      box.className = 'rw-suggest';
      box.innerHTML = `Did you mean <button type="button" class="btn btn--quiet">${esc(sg.host)}</button>${sg.name ? ` (${esc(sg.name)})` : ''}? That is a different address, so check it is the business you meant.`;
      box.querySelector('button').addEventListener('click', () => { input.value = sg.host; lookup(sg.host); });
      status.querySelector('.rw-note')?.append(box);
    }
    return;
  }
  status.innerHTML = '';
  render(body);
  result.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
}

form.addEventListener('submit', (e) => { e.preventDefault(); lookup(input.value); });

const start = new URLSearchParams(location.search).get('u');
if (start) { input.value = start; lookup(start, { push: false }); }

$('[data-contact]').innerHTML = contactLinks('Hi Flittle, I’d like the free 14-day tracker for ');
const year = $('[data-year]'); if (year) year.textContent = new Date().getFullYear();
