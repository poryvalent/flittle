// A client's market board: the app. Everything is drawn from the board that tools/board-snapshot.mjs
// rewrites on every read of the stores; the page picks up a new read on its own. The board is
// private: it arrives sealed and is opened here with the client's password (see /dashboard/vault.js),
// so this file, like the page around it, says nothing about any client.
// Views: overview, prices, changes, sales, alerts, sources (one per #/route). What the reader
// changes on the page (rules, what-if prices, dismissed alerts) stays in this browser.
// Text that comes from the stores (titles, links, offer lines) is escaped before it reaches the page.

import { fetchSealed, keyFrom, open, remember, recall, forget } from '/dashboard/vault.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.toString() : null; } catch { return null; } };
const DAY = 864e5, IST = 'Asia/Kolkata';
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const money = (v) => (v == null ? '–' : inr.format(v));
const count = (n) => Number(n).toLocaleString('en-IN');
const signed = (v) => { const r = Math.round(v); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r)}%`; };
const fDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: IST });
const fLong = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: IST });
const fTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST });
const fKey = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: IST });
// the calendar day in India, as a day number, and how far through that day a moment is
const dayNo = (ms) => { const [y, m, d] = fKey.format(ms).split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / DAY); };
const dayFrac = (ms) => (((ms + 5.5 * 36e5) % DAY) + DAY) % DAY / DAY;
const plural = (n, one, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const word = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] || String(n);
const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
// marketplace-style titles ("Tri-Ply Ceramic Fry Pan - 22cm, Ceramic Coating, 100% Toxin-Free, …") stop at the first comma
const nice = (t) => { const s = String(t || ''), head = s.split(/,\s/)[0]; return s.length > 56 && head.length >= 16 ? head : s; };
// a homepage line without its emoji and trailing arrow
const tidy = (t) => String(t || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s*[→›»]+\s*$/, '').replace(/\s+/g, ' ').trim();
const link = (url, text) => { const u = safeUrl(url); return u ? `<a class="ext" href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(nice(text))}</a>` : esc(nice(text)); };
const img = (src, size = 40) => { const u = src && safeUrl(src); return u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="${size}" height="${size}">` : `<span class="noimg" style="width:${size}px;height:${size}px"></span>`; };
// which board: the address is /board/<id>, an id that names no one
// which board: the address is /demo/<id>
const BOARD = (location.pathname.match(/^\/demo\/([a-z0-9][a-z0-9-]{0,39})\/?$/) || [])[1] || '';
// what the reader changes on the page is kept per board, in this browser only
const mem = {
  get(k, d) { try { const v = localStorage.getItem(`${k}:${BOARD}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`${k}:${BOARD}`, JSON.stringify(v)); } catch { /* a private window keeps nothing */ } },
};

const CAT = { 'Fry pans': 'fry pan', 'Kadai & woks': 'kadai', Tawa: 'tawa', 'Dutch ovens & pots': 'pot', 'Sauce & tadka pans': 'sauce pan', 'Appe & paniyaram': 'appe pan', 'Grill pans': 'grill pan', 'Pressure cookers': 'pressure cooker', Sets: 'set' };
const MAT = { Ceramic: 'ceramic', 'Enamel cast iron': 'enamel', 'Cast iron': 'cast iron', 'Stainless steel': 'steel', 'Iron & carbon steel': 'iron', 'Mixed materials': 'mixed' };

/* ---------------------------------------------------------------- state */
const VIEWS = ['overview', 'prices', 'changes', 'sales', 'alerts', 'sources'];
const ui = { view: 'overview', focus: null, tab: 'pans', mode: 'table', strict: false, sort: 'range', open: new Set(), types: 'all', mine: true, movesShown: 25, opensAll: false, sim: {} };
// alert rules: checked against every read; switched and tuned on the Alerts view, kept in this browser
const RULES = [
  { key: 'launch', label: 'A rival launches a pan or set like yours' },
  { key: 'price', label: 'A rival changes the price of a product you are compared with', min: 3, minLabel: 'by at least' },
  { key: 'undercut', label: 'A rival sells the same thing, like for like, for less than you', min: 20, minLabel: 'by more than' },
  { key: 'stock', label: 'A product you are compared with sells out or comes back' },
  { key: 'offer', label: 'A new code or offer appears on a rival homepage' },
  { key: 'strike', label: 'A crossed-out price changes while the selling price stays put' },
];
const saved = mem.get('flittle-board-rules', {});
const rules = Object.fromEntries(RULES.map((r) => [r.key, { on: saved[r.key] ? saved[r.key].on !== false : true, min: saved[r.key] && Number.isFinite(saved[r.key].min) ? saved[r.key].min : r.min }]));
const dismissed = new Set(mem.get('flittle-board-done', []));
// when this browser last had the board open: changes newer than that are marked new
const lastSeen = Number(mem.get('flittle-board-seen', 0)) || null;
let D, now, anchor, rivals, byHost, lineById, all, gapBefore;
const SLOTS = [['var(--r1)', 'circle'], ['var(--r2)', 'square'], ['var(--r3)', 'diamond'], ['var(--r4)', 'triangle']];

function adopt(data) {
  D = data; now = Date.parse(D.generatedAt);
  // a complete read that came long after the one before it: what it found happened some time in between
  gapBefore = new Map();
  const reads = (D.readLog || []).filter((r) => r.ok).map((r) => Date.parse(r.t)), lim = (D.every || 30) * 60e3 * 2.5;
  for (let i = 1; i < reads.length; i++) if (reads[i] - reads[i - 1] > lim) gapBefore.set(reads[i], reads[i - 1]);
  let k = 0;
  const brands = D.brands.map((b) => (b.anchor ? { ...b, c: 'var(--me)', shape: 'bar' } : { ...b, c: SLOTS[k % 4][0], shape: SLOTS[k++ % 4][1] }));
  anchor = brands.find((b) => b.anchor); rivals = brands.filter((b) => !b.anchor);
  byHost = Object.fromEntries(brands.map((b) => [b.host, b]));
  all = [...D.lines, ...D.sets];
  lineById = Object.fromEntries(all.map((l) => [l.id, l]));
}
// a what-if price replaces the live one everywhere on the Prices view, and nowhere else
const P = (l) => ui.sim[l.id] ?? l.price;
const gapOf = (l, c) => ((c.price - P(l)) / P(l)) * 100;
// like for like: the same material, the same size (within half a size step) and no difference in lid.
// The headline figures and the undercut alert use only these; a pan that merely shares a material does not count.
const likeFor = (c) => !!c && c.same.material && c.same.size === 'same' && c.same.lid !== 'differs';
const compsOf = (l, strict = ui.strict) => rivals.map((r) => ({ r, c: l.comps[r.host] })).filter((m) => m.c && (!strict || m.c.same.material)).map((m) => ({ ...m, gap: gapOf(l, m.c) }));

/* ---------------------------------------------------------------- marks: each rival has a hue and a shape */
function shape(kind, r) {
  if (kind === 'circle') return `<circle r="${r}"/>`;
  if (kind === 'square') return `<rect x="${-r * 0.88}" y="${-r * 0.88}" width="${r * 1.76}" height="${r * 1.76}" rx="1.2"/>`;
  if (kind === 'diamond') return `<path d="M0 ${-r * 1.18}L${r * 1.18} 0 0 ${r * 1.18} ${-r * 1.18} 0Z"/>`;
  if (kind === 'triangle') return `<path d="M0 ${-r * 1.12}L${r * 1.1} ${r * 0.86} ${-r * 1.1} ${r * 0.86}Z"/>`;
  return `<rect x="-1.5" y="${-r * 1.15}" width="3" height="${r * 2.3}" rx="1.5"/>`;
}
// filled: the same thing as yours. hollow: it differs in material, size or lid. struck: sold out.
// ring: a band of the ground colour around the mark, so marks that touch stay separate.
function glyph(b, { size = 10, hollow = false, struck = false, ring = false } = {}) {
  const r = 5.2;
  return `<svg class="gl" width="${size}" height="${size}" viewBox="-8 -8 16 16" aria-hidden="true" style="--c:${b.c}">${ring ? `<g class="gl-ring">${shape(b.shape, r)}</g>` : ''}<g class="${hollow ? 'is-hollow' : ''}">${shape(b.shape, r)}</g>${struck ? '<path class="gl-x" d="M-7 7 7-7"/>' : ''}</svg>`;
}
const who = (b) => `<span class="who">${glyph(b)}<span>${esc(b.name)}</span></span>`;
const lineShort = (l) => (l.size ? `${l.size} ${l.name.replace(/^ceramic\s+/i, '').toLowerCase()}${l.lid === 'without' ? ' without lid' : ''}` : l.name);
const lineSpec = (l) => (l.pieces ? `${l.pieces} pans${l.key ? `: ${l.key.toLowerCase()}` : ''}` : [l.size, l.lid === 'with' ? 'with lid' : l.lid === 'without' ? 'without lid' : null].filter(Boolean).join(' · '));

/* ---------------------------------------------------------------- tooltip */
const tip = $('[data-tipbox]');
let tips = [], pinned = null;
const tipFor = (html) => tips.push(html) - 1;
function showTip(el, pin) {
  tip.innerHTML = tips[Number(el.dataset.tip)] || ''; tip.hidden = false; pinned = pin ? el : null;
  tip.classList.toggle('is-pinned', !!pin);
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${r.top - h - 10 > 8 ? r.top - h - 10 : r.bottom + 10}px`;
}
const hideTip = () => { tip.hidden = true; pinned = null; };
document.addEventListener('pointerover', (e) => { if (pinned || e.pointerType === 'touch') return; const el = e.target.closest('[data-tip]'); if (el) showTip(el, false); else tip.hidden = true; });
addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, { passive: true, capture: true });

/* ---------------------------------------------------------------- CSV */
function download(name, rows) {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob([`\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = () => fKey.format(now);

/* ---------------------------------------------------------------- shell: status, rivals, badges */
function renderShell() {
  $('[data-client]').textContent = D.client; $('[data-mark]').textContent = D.client.slice(0, 1);
  document.title = `${D.client} market board · Flittle`;
  const c = D.contact || {}, to = c.url && safeUrl(c.url);
  if (to) { $('[data-contact]').href = to; $('[data-contact]').textContent = `message ${c.name || 'us'}`; }
  $('[data-contact-wrap]').hidden = !to;
  if (c.name) $('[data-contact-name]').textContent = c.name;
  $('[data-focus]').innerHTML = rivals.map((r) => `<button type="button" aria-pressed="${ui.focus === r.host}" data-focus-h="${esc(r.host)}">${glyph(r)}<span>${esc(r.name)}</span><small class="num">${count(r.counts.products)}</small></button>`).join('');
  renderStatus(); renderBadges();
}
function renderStatus() {
  const age = Date.now() - now, mins = Math.round(age / 60e3), every = D.every;
  const stale = every ? age > every * 60e3 * 1.7 : age > 6 * 36e5;
  const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : mins < 36 * 60 ? `${Math.round(mins / 60)} h ago` : fDay.format(now);
  $('[data-status-mini]').innerHTML = `<i class="dot${stale ? ' is-stale' : ''}"></i><span>${stale ? 'Last read' : 'Read'} <b class="num">${fTime.format(now)}</b></span>`;
  $('[data-status]').innerHTML = `<i class="dot${stale ? ' is-stale' : ''}"></i><span>${stale ? 'Last read' : 'Read'} <b class="num">${fTime.format(now)}</b> IST<small>${ago}${stale ? ' · reads paused' : !every ? '' : Date.now() > now + every * 60e3 ? ' · next read due now' : ` · next ${fTime.format(now + every * 60e3)}`}</small></span>`;
}
function renderBadges() {
  const fresh = lastSeen ? buildMoves(false).filter((m) => m.t > lastSeen).length : 0, open = buildAlerts().filter((a) => !dismissed.has(a.id)).length;
  for (const [key, n] of [['changes', fresh], ['alerts', open]]) { const b = $(`[data-badge="${key}"]`); b.hidden = !n; b.textContent = n; }
}

/* ---------------------------------------------------------------- launches grouped by brand and day */
function launchGroups() {
  const map = new Map();
  for (const l of D.launches) {
    const t = Date.parse(l.t); if (now - t > 30 * DAY) continue;
    const key = `${l.host}|${dayNo(t)}`;
    if (!map.has(key)) map.set(key, { host: l.host, day: dayNo(t), t, items: [] });
    const g = map.get(key); g.items.push(l); g.t = Math.max(g.t, t);
  }
  return [...map.values()];
}
// "16cm … - Mettle Series", "24cm … - Mettle Series": the name every title ends with
function seriesName(titles) {
  if (titles.length < 2) return null;
  const tails = titles.map((t) => t.split(/\s+[-–—]\s+/).pop().trim());
  return tails.every((x) => x === tails[0]) && tails[0] !== titles[0] && tails[0].length < 40 ? tails[0] : null;
}
function launchText(items) {
  const n = items.length, name = seriesName(items.map((i) => i.title));
  const mats = [...new Set(items.map((i) => i.material).filter(Boolean))], mat = mats.length === 1 ? `${mats[0].toLowerCase()} ` : '';
  const noun = items.every((i) => i.kind === 'bundle') ? ['set', 'sets'] : items.every((i) => i.kind === 'single' && i.range) ? ['pan', 'pans'] : ['product', 'products'];
  const prices = items.map((i) => i.price), lo = Math.min(...prices), hi = Math.max(...prices);
  const range = lo === hi ? money(lo) : `${money(lo)} to ${money(hi)}`;
  if (name) return `Launched the <b>${esc(name)}</b>: ${plural(n, mat + noun[0], mat + noun[1])}, ${range}`;
  if (n === 1) return `Launched ${link(items[0].url, items[0].title)} at ${money(lo)}`;
  return `Launched ${plural(n, mat + noun[0], mat + noun[1])}, ${range}`;
}
// a new pan set beside your line of the same size; and how soon the board had it
function launchNotes(items) {
  const pairs = items.flatMap((i) => (i.vs || []).map((v) => ({ i, v, l: lineById[v.line] }))).filter((p) => p.l)
    .sort((a, z) => (z.l.bestseller ? 1 : 0) - (a.l.bestseller ? 1 : 0)).filter((p, k, arr) => arr.findIndex((q) => q.l.id === p.l.id) === k).slice(0, 3);
  let html = pairs.length ? `<p class="mv__vs">${pairs.map((p) => `Its ${esc(p.v.size)} ${CAT[p.i.category] || 'pan'} is <b>${money(p.v.price)}</b>; ${p.v.same === false ? `your ${esc(p.l.size)}` : 'yours'} is <b>${money(p.l.price)}</b>`).join('. ')}.</p>` : '';
  const caught = items.filter((i) => i.seen);
  if (caught.length) {
    const at = Math.max(...caught.map((i) => Date.parse(i.seen))), lag = Math.max(1, Math.ceil((at - Math.min(...caught.map((i) => Date.parse(i.t)))) / 60e3));
    html += `<p class="mv__seen"><i></i>Picked up at ${fTime.format(at)}, within ${lag < 90 ? plural(lag, 'minute') : plural(Math.ceil(lag / 60), 'hour')} of going live.</p>`;
  }
  return html;
}

/* ---------------------------------------------------------------- changes: one dated list of everything that moved */
const EVENT = {
  price: (e) => `${e.to < e.from ? 'Cut' : 'Raised'} ${link(e.url, e.title)} from <b>${money(e.from)}</b> to <b>${money(e.to)}</b> (${signed(e.pct)})${e.of > 1 ? `, on ${e.sizes === e.of ? 'every size' : plural(e.sizes, 'size')}` : ''}`,
  strike: (e) => `${e.to == null ? 'Dropped the crossed-out price on' : e.from == null ? 'Added a crossed-out price to' : `${e.to > e.from ? 'Raised' : 'Lowered'} the crossed-out price on`} ${link(e.url, e.title)}${e.from != null && e.to != null ? ` from <b>${money(e.from)}</b> to <b>${money(e.to)}</b>` : e.to != null ? ` of <b>${money(e.to)}</b>` : ''}. Selling price unchanged at ${money(e.price)}`,
  soldout: (e) => `Sold out: ${link(e.url, e.title)}`,
  restock: (e) => `Back in stock: ${link(e.url, e.title)}`,
  sizeout: (e) => `${link(e.url, e.title)}: ${plural(e.sizes, 'option')} sold out${e.names.length ? ` (${esc(e.names.join(', '))})` : ''}`,
  sizeback: (e) => `${link(e.url, e.title)}: ${plural(e.sizes, 'option')} back in stock${e.names.length ? ` (${esc(e.names.join(', '))})` : ''}`,
  newsize: (e) => `${link(e.url, e.title)}: new option${e.sizes > 1 ? 's' : ''} ${esc(e.names.join(', '))}${e.price ? ` at ${money(e.price)}` : ''}`,
  removed: (e) => `Removed ${esc(nice(e.title))} from the store`,
  added: (e) => `Added ${link(e.url, e.title)} to the store${e.price ? ` at ${money(e.price)}` : ''}`,
  offer: (e) => `New on the homepage: “${esc(tidy(e.text))}”`,
  'offer-ended': (e) => `Gone from the homepage: “${esc(tidy(e.text))}”`,
};
const KIND = { launch: 'products', added: 'products', newsize: 'products', removed: 'products', price: 'prices', strike: 'prices', soldout: 'stock', restock: 'stock', sizeout: 'stock', sizeback: 'stock', offer: 'offers', 'offer-ended': 'offers' };
const comparedOn = (ids) => { const ls = (ids || []).map((id) => lineById[id]).filter(Boolean); return ls.length ? `<p class="mv__vs">You are compared with this on your ${esc(list(ls.slice(0, 2).map(lineShort)))}, <b>${money(ls[0].price)}</b>.</p>` : ''; };
function buildMoves(filtered = true) {
  const out = [], mine = filtered ? ui.mine : true;
  for (const g of launchGroups()) {
    if (g.host === anchor.host) continue;
    const items = mine ? g.items.filter((i) => i.range) : g.items;
    if (items.length) out.push({ type: 'launch', kind: 'products', t: g.t, host: g.host, items });
  }
  const dated = new Set(D.launches.map((l) => `${l.host}|${l.handle}`));
  for (const e of D.events) {
    if (e.host === anchor.host) continue;
    if (e.type === 'launch' && dated.has(`${e.host}|${e.handle}`)) continue;   // already on its catalogue date
    if (mine && !((e.lines && e.lines.length) || e.range || e.type.startsWith('offer'))) continue;
    const type = e.type === 'launch' ? 'added' : e.type;
    out.push({ type, kind: KIND[type] || 'products', t: Date.parse(e.t), host: e.host, e });
  }
  return out.sort((a, b) => b.t - a.t);
}
const gapText = (a, b) => (dayNo(a) === dayNo(b) ? `${fTime.format(a)} and ${fTime.format(b)} on ${fDay.format(b)}` : `${fDay.format(a)}, ${fTime.format(a)} and ${fDay.format(b)}, ${fTime.format(b)}`);
const lastGap = () => { const g = [...gapBefore].pop(); return g && now - g[0] < 7 * DAY ? `no complete read between ${gapText(g[1], g[0])}` : ''; };
// a change found by the first read after a pause is timed "by", because it happened some time during the pause
const whenCell = (t) => {
  const ago = dayNo(now) - dayNo(t), from = gapBefore.get(t);
  const tip = from ? ` data-tip="${tipFor(`<p class="tip__h"><span>Found at ${fTime.format(t)}</span></p><p class="tip__s">There was no complete read between ${gapText(from, t)}, so this happened some time in between.</p>`)}"` : '';
  return `<time class="mv__t" datetime="${new Date(t).toISOString()}"${tip}><b>${ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : fDay.format(t)}</b><span class="num">${from ? 'by ' : ''}${fTime.format(t)}</span></time>`;
};
function moveRow(m) {
  const b = byHost[m.host], isNew = lastSeen && m.t > lastSeen;
  let text, notes = '', more = '';
  if (m.type === 'launch') {
    text = launchText(m.items); notes = launchNotes(m.items);
    if (m.items.length > 1) more = `<details class="mv__more"><summary>See the ${m.items.length}</summary><ul>${m.items.map((i) => `<li>${link(i.url, i.title)}<span class="num">${money(i.price)}</span></li>`).join('')}</ul></details>`;
  } else { text = (EVENT[m.type] || ((e) => esc(e.title || e.type)))(m.e); notes = comparedOn(m.e.lines); }
  return `<article class="mv${isNew ? ' is-new' : ''}" data-h="${esc(m.host)}">${whenCell(m.t)}<div class="mv__who">${who(b)}${isNew ? '<span class="new">new</span>' : ''}</div><div class="mv__what"><p>${text}</p>${notes}${more}</div></article>`;
}
function renderChanges() {
  renderTape($('[data-tape="changes"]'));
  const moves = buildMoves(), tally = { all: moves.length, products: 0, prices: 0, stock: 0, offers: 0 };
  for (const m of moves) tally[m.kind]++;
  $('[data-types]').innerHTML = [['all', 'All'], ['products', 'Products'], ['prices', 'Prices'], ['stock', 'Stock'], ['offers', 'Offers']].map(([k, t]) => `<button type="button" aria-pressed="${ui.types === k}" data-type="${k}">${t}<span class="num">${tally[k]}</span></button>`).join('');
  const rows = moves.filter((m) => (ui.types === 'all' || m.kind === ui.types) && (!ui.focus || m.host === ui.focus));
  $('[data-moves]').innerHTML = rows.slice(0, ui.movesShown).map(moveRow).join('')
    || `<p class="empty">${ui.types === 'prices' || ui.types === 'stock' || ui.types === 'offers' ? `No ${ui.types === 'prices' ? 'price' : ui.types === 'stock' ? 'stock' : 'offer'} change logged yet${ui.focus ? ` at ${esc(byHost[ui.focus].name)}` : ''}. Logging began ${fDay.format(Date.parse(D.since))}, ${fTime.format(Date.parse(D.since))}; each read is compared with the one before.` : 'Nothing matches this filter.'}</p>`;
  const more = $('[data-moves-more]'); more.hidden = rows.length <= ui.movesShown; more.textContent = `Show all ${rows.length}`;
  const logged = D.events.filter((e) => e.type !== 'launch').length, since = Date.parse(D.since), live = D.launches.filter((l) => l.seen).length;
  const fresh = lastSeen ? moves.filter((m) => m.t > lastSeen).length : 0;
  $('[data-moves-note]').textContent = `${fresh ? `${plural(fresh, 'new change')} since you last looked. ` : ''}${plural(D.reads, 'read')} since ${fDay.format(since)}, ${fTime.format(since)}: `
    + `${live ? `${plural(live, 'launch', 'launches')} picked up as ${live === 1 ? 'it' : 'they'} happened, ` : ''}${logged ? `${plural(logged, 'price, stock or offer change')} logged` : 'no price, stock or offer change yet'}. Earlier launches are dated by each store.`;
}
function exportChanges() {
  const rows = [['When (IST)', 'Rival', 'Kind', 'Change', 'Product', 'Price', 'Was', 'Link']];
  for (const m of buildMoves().filter((x) => (ui.types === 'all' || x.kind === ui.types) && (!ui.focus || x.host === ui.focus))) {
    const at = `${fKey.format(m.t)} ${fTime.format(m.t)}`, name = byHost[m.host].name;
    if (m.type === 'launch') for (const i of m.items) rows.push([at, name, 'Products', 'Launched', i.title, i.price, i.compareAt ?? '', i.url]);
    else { const e = m.e; rows.push([at, name, m.kind[0].toUpperCase() + m.kind.slice(1), m.type, e.title || e.text || '', e.to ?? e.price ?? '', e.from ?? '', e.url || '']); }
  }
  download(`${D.client.toLowerCase()}-changes-${stamp()}.csv`, rows);
}

/* ---------------------------------------------------------------- the tape: every launch, on its day, in its brand's lane */
function renderTape(box) {
  const W = Math.max(280, Math.floor(box.clientWidth)), narrow = W < 620;
  const L = narrow ? 2 : 172, R = 12, days = 30, col = (W - L - R) / days, unit = Math.max(4, Math.min(10, Math.floor(col) - 3)), pitch = unit + 2, MAX = 8;
  const today = dayNo(now), groups = launchGroups(), since = Date.parse(D.since);
  const lanes = [anchor, ...rivals].map((b) => {
    const stacks = new Map(); let total = 0, like = 0;
    for (const g of groups.filter((x) => x.host === b.host)) {
      const k = days - 1 - (today - g.day); if (k < 0) continue;
      const items = [...g.items].sort((a, z) => (z.range ? 1 : 0) - (a.range ? 1 : 0));
      stacks.set(k, { items, t: g.t }); total += items.length; like += items.filter((i) => i.range).length;
    }
    const tallest = Math.max(0, ...[...stacks.values()].map((s) => s.items.length));
    return { b, stacks, total, like, h: Math.max(narrow ? 20 : 34, Math.min(tallest, MAX) * pitch + 8) };
  });
  const top = 28, labelH = narrow ? 22 : 0, gap = narrow ? 12 : 8;
  let y = top, body = '';
  const x0 = (k) => L + k * col;
  const kS = days - 1 - (today - dayNo(since)), xS = kS < 0 ? L : x0(kS + dayFrac(since));
  for (const lane of lanes) {
    const base = y + labelH + lane.h, b = lane.b;
    const sub = lane.total ? `${lane.total} new${b.anchor ? '' : ` · ${lane.like} like yours`}` : 'none in 30 days';
    const label = narrow
      ? `<g transform="translate(${L + 6} ${y + 11})" style="--c:${b.c}"><g class="tp-gl">${shape(b.shape, 4.6)}</g></g><text class="tp-name" x="${L + 18}" y="${y + 15}">${esc(b.name)}<tspan class="tp-sub" dx="8">${esc(sub)}</tspan></text>`
      : `<g transform="translate(7 ${base - 21})" style="--c:${b.c}"><g class="tp-gl">${shape(b.shape, 4.6)}</g></g><text class="tp-name" x="20" y="${base - 17}">${esc(b.name)}</text><text class="tp-sub" x="20" y="${base - 3}">${esc(sub)}</text>`;
    let marks = '';
    for (const [k, s] of lane.stacks) {
      const shown = s.items.length > MAX ? MAX - 1 : s.items.length;
      // on the day logging began, a stack sits on the side of the line it happened on
      let sx = x0(k) + (col - unit) / 2;
      if (k === kS) sx = s.t >= since ? Math.max(sx, xS + 4) : Math.min(sx, xS - unit - 4);
      for (let j = 0; j < shown; j++) {
        marks += `<rect class="tp-m${s.items[j].range || b.anchor ? '' : ' is-other'}${s.items[j].seen ? ' is-seen' : ''}" x="${sx.toFixed(1)}" y="${(base - 3 - (j + 1) * pitch + 2).toFixed(1)}" width="${unit}" height="${unit}" rx="2"/>`;
      }
      if (shown < s.items.length) marks += `<text class="tp-plus" x="${(sx + unit / 2).toFixed(1)}" y="${base - 5 - shown * pitch}" text-anchor="middle">+${s.items.length - shown}</text>`;
      const rows = s.items.slice(0, 6).map((i) => `<li><span>${esc(nice(i.title))}</span><b class="num">${money(i.price)}</b></li>`).join('');
      const html = `<p class="tip__h">${who(b)}<span>${fDay.format(s.t)}, ${fTime.format(s.t)}</span></p><ul class="tip__list">${rows}</ul>${s.items.length > 6 ? `<p class="tip__more">and ${s.items.length - 6} more</p>` : ''}`;
      const hx = Math.min(x0(k), sx - 3);
      marks += `<rect class="tp-hit" x="${hx.toFixed(1)}" y="${y + labelH}" width="${(Math.max(x0(k) + col, sx + unit + 3) - hx).toFixed(1)}" height="${lane.h}" data-tip="${tipFor(html)}" tabindex="0" role="img" aria-label="${esc(`${b.name}, ${fDay.format(s.t)}: ${s.items.length} new`)}"/>`;
    }
    body += `<g class="tp-lane${ui.focus && !b.anchor && b.host !== ui.focus ? ' is-dim' : ''}" style="--c:${b.c}">${label}<line class="tp-base" x1="${L}" x2="${W - R}" y1="${base}" y2="${base}"/>${marks}</g>`;
    y = base + gap;
  }
  const bottom = y - gap;
  let axis = '';
  for (let k = days - 1; k >= 0; k -= 7) {
    axis += `<line class="tp-week" x1="${x0(k + 0.5).toFixed(1)}" x2="${x0(k + 0.5).toFixed(1)}" y1="${top}" y2="${bottom}"/>`
      + `<text class="tp-tick" x="${x0(k + 0.5).toFixed(1)}" y="${bottom + 17}" text-anchor="${k === days - 1 ? 'end' : 'middle'}" ${k === days - 1 ? `dx="${(col / 2).toFixed(1)}"` : ''}>${k === days - 1 ? 'Today' : fDay.format(now - (days - 1 - k) * DAY)}</text>`;
  }
  const watch = `<g class="tp-watch"><line x1="${xS.toFixed(1)}" x2="${xS.toFixed(1)}" y1="${top - 8}" y2="${bottom}"/><text x="${(xS - 8).toFixed(1)}" y="${top - 12}" text-anchor="end">Logging since ${fDay.format(since)}, ${fTime.format(since)}</text></g>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${bottom + 24}" width="${W}" height="${bottom + 24}" role="group" aria-label="Products each brand put on sale over the last 30 days. The Changes list holds the same information.">${axis}${body}${watch}</svg>`;
  const total = lanes.slice(1).reduce((a, l) => a + l.total, 0), like = lanes.slice(1).reduce((a, l) => a + l.like, 0);
  for (const el of $$('[data-tape-note]')) el.textContent = `${total} at the ${word(rivals.length)} rivals, ${like} of them pans or sets like yours`;
  for (const el of $$('[data-tape-key]')) {
    el.innerHTML = `<span><i class="k k--on"></i>a pan or set like yours</span><span><i class="k k--off"></i>tools, lids and other products</span>${D.launches.some((l) => l.seen) ? '<span><i class="k k--seen"></i>picked up as it went live</span>' : ''}<span><i class="k k--line"></i>before the line, launch dates come from each store; after it, every price, stock and offer change is logged</span>`;
  }
}

/* ---------------------------------------------------------------- alerts: the rules, checked against this read */
function buildAlerts() {
  const out = [], week = 7 * DAY;
  const push = (a) => out.push({ ...a, isNew: !!(lastSeen && a.t && a.t > lastSeen) });
  if (rules.launch.on) {
    for (const g of launchGroups()) {
      if (g.host === anchor.host || now - g.t > week) continue;
      const items = g.items.filter((i) => i.range); if (!items.length) continue;
      push({ id: `launch|${g.host}|${g.day}|${items.length}`, rule: 'launch', tag: 'Launch', t: g.t, host: g.host, html: launchText(items), notes: launchNotes(items), view: 'changes' });
    }
  }
  for (const e of D.events) {
    if (e.host === anchor.host || now - Date.parse(e.t) > week) continue;
    const t = Date.parse(e.t), mine = e.lines && e.lines.length, id = `${e.type}|${e.host}|${e.handle || e.text}|${e.t}`;
    if (e.type === 'price' && mine && rules.price.on && Math.abs(e.pct) >= rules.price.min) push({ id, rule: 'price', tag: 'Price', t, host: e.host, html: EVENT.price(e), notes: comparedOn(e.lines), view: 'prices' });
    if (e.type === 'strike' && mine && rules.strike.on) push({ id, rule: 'strike', tag: 'Crossed-out price', t, host: e.host, html: EVENT.strike(e), notes: comparedOn(e.lines), view: 'prices' });
    if ((e.type === 'soldout' || e.type === 'restock') && mine && rules.stock.on) push({ id, rule: 'stock', tag: 'Stock', t, host: e.host, html: EVENT[e.type](e), notes: comparedOn(e.lines), view: 'sales' });
    if (e.type === 'offer' && rules.offer.on) push({ id, rule: 'offer', tag: 'Offer', t, host: e.host, html: EVENT.offer(e), notes: '', view: 'sales' });
  }
  if (rules.stock.on) {
    const logged = new Set(out.filter((a) => a.rule === 'stock').map((a) => a.id.split('|')[2]));
    for (const o of D.openings.filter((x) => x.state === 'out' && x.lines.length && !logged.has(x.handle))) {
      push({ id: `out|${o.host}|${o.handle}`, rule: 'stock', tag: 'Stock', t: null, host: o.host, html: `Sold out: ${link(o.url, o.title)}${o.variants > 1 ? `, all ${o.variants} options` : ''}`, notes: comparedOn(o.lines), view: 'sales' });
    }
  }
  if (rules.undercut.on) {
    for (const r of rivals) {
      const hits = all.map((l) => ({ l, c: l.comps[r.host] })).filter((x) => likeFor(x.c) && x.c.gap <= -rules.undercut.min).sort((a, b) => a.c.gap - b.c.gap);
      if (!hits.length) continue;
      const worst = hits[0];
      push({ id: `undercut|${r.host}|${hits.length}|${Math.round(worst.c.gap)}`, rule: 'undercut', tag: 'Undercut', t: null, host: r.host,
        html: `More than ${rules.undercut.min}% under you on ${plural(hits.length, 'line')}, like for like`,
        notes: `<p class="mv__vs">Widest: ${link(worst.c.url, worst.c.title)} at <b>${money(worst.c.price)}</b> against your ${esc(lineShort(worst.l))} at <b>${money(worst.l.price)}</b> (${signed(worst.c.gap)}).</p>`, view: 'prices', focus: r.host });
    }
  }
  return out.sort((a, b) => (b.t || 0) - (a.t || 0) || a.tag.localeCompare(b.tag));
}
function alertRow(a, withDone = true) {
  const b = byHost[a.host], done = dismissed.has(a.id);
  return `<article class="look${done ? ' is-done' : ''}${a.isNew ? ' is-new' : ''}" data-h="${esc(a.host)}">
    <div class="look__meta">${who(b)}<span class="tag">${esc(a.tag)}</span>${a.t ? whenCell(a.t) : '<span class="mv__t"><b>Right now</b></span>'}${a.isNew ? '<span class="new">new</span>' : ''}</div>
    <div class="look__what"><p>${a.html}</p>${a.notes || ''}</div>
    <div class="look__do"><a class="more" href="#/${a.view}"${a.focus ? ` data-go-focus="${esc(a.focus)}"` : ''}>Open</a>${withDone ? `<button class="x" type="button" data-done="${esc(a.id)}" aria-label="${done ? 'Bring back' : 'Mark as dealt with'}" title="${done ? 'Bring back' : 'Mark as dealt with'}"><svg class="ic"><use href="#i-x"/></svg></button>` : ''}</div>
  </article>`;
}
function renderAlerts() {
  const alerts = buildAlerts(), per = {};
  for (const a of alerts) per[a.rule] = (per[a.rule] || 0) + 1;
  $('[data-rules]').innerHTML = RULES.map((r) => `<div class="rule${rules[r.key].on ? '' : ' is-off'}">
    <label class="switch"><input type="checkbox" data-rule="${r.key}"${rules[r.key].on ? ' checked' : ''}><i></i><span class="sr-only">${esc(r.label)}</span></label>
    <div class="rule__t"><p>${esc(r.label)}</p>${r.min != null ? `<label class="rule__min"><span>${esc(r.minLabel)}</span><input class="num" type="number" min="1" max="90" step="1" value="${rules[r.key].min}" data-rule-min="${r.key}" aria-label="${esc(`${r.label}: ${r.minLabel}, percent`)}"><span>%</span></label>` : ''}</div>
    <span class="rule__n num">${rules[r.key].on ? per[r.key] || 0 : '–'}</span></div>`).join('');
  $('[data-delivery]').textContent = 'Shown on this board. WhatsApp, Slack and email delivery is connected when the board is set up for your team.';
  const open = alerts.filter((a) => !dismissed.has(a.id));
  $('[data-fired]').innerHTML = alerts.filter((a) => !ui.focus || a.host === ui.focus).map((a) => alertRow(a)).join('') || `<p class="empty">${ui.focus && alerts.length ? `Nothing triggered for ${esc(byHost[ui.focus].name)}. Click its name in the sidebar again to see all rivals.` : 'No rule has triggered in the last 7 days.'}</p>`;
  $('[data-fired-note]').textContent = `${open.length} open · last 7 days and right now`;
}

/* ---------------------------------------------------------------- overview */
function renderOverview() {
  const alerts = buildAlerts(), open = alerts.filter((a) => !dismissed.has(a.id));
  const since = Date.parse(D.since), products = D.brands.reduce((a, b) => a + b.counts.products, 0), prices = D.brands.reduce((a, b) => a + b.counts.prices, 0);
  $('[data-ov-sub]').textContent = `${fLong.format(now)} · ${count(products)} products and ${count(prices)} prices read at ${plural(D.brands.length, 'store')}${D.every ? `, every ${D.every} minutes` : ''} since ${fDay.format(since)}${lastGap() ? `, with ${lastGap()}` : ''}`;

  // like for like: the number a pricing desk would defend (see likeFor)
  const like = all.map((l) => ({ l, cs: compsOf(l, true).filter((m) => likeFor(m.c)) })).filter((x) => x.cs.length);
  const cheapest = like.filter((x) => x.cs.every((m) => m.c.price >= x.l.price)).length;
  const under = like.filter((x) => x.cs.some((m) => m.c.gap <= -rules.undercut.min)).length;
  const fresh = D.launches.filter((l) => l.host !== anchor.host && now - Date.parse(l.t) < 7 * DAY), freshLike = fresh.filter((l) => l.range).length;
  const gaps = D.openings.filter((o) => o.lines.length), gone = gaps.filter((o) => o.state === 'out').length;
  $('[data-kpis]').innerHTML = [
    ['#/prices', 'Cheapest like for like', `${cheapest}<small> of ${like.length}</small>`, 'where no rival sells the same pan or set for less: same material, size and lid'],
    ['#/prices', `Undercut by over ${rules.undercut.min}%`, `${under}<small> of ${like.length}</small>`, 'same material, size and lid · threshold set in Alerts'],
    ['#/changes', 'New at rivals, 7 days', `${freshLike}`, `pans and sets like yours · ${fresh.length} products in all`],
    ['#/sales', 'Stock gaps on your comps', `${gaps.length}`, `${gone} fully sold out · the rest missing sizes or colours`],
  ].map(([href, k, v, d]) => `<a class="kpi" href="${href}"><span class="kpi__k">${k}</span><b class="kpi__v num">${v}</b><span class="kpi__d">${d}</span></a>`).join('');

  $('[data-looks]').innerHTML = open.filter((a) => !ui.focus || a.host === ui.focus).slice(0, 6).map((a) => alertRow(a)).join('')
    || `<p class="empty">Nothing open${ui.focus ? ` for ${esc(byHost[ui.focus].name)}` : ''}. ${alerts.length ? `${plural(alerts.length - open.length, 'alert')} marked as dealt with.` : 'No rule has triggered in the last 7 days.'}</p>`;
  $('[data-look-note]').textContent = `${open.length} open${open.length > 6 ? ', newest 6 shown' : ''}`;

  $('[data-offers]').innerHTML = [...rivals, anchor].map((b) => {
    const offers = b.offers.slice(0, 3).map((o) => `<q>${esc(tidy(o.code ? `${o.code}: ${o.text}` : o.text))}</q>`).join('');
    return `<div class="offer${ui.focus && !b.anchor && b.host !== ui.focus ? ' is-dim' : ''}"><p>${who(b)}${b.anchor ? '<span class="you">you</span>' : ''}</p><div>${offers || `<span class="none">${b.homepageRead ? 'No code or offer shown' : 'Homepage not readable'}</span>`}</div></div>`;
  }).join('');

  $('[data-rivals]').innerHTML = `<table class="tb tb--rivals"><thead><tr><th>Rival</th><th class="n">Compared on</th><th class="n">Cheaper than you on</th><th class="n">Typical gap</th><th>On sale now</th><th class="n">Typical cut</th><th class="n">New, 30 days</th><th class="n">Sold out</th></tr></thead><tbody>${[...rivals, anchor].map((b) => {
    const cs = b.anchor ? [] : all.map((l) => ({ l, c: l.comps[b.host] })).filter((x) => x.c);
    const below = cs.filter((x) => x.c.price < x.l.price).length, mid = median(cs.map((x) => x.c.gap));
    return `<tr class="${ui.focus && !b.anchor && b.host !== ui.focus ? 'is-dim' : ''}${b.anchor ? ' is-me' : ''}" style="--c:${b.c}"><th scope="row">${b.anchor ? `${who(b)}<span class="you">you</span>` : `<a class="rowlink" href="#/prices" data-go-focus="${esc(b.host)}">${who(b)}</a>`}</th>
      <td class="n num">${b.anchor ? '–' : `${cs.length}<small> of ${all.length}</small>`}</td>
      <td class="n num">${b.anchor ? '–' : `${below}<small> of ${cs.length}</small>`}</td>
      <td class="n">${b.anchor || mid == null ? '–' : `<span class="gap"><i class="dir dir--${mid < -0.5 ? 'down' : mid > 0.5 ? 'up' : 'flat'}"></i><span class="num">${signed(mid)}</span></span>`}</td>
      <td><span class="meter"><i style="width:${Math.max(2, Math.min(100, b.sale.share))}%"></i></span><span class="tnum">${b.sale.onSale} of ${b.sale.base}</span></td>
      <td class="n"><b class="num">${b.sale.onSale ? `${Math.round(b.sale.median)}%` : '–'}</b>${b.sale.standing ? '<span class="flag">same on everything</span>' : ''}</td>
      <td class="n num">${b.launches.d30}<small> · ${b.launches.d30range} like yours</small></td>
      <td class="n num">${b.counts.out}<small> of ${b.counts.products}</small></td></tr>`;
  }).join('')}</tbody></table>`;
  renderTape($('[data-tape="overview"]'));
}

/* ---------------------------------------------------------------- prices: your range against theirs */
const DOMAIN = 60;   // the chart strip runs from 60% cheaper than you to 60% dearer
const differs = (c, l) => [
  !c.same.material ? `<em>${esc((c.material || 'material not stated').toLowerCase())}</em>` : esc((c.material || '').toLowerCase()),
  c.size ? (c.same.size === 'near' ? `<em>${esc(c.size)}${c.same.approx ? ' (size by typical capacity)' : ''}</em>` : `${esc(c.size)}${c.same.approx ? ' <em>(about the same size)</em>' : ''}`) : null,
  l.pieces ? null : c.lid ? (c.same.lid === 'differs' ? `<em>${c.lid === 'with' ? 'with lid' : 'without lid'}</em>` : c.lid === 'with' ? 'with lid' : 'without lid') : l.lid ? 'lid not stated' : null,
].filter(Boolean).join(' · ');
// the two or three words a grid cell has room for
const diffShort = (c, l) => [!c.same.material ? MAT[c.material] || 'other' : null, c.same.size === 'near' ? c.size.split(' · ')[0] : c.same.approx ? `≈ ${c.size.split(' · ')[0]}` : null, !l.pieces && c.same.lid === 'differs' ? (c.lid === 'with' ? 'with lid' : 'no lid') : null].filter(Boolean).join(', ');
const stockText = (c) => (!c.available ? 'Sold out' : c.out ? `${c.variants - c.out} of ${c.variants} options in stock` : 'In stock');
const compTip = (r, c, l, gap) => `<p class="tip__h">${who(r)}<span class="num">${money(c.price)} · ${signed(gap)}</span></p><p class="tip__t">${esc(nice(c.title))}</p><p class="tip__s">${differs(c, l)}</p><p class="tip__s">${stockText(c)}${c.compareAt ? ` · crossed out ${money(c.compareAt)}, ${Math.round(c.off)}% off` : ''}</p>`;
const dirOf = (gap) => (gap < -0.5 ? 'down' : gap > 0.5 ? 'up' : 'flat');
function positionOf(l) {
  const cs = compsOf(l), below = cs.filter((m) => m.c.price < P(l)).length, level = cs.filter((m) => m.c.price === P(l)).length, n = cs.length;
  if (!n) return { text: l.pieces ? 'No rival sells this set' : 'Nothing close to compare', sub: '', below: 0, n: 0 };
  return { text: below === 0 ? `Cheapest of ${n + 1}` : below === n ? `Dearest of ${n + 1}` : `${ordinal(below + 1)} cheapest of ${n + 1}`, sub: `${below} cheaper · ${n - below - level} dearer${level ? ` · ${level} level` : ''}`, below, n };
}
function sortedRows() {
  const rows = [...(ui.tab === 'pans' ? D.lines : D.sets)];
  const least = (l) => Math.min(0, ...compsOf(l).map((m) => m.gap));
  if (ui.sort === 'undercut') rows.sort((a, b) => positionOf(b).below - positionOf(a).below || least(a) - least(b));
  if (ui.sort === 'gap') rows.sort((a, b) => least(a) - least(b));
  return rows;
}
function detailHtml(l) {
  const blocks = rivals.map((r) => {
    const c = l.comps[r.host], dim = ui.focus && r.host !== ui.focus ? ' is-dim' : '';
    if (!c) return `<div class="cp is-none${dim}">${who(r)}<p>${l.pieces ? 'No set with the same pans.' : `Nothing within one size of your ${esc(lineShort(l))}.`}</p></div>`;
    const gap = gapOf(l, c), abs = c.price - P(l);
    return `<div class="cp${dim}">${who(r)}
      <div class="cp__p">${img(c.image, 44)}<p>${link(c.url, c.title)}<span class="cp__s">${differs(c, l)}${c.materialFrom === 'brand' ? ` <span class="cp__inf">material taken from the rest of ${esc(r.name)}'s range</span>` : ''}</span></p></div>
      <p class="cp__n"><b class="num">${money(c.price)}</b><span class="gap"><i class="dir dir--${dirOf(gap)}"></i><span class="num">${abs > 0 ? '+' : abs < 0 ? '−' : ''}${money(Math.abs(abs))} · ${signed(gap)}</span></span></p>
      <p class="cp__m">${c.compareAt ? `Crossed out <span class="num">${money(c.compareAt)}</span>, ${Math.round(c.off)}% off. ` : 'No crossed-out price. '}${stockText(c)}.</p>
      ${c.others.length ? `<p class="cp__m">Also at this size: ${c.others.map((o) => `${link(o.url, o.title)} <span class="num">${money(o.price)}</span>${o.available ? '' : ', sold out'}`).join('; ')}.</p>` : ''}
      ${c.price !== P(l) ? `<button class="cp__try" type="button" data-try="${esc(l.id)}" data-try-price="${c.price}">Try ${money(c.price)} as your price</button>` : ''}</div>`;
  }).join('');
  return `<div class="cps">${blocks}</div>
    <div class="hist"><div class="hist__h"><b>Price since logging began</b><span>${fDay.format(Date.parse(D.since))}, ${fTime.format(Date.parse(D.since))} · ${plural(D.reads, 'read')}</span></div><div class="hist__plot" data-hist="${esc(l.id)}"></div></div>
    ${l.priceMax ? `<p class="note">Your ${money(l.price)} is the first colour in stock; the other colours are ${money(l.priceMax)}.</p>` : ''}`;
}
function renderPrices() {
  const rows = sortedRows(), chart = ui.mode === 'chart';
  $('[data-tabs]').innerHTML = [['pans', 'Pans', D.lines.length], ['sets', 'Sets', D.sets.length]].map(([k, t, n]) => `<button type="button" role="tab" aria-selected="${ui.tab === k}" data-tab="${k}">${t}<span class="num">${n}</span></button>`).join('');
  $('[data-modes]').innerHTML = [['table', 'Table'], ['chart', 'Chart']].map(([k, t]) => `<button type="button" role="tab" aria-selected="${ui.mode === k}" data-mode="${k}">${t}</button>`).join('');
  $('[data-sim-reset]').hidden = !Object.keys(ui.sim).length;
  const head = chart
    ? `<span class="hd-strip"><i style="left:0">cheaper</i><span style="left:16.667%">−40%</span><span style="left:33.333%">−20%</span><b style="left:50%">your price</b><span style="left:66.667%">+20%</span><span style="left:83.333%">+40%</span><i style="left:100%">dearer</i></span>`
    : rivals.map((r) => `<span class="hd-r${ui.focus && r.host !== ui.focus ? ' is-dim' : ''}">${who(r)}</span>`).join('');
  const body = rows.map((l) => {
    const cs = compsOf(l), pos = positionOf(l), open = ui.open.has(l.id), sim = ui.sim[l.id] != null;
    let mid;
    if (chart) {
      const marks = [...cs].sort((a, b) => a.gap - b.gap);
      const xs = marks.map((m) => ((Math.max(-DOMAIN + 3, Math.min(DOMAIN - 3, m.gap)) + DOMAIN) / (2 * DOMAIN)) * 100), dy = marks.map(() => 0);
      // marks that would sit on top of each other are fanned out vertically
      for (let k = 0; k < marks.length;) { let e = k; while (e + 1 < marks.length && xs[e + 1] - xs[e] < 4.6) e++; for (let j = k; j <= e; j++) dy[j] = (j - (k + e) / 2) * 11; k = e + 1; }
      mid = `<span class="strip">${marks.map((m, k) => `<i class="mk${ui.focus && m.r.host !== ui.focus ? ' is-dim' : ''}" data-tip="${tipFor(compTip(m.r, m.c, l, m.gap))}" style="left:${xs[k].toFixed(2)}%;--dy:${dy[k]}px">${glyph(m.r, { size: 16, hollow: m.c.grade !== 'like', struck: !m.c.available, ring: true })}</i>`).join('')}</span>`;
    } else {
      mid = rivals.map((r) => {
        const c = l.comps[r.host], dim = ui.focus && r.host !== ui.focus ? ' is-dim' : '';
        if (!c || (ui.strict && !c.same.material)) return `<span class="cell cell--r is-none${dim}"><span class="c-who">${who(r)}</span><span class="c-none">${c ? 'other material' : 'no match'}</span></span>`;
        const gap = gapOf(l, c), diff = diffShort(c, l);
        return `<span class="cell cell--r${dim}" data-tip="${tipFor(compTip(r, c, l, gap))}"><span class="c-who">${who(r)}</span><b class="c-price num${c.available ? '' : ' is-out'}">${money(c.price)}</b><span class="gap"><i class="dir dir--${dirOf(gap)}"></i><span class="num">${signed(gap)}</span></span>${!c.available ? '<span class="c-flag">sold out</span>' : diff ? `<span class="c-diff">${esc(diff)}</span>` : ''}</span>`;
      }).join('');
    }
    return `<div class="row${open ? ' is-open' : ''}${sim ? ' is-sim' : ''}">
      <div class="row__main">
        <span class="cell cell--p">${img(l.image, 40)}<span><b>${esc(l.name)}</b><small>${esc(lineSpec(l))}</small></span></span>
        <span class="cell cell--me"><label class="sim"><span class="sr-only">Try a price for ${esc(`${l.name}, ${lineSpec(l)}`)}</span><i>₹</i><input class="num" type="text" inputmode="numeric" autocomplete="off" value="${count(P(l))}" data-sim="${esc(l.id)}" size="6"></label>${sim ? `<button class="sim__back" type="button" data-sim-clear="${esc(l.id)}">live ${money(l.price)}</button>` : l.compareAt ? `<small class="num">was ${money(l.compareAt)}</small>` : ''}</span>
        ${mid}
        <span class="cell cell--pos"><b>${pos.text}</b><small>${pos.sub}</small></span>
        <button class="row__more" type="button" aria-expanded="${open}" data-line="${esc(l.id)}" aria-label="${esc(`${open ? 'Hide' : 'Show'} the products behind ${l.name}, ${lineSpec(l)}`)}"><svg class="ic"><use href="#i-down"/></svg></button>
      </div>
      <div class="row__detail"${open ? '' : ' hidden'}>${open ? detailHtml(l) : ''}</div>
    </div>`;
  }).join('');
  const foot = chart ? '' : `<div class="grid__f"><span>Typical gap over these ${plural(rows.length, ui.tab === 'pans' ? 'pan' : 'set')}</span><span></span>${rivals.map((r) => {
    const gs = rows.map((l) => compsOf(l).find((m) => m.r.host === r.host)).filter(Boolean).map((m) => m.gap), mid = median(gs);
    return `<span class="cell--r${ui.focus && r.host !== ui.focus ? ' is-dim' : ''}"><span class="c-who">${who(r)}</span>${mid == null ? '<span class="c-none">no match</span>' : `<span class="gap"><i class="dir dir--${dirOf(mid)}"></i><b class="num">${signed(mid)}</b></span><span class="c-diff">${gs.filter((g) => g < 0).length} of ${gs.length} cheaper</span>`}</span>`;
  }).join('')}<span></span><span></span></div>`;
  $('[data-range]').innerHTML = `<div class="grid${chart ? ' grid--chart' : ''}"><div class="grid__h"><span>${ui.tab === 'pans' ? 'Pan' : 'Set'}</span><span class="hd-me">Your price <small>type one to try it</small></span>${head}<span class="hd-pos">Position</span><span></span></div>${body}${foot}</div>`;
  for (const el of $$('[data-hist]')) drawHistory(el);

  // the sentence under the title: who sits above you, who undercuts you
  const says = [], unit = ui.tab === 'pans' ? 'line' : 'set', base = ui.tab === 'pans' ? D.lines : D.sets;
  for (const r of rivals) {
    const cs = base.map((l) => ({ l, c: l.comps[r.host] })).filter((x) => x.c && x.c.same.material);
    if (cs.length < 3) continue;
    const below = cs.filter((x) => x.c.price < x.l.price), gaps = cs.map((x) => Math.abs(x.c.gap)), mat = (cs[0].c.material || '').toLowerCase();
    if (below.length === cs.length) says.push({ w: 2, text: `${r.name}’s ${mat} ${unit === 'set' ? 'sets' : 'pans'} undercut you on all ${cs.length} ${unit}s they match, by ${Math.round(Math.min(...gaps))} to ${Math.round(Math.max(...gaps))}%.` });
    else if (!below.length) says.push({ w: 1, text: `${r.name} is priced above you on all ${cs.length} ${mat} ${unit}s it matches, by ${Math.round(Math.min(...gaps))} to ${Math.round(Math.max(...gaps))}%.` });
    else says.push({ w: 3, text: `${r.name} is priced above you on ${cs.length - below.length} of ${cs.length} ${mat} ${unit}s and below you on ${below.length}${below.length <= 3 ? `: the ${list(below.map((x) => lineShort(x.l)))}` : ''}.` });
  }
  const lone = base.filter((l) => !rivals.some((r) => l.comps[r.host])).length;
  $('[data-range-lede]').textContent = (says.sort((a, b) => b.w - a.w).slice(0, 2).map((s) => s.text).join(' ') || `Each of your ${unit}s against each rival’s closest product.`)
    + (unit === 'set' && lone ? ` ${plural(lone, 'of your sets has', 'of your sets have')} no equivalent at any of the ${word(rivals.length)}.` : '');
  $('[data-range-note]').innerHTML = `<span class="gap"><i class="dir dir--down"></i>cheaper than you</span><span class="gap"><i class="dir dir--up"></i>dearer than you</span>`
    + (ui.tab === 'pans'
      ? 'Each rival’s figure is its closest pan: the same kind, within one size, the nearest material it sells, and the lowest price among those in stock. The small note under a gap says what differs. Type a price in “Your price” to see where it would put you; nothing is saved or sent.'
      : 'A set is only compared with a set holding the same pans. Type a price in “Your price” to see where it would put you; nothing is saved or sent.');
}
function exportPrices() {
  const head = ['Your product', 'Size / contents', 'Your price', 'Was'];
  for (const r of rivals) head.push(`${r.name}: product`, `${r.name}: price`, `${r.name}: gap %`, `${r.name}: differs`, `${r.name}: in stock`, `${r.name}: link`);
  const rows = [head];
  for (const l of [...D.lines, ...D.sets]) {
    const row = [l.name, lineSpec(l), l.price, l.compareAt ?? ''];
    for (const r of rivals) { const c = l.comps[r.host]; row.push(...(c ? [c.title, c.price, c.gap, diffShort(c, l) || 'same', c.available ? 'yes' : 'no', c.url] : ['', '', '', '', '', ''])); }
    rows.push(row);
  }
  download(`${D.client.toLowerCase()}-prices-${stamp()}.csv`, rows);
}

/* a line's price and each rival's matched price, read by read */
function drawHistory(box) {
  const line = lineById[box.dataset.hist]; if (!line || !D.series.lines[line.id]) return;
  const S = D.series.lines[line.id], T = D.series.t.map((x) => Date.parse(x));
  const series = [{ b: anchor, v: S.self, me: true }, ...rivals.map((r) => ({ b: r, v: S.rivals[r.host] }))].filter((s) => s.v.some((x) => x != null));
  const W = Math.max(280, Math.floor(box.clientWidth)), H = 190, L = 58, R = 14, Tm = 14, B = 26;
  const t0 = Date.parse(D.since), span = Math.max(14 * DAY, now - t0 + 2 * DAY), t1 = t0 + span;
  const vals = series.flatMap((s) => s.v).filter((x) => x != null), lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max((hi - lo) * 0.2, hi * 0.05);
  const x = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), y = (v) => Tm + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (H - Tm - B);
  const step = [100, 200, 250, 500, 1000, 2000, 2500, 5000].find((s) => (hi - lo + 2 * pad) / s <= 4) || 10000;
  let grid = '';
  for (let v = Math.ceil((lo - pad) / step) * step; v <= hi + pad; v += step) grid += `<line class="h-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="h-tick" x="${L - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${money(v)}</text>`;
  const xn = x(now);
  let ahead = `<rect x="${xn.toFixed(1)}" y="${Tm}" width="${(W - R - xn).toFixed(1)}" height="${H - Tm - B}" fill="url(#hatch)"/><text class="h-wait" x="${((xn + W - R) / 2).toFixed(1)}" y="${((Tm + H - B) / 2 + 4).toFixed(1)}" text-anchor="middle">not read yet</text>`;
  for (const d of [0, 7, 14]) { const at = t0 + d * DAY; if (at > t1) continue; ahead += `<text class="h-tick" x="${x(at).toFixed(1)}" y="${H - B + 16}" text-anchor="${d === 0 ? 'start' : d === 14 ? 'end' : 'middle'}">${fDay.format(at)}</text>`; }
  const paths = series.map((s) => {
    const pts = T.map((t, k) => [t, s.v[k]]).filter((p) => p[1] != null);
    let d = `M${x(pts[0][0]).toFixed(1)} ${y(pts[0][1]).toFixed(1)}`;
    for (let k = 1; k < pts.length; k++) d += `H${x(pts[k][0]).toFixed(1)}V${y(pts[k][1]).toFixed(1)}`;
    const end = pts[pts.length - 1], first = pts[0][1];
    const html = `<p class="tip__h">${who(s.b)}<span class="num">${money(end[1])}</span></p><p class="tip__s">${first === end[1] ? `Unchanged over ${plural(pts.length, 'read')}` : `${money(first)} at the first read`}</p>`;
    return `<g class="${ui.focus && !s.me && s.b.host !== ui.focus ? 'is-dim' : ''}" style="--c:${s.b.c}"><path class="h-line${s.me ? ' is-me' : ''}" d="${d}H${xn.toFixed(1)}"/><circle class="h-dot" cx="${xn.toFixed(1)}" cy="${y(end[1]).toFixed(1)}" r="${s.me ? 5 : 4}"/><circle class="h-hit" cx="${xn.toFixed(1)}" cy="${y(end[1]).toFixed(1)}" r="11" data-tip="${tipFor(html)}"/></g>`;
  }).join('');
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Price of ${line.name} and each rival's closest product since logging began. The figures are in the columns above.`)}">${grid}${ahead}${paths}</svg>`;
}

/* ---------------------------------------------------------------- sales and stock */
function renderSales() {
  const order = [anchor, ...[...rivals].sort((a, b) => b.sale.median - a.sale.median)];
  $('[data-sales]').innerHTML = `<table class="tb tb--sales"><thead><tr><th>Brand</th><th>On sale now</th><th class="n">Typical cut</th><th class="n">Deepest</th><th>On the homepage</th></tr></thead><tbody>${order.map((b) => {
    const offers = b.offers.slice(0, 3).map((o) => `<q>${esc(tidy(o.code ? `${o.code}: ${o.text}` : o.text))}</q>`).join('');
    return `<tr class="${ui.focus && !b.anchor && b.host !== ui.focus ? 'is-dim' : ''}" style="--c:${b.c}"><th scope="row">${who(b)}${b.anchor ? '<span class="you">you</span>' : ''}</th>
      <td><span class="meter"><i style="width:${Math.max(2, Math.min(100, b.sale.share))}%"></i></span><span class="tnum">${b.sale.onSale} of ${b.sale.base}</span></td>
      <td class="n"><b class="num">${b.sale.onSale ? `${Math.round(b.sale.median)}%` : '–'}</b>${b.sale.standing ? '<span class="flag">same on everything: reads as a list price</span>' : ''}</td>
      <td class="n num">${b.sale.max ? `${Math.round(b.sale.max)}%` : '–'}</td>
      <td class="tb__q">${offers || `<span class="none">${b.homepageRead ? 'No code or offer shown' : 'Homepage not readable'}</span>`}</td></tr>`;
  }).join('')}</tbody></table>`;
  const deep = [...rivals].sort((a, b) => b.sale.median - a.sale.median)[0], flat = rivals.find((r) => r.sale.standing);
  $('[data-sales-lede]').textContent = `${deep.name} has ${deep.sale.onSale} of ${deep.sale.base} products marked down, typically ${Math.round(deep.sale.median)}%: the deepest of the ${word(rivals.length)}.`
    + (flat ? ` ${flat.name} shows the same ${Math.round(flat.sale.median)}% on everything, which reads as a list price, not a sale.` : '')
    + ` You: ${anchor.sale.onSale} of ${anchor.sale.base}, typically ${Math.round(anchor.sale.median)}%.`;

  const pick = (o) => !ui.focus || o.host === ui.focus;
  const comps = D.openings.filter((o) => o.lines.length && pick(o)), rest = D.openings.filter((o) => !o.lines.length && pick(o));
  const row = (o) => {
    const b = byHost[o.host], l = lineById[o.lines[0]];
    const what = o.state === 'out' ? (o.variants > 1 ? `Sold out in all ${o.variants} options` : 'Sold out') : `${o.out} of ${o.variants} options out: ${esc(o.names.join(', '))}`;
    return `<li class="op${o.state === 'out' ? ' is-out' : ''}">${who(b)}<p>${link(o.url, o.title)}<span>${what}</span></p><p class="num op__p">${money(o.price)}</p>${l ? `<p class="op__you">your ${esc(lineShort(l))}<span>${l.available ? (l.coloursOut ? `${l.colours - l.coloursOut} of ${l.colours} colours in stock` : 'in stock') : 'also sold out'} at ${money(l.price)}</span></p>` : `<p class="op__you"><span>${esc((CAT[o.category] || 'product'))}, not one you are compared with</span></p>`}</li>`;
  };
  $('[data-openings]').innerHTML = (comps.length || (ui.opensAll && rest.length) ? `<ul class="ops">${comps.map(row).join('')}${ui.opensAll ? rest.map(row).join('') : ''}</ul>` : '<p class="empty">Every product you are compared with is in stock.</p>')
    + (rest.length ? `<button class="btn btn--quiet more-btn" type="button" data-opens-all>${ui.opensAll ? 'Show only products you are compared with' : `Show ${rest.length} more in your categories`}</button>` : '');
  const full = comps.filter((o) => o.state === 'out');
  $('[data-open-lede]').textContent = comps.length ? `${plural(comps.length, 'product')} you are compared with${full.length ? `, ${full.length} fully sold out` : ''}` : 'nothing you are compared with';
}

/* ---------------------------------------------------------------- sources */
function renderSources() {
  const checked = D.brands.reduce((a, b) => a + (b.verify ? b.verify.checked : 0), 0), matched = D.brands.reduce((a, b) => a + (b.verify ? b.verify.matched : 0), 0);
  $('[data-src-sub]').textContent = `${plural(D.brands.length, 'store')}, read together${D.every ? ` every ${D.every} minutes` : ''}. The last read took ${D.requests} requests and ${D.took} seconds.`;
  $('[data-src-note]').textContent = `${matched} of ${checked} prices matched their product pages on this read`;
  $('[data-stores]').innerHTML = `<table class="tb tb--stores"><thead><tr><th>Store</th><th>Status</th><th class="n">Products</th><th class="n">Prices</th><th class="n">Pans</th><th class="n">Sets</th><th class="n">Price check</th><th class="n">Requests</th></tr></thead><tbody>${[anchor, ...rivals].map((b) => `<tr><th scope="row">${who(b)}${b.anchor ? '<span class="you">you</span>' : ''}<a class="ext host" href="${esc(safeUrl(b.url) || '#')}" target="_blank" rel="noopener nofollow">${esc(b.host)}</a></th>
      <td><span class="ok"><i></i>Read ${fTime.format(Date.parse(b.readAt))}</span></td><td class="n num">${count(b.counts.products)}</td><td class="n num">${count(b.counts.prices)}</td><td class="n num">${b.counts.pans}</td><td class="n num">${b.counts.sets}</td>
      <td class="n num">${b.verify ? `${b.verify.matched} of ${b.verify.checked}` : '–'}</td><td class="n num">${b.requests}</td></tr>`).join('')}</tbody></table>`;
  const log = D.readLog.slice(-48), top = Math.max(1, ...log.map((r) => r.changes || 0));
  $('[data-reads]').innerHTML = `<div class="reads__bars">${log.map((r) => `<i class="${r.ok ? (r.changes ? 'has' : '') : 'bad'}" style="--h:${r.ok ? Math.round(18 + ((r.changes || 0) / top) * 82) : 100}%" data-tip="${tipFor(`<p class="tip__h"><span>${fDay.format(Date.parse(r.t))}, ${fTime.format(Date.parse(r.t))}</span></p><p class="tip__s">${r.ok ? (r.changes ? plural(r.changes, 'change') : 'No change from the read before') : `Skipped: ${esc(r.failed || 'a store')} could not be reached`}</p>`)}"></i>`).join('')}</div>
    <p class="keyline"><span><i class="k k--on"></i>a read</span><span><i class="k k--has"></i>a read that found changes; taller means more</span><span><i class="k k--bad"></i>skipped: a store could not be reached, so nothing was mixed from different times</span></p>`;
  $('[data-reads-note]').textContent = `${plural(D.reads, 'read')} since ${fDay.format(Date.parse(D.since))}, ${fTime.format(Date.parse(D.since))}${D.skipped ? ` · ${D.skipped} skipped` : ''}${lastGap() ? ` · ${lastGap()}` : ''}`;
  $('[data-method]').innerHTML = [
    ['What is read', 'Each store’s public catalogue and homepage, the pages a shopper sees, by a reader that names itself and follows each site’s rules for automated visitors.'],
    ['How prices are checked', 'On every read, five prices per store are checked against the product page itself.'],
    ['How products are matched', 'Same kind of pan, within one size (2.5 cm, or about 30% of capacity), the nearest material the rival sells, the same lid where stated, and the lowest price among those in stock. Where one pan gives a diameter and the other a capacity, the usual capacity for that diameter is used and the match is marked “≈”.'],
    ['What “on sale” means', 'More than 10% under the crossed-out price. Sets are counted apart from single products; free gifts and gift cards are left out.'],
    ['What it can’t see', 'Whether a code works at checkout, prices on Amazon or quick-commerce apps, units sold, and anything from before the first read.'],
    ...(D.notes || []).filter((n) => Array.isArray(n) && n.length === 2).map(([k, v]) => [esc(k), esc(v)]),
  ].map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('');
}

/* ---------------------------------------------------------------- routing and events */
const DRAW = { overview: renderOverview, prices: renderPrices, changes: renderChanges, sales: renderSales, alerts: renderAlerts, sources: renderSources };
function draw() { tips = []; hideTip(); DRAW[ui.view](); renderBadges(); for (const b of $$('[data-focus-h]')) b.setAttribute('aria-pressed', String(b.dataset.focusH === ui.focus)); }
function route(scroll = true) {
  const v = (location.hash.match(/^#\/(\w+)/) || [])[1];
  ui.view = VIEWS.includes(v) ? v : 'overview';
  for (const s of $$('[data-view]')) s.hidden = s.dataset.view !== ui.view;
  for (const a of $$('[data-nav-to]')) { if (a.dataset.navTo === ui.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (D) draw();
  if (scroll) scrollTo(0, 0);
}

document.addEventListener('click', (e) => {
  const t = e.target;
  const tipEl = t.closest('[data-tip]');
  if (tipEl && !t.closest('a')) { if (pinned === tipEl) hideTip(); else showTip(tipEl, true); if (tipEl.matches('.mk, .tp-hit, .h-hit, .reads__bars i')) return; }
  else if (pinned && !tip.contains(t)) hideTip();
  const go = t.closest('[data-go-focus]'); if (go) ui.focus = go.dataset.goFocus;
  const f = t.closest('[data-focus-h]'); if (f) { ui.focus = ui.focus === f.dataset.focusH ? null : f.dataset.focusH; draw(); return; }
  const tab = t.closest('[data-tab]'); if (tab) { ui.tab = tab.dataset.tab; draw(); return; }
  const mode = t.closest('[data-mode]'); if (mode) { ui.mode = mode.dataset.mode; draw(); return; }
  const type = t.closest('[data-type]'); if (type) { ui.types = type.dataset.type; ui.movesShown = 25; draw(); return; }
  const row = t.closest('[data-line]'); if (row) { const id = row.dataset.line; if (ui.open.has(id)) ui.open.delete(id); else ui.open.add(id); draw(); return; }
  const clear = t.closest('[data-sim-clear]'); if (clear) { delete ui.sim[clear.dataset.simClear]; draw(); return; }
  const tryIt = t.closest('[data-try]'); if (tryIt) { const l = lineById[tryIt.dataset.try], v = Number(tryIt.dataset.tryPrice); if (l && v > 0) { if (v === l.price) delete ui.sim[l.id]; else ui.sim[l.id] = v; draw(); } return; }
  if (t.closest('[data-sim-reset]')) { ui.sim = {}; draw(); return; }
  const done = t.closest('[data-done]'); if (done) { const id = done.dataset.done; if (dismissed.has(id)) dismissed.delete(id); else dismissed.add(id); mem.set('flittle-board-done', [...dismissed].slice(-200)); draw(); return; }
  const ex = t.closest('[data-export]'); if (ex) { if (ex.dataset.export === 'prices') exportPrices(); else exportChanges(); return; }
  if (t.closest('[data-moves-more]')) { ui.movesShown = 9999; draw(); return; }
  if (t.closest('[data-opens-all]')) { ui.opensAll = !ui.opensAll; draw(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') hideTip();
  if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-sim]')) e.target.blur();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.tp-hit')) { e.preventDefault(); showTip(e.target, true); }
});
document.addEventListener('focusin', (e) => { if (e.target.matches && e.target.matches('[data-sim]')) e.target.select(); });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('[data-strict]')) { ui.strict = t.checked; draw(); }
  if (t.matches('[data-mine]')) { ui.mine = t.checked; draw(); }
  if (t.matches('[data-sort]')) { ui.sort = t.value; draw(); }
  if (t.matches('[data-sim]')) {
    const l = lineById[t.dataset.sim], v = Number(String(t.value).replace(/[^\d.]/g, ''));
    if (l && Number.isFinite(v) && v > 0 && Math.round(v) !== l.price) ui.sim[l.id] = Math.round(v); else if (l) delete ui.sim[l.id];
    draw();
  }
  if (t.matches('[data-rule]')) { rules[t.dataset.rule].on = t.checked; mem.set('flittle-board-rules', rules); draw(); }
  if (t.matches('[data-rule-min]')) { const v = Math.max(1, Math.min(90, Math.round(Number(t.value)) || 1)); rules[t.dataset.ruleMin].min = v; mem.set('flittle-board-rules', rules); draw(); }
});
document.addEventListener('submit', (e) => {
  if (!e.target.matches('[data-add]')) return;
  e.preventDefault();
  const host = String(new FormData(e.target).get('u') || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (host) window.open(`/rival/?u=${encodeURIComponent(host)}`, '_blank', 'noopener');
});
addEventListener('hashchange', () => route());
let resizeT, lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(resizeT); resizeT = setTimeout(() => D && draw(), 150); });

/* ---------------------------------------------------------------- the gate: the board opens with its password */
const gate = $('[data-gate]'), gForm = $('[data-gate-form]'), gInput = $('#gate-pw'), gErr = $('[data-gate-err]'), gGo = $('[data-gate-go]');
const SAY = {
  pw: 'That password does not open this board. Check for a missing or extra character.',
  net: 'The board could not be reached. Check your connection and try again.',
  none: 'There is no board at this address.',
  changed: 'The password for this board has changed. Enter the new one.',
  old: 'This browser is too old to open the board. Use a current version of Chrome, Safari, Edge or Firefox.',
};
let key = null, sealedIv = null, pending = null, running = false;

function gateError(code) {
  gErr.textContent = code ? SAY[code] : ''; gErr.hidden = !code;
  if (code === 'pw') gInput.setAttribute('aria-invalid', 'true'); else gInput.removeAttribute('aria-invalid');
}
function showGate(code) {
  $('[data-board]').hidden = true; gate.hidden = false;
  document.title = 'Private board · Flittle';
  gateError(code);
  if (code !== 'old') gInput.focus({ preventScroll: true });
}
const missing = (x) => x.status === 404 || x.status === 400;
const sealedNow = () => (pending ||= fetchSealed(BOARD).catch((e) => { pending = null; throw e; }));

function start(data, k, sealed) {
  key = k; sealedIv = sealed.iv;
  gate.hidden = true; $('[data-board]').hidden = false;
  try { adopt(data); renderShell(); route(false); }
  catch (err) { $('.main').insertAdjacentHTML('afterbegin', '<p class="empty" role="alert">The board opened but could not be drawn. Reload the page to try again.</p>'); console.error(err); }
  $('[data-board]').setAttribute('aria-busy', 'false');
  mem.set('flittle-board-seen', now);
  if (running) return;
  running = true;
  setInterval(renderStatus, 30e3);
  setInterval(refresh, 120e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
// a new read lands as a new sealed file; the key already in this page opens it
async function refresh() {
  let sealed;
  try { sealed = await fetchSealed(BOARD); } catch { return; }             // keep showing the last read
  if (sealed.iv === sealedIv) return;
  let next;
  try { next = await open(sealed, key); } catch { await forget(BOARD); try { sessionStorage.setItem('flittle-board-gate', 'changed'); } catch { /* no storage */ } location.reload(); return; }
  sealedIv = sealed.iv;
  if (next.generatedAt === D.generatedAt) return;
  adopt(next); renderShell(); draw();
  document.body.classList.add('is-fresh'); setTimeout(() => document.body.classList.remove('is-fresh'), 2400);
}

gForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (gGo.disabled) return;
  if (!gInput.value.trim()) { gErr.textContent = 'Enter the password.'; gErr.hidden = false; gInput.focus(); return; }
  gGo.disabled = true; gGo.textContent = 'Opening…'; gateError(null);
  try {
    let sealed;
    try { sealed = await sealedNow(); } catch (x) { gateError(missing(x) ? 'none' : 'net'); return; }
    let data, k;
    try { k = await keyFrom(gInput.value, sealed); data = await open(sealed, k); } catch { gateError('pw'); gInput.select(); return; }
    if ($('[data-gate-keep]').checked) await remember(BOARD, k, sealed.salt); else await forget(BOARD);
    gInput.value = '';
    start(data, k, sealed);
  } finally { gGo.disabled = false; gGo.textContent = 'Open board'; }
});
gInput.addEventListener('input', () => { if (!gErr.hidden) gateError(null); });
$('[data-gate-show]').addEventListener('click', (e) => {
  const on = gInput.type === 'password';
  gInput.type = on ? 'text' : 'password';
  e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Hide' : 'Show';
  gInput.focus({ preventScroll: true });
});
$('[data-lock]').addEventListener('click', async () => { await forget(BOARD); location.reload(); });

(async () => {
  if (!globalThis.crypto?.subtle || typeof DecompressionStream === 'undefined') return showGate('old');
  let note = null;
  try { note = sessionStorage.getItem('flittle-board-gate'); sessionStorage.removeItem('flittle-board-gate'); } catch { /* no storage */ }
  const kept = await recall(BOARD);
  if (!BOARD) return showGate('none');
  if (!kept) { showGate(note); sealedNow().catch((x) => { if (missing(x)) gateError('none'); }); return; }
  // this device was kept signed in: open straight away with the key it holds
  let sealed;
  try { sealed = await sealedNow(); } catch (x) { return showGate(missing(x) ? 'none' : 'net'); }
  let data;
  try { if (sealed.salt !== kept.salt) throw new Error('re-keyed'); data = await open(sealed, kept.key); } catch { await forget(BOARD); return showGate('changed'); }
  start(data, kept.key, sealed);
})();
