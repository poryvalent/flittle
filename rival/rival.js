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

let money = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
function setCurrency(code) {
  try {
    const f = new Intl.NumberFormat('en-IN', { style: 'currency', currency: code || 'INR', maximumFractionDigits: 0 });
    money = (v) => v == null ? '–' : f.format(v);
  } catch { /* keep rupees */ }
}
const pct = (v) => (v == null ? '–' : (Math.round(v * 10) / 10).toLocaleString('en-IN') + '%');
const num = (v) => Number(v || 0).toLocaleString('en-IN');

/* ---------- progress ---------- */
const STEPS = ['Finding the store', 'Reading its public catalogue', 'Working out prices and sales'];
let stepTimer = null;
function showSteps() {
  status.innerHTML = `<ol class="rw-steps">${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol>`;
  const lis = status.querySelectorAll('li');
  let i = 0;
  const advance = () => {
    lis.forEach((li, j) => { li.classList.toggle('is-done', j < i); li.classList.toggle('is-on', j === i); });
    if (i < lis.length - 1) { i++; stepTimer = setTimeout(advance, i === 1 ? 700 : 1400); }
  };
  advance();
}
function stopSteps() { clearTimeout(stepTimer); }

/* ---------- messages ---------- */
function note(title, text, { bad = false, host = '' } = {}) {
  const msg = host ? `Please track ${host} for me` : 'Hi Flittle';
  status.innerHTML = `<div class="rw-note${bad ? ' rw-note--bad' : ''}" role="${bad ? 'alert' : 'status'}"><b>${esc(title)}</b><p>${esc(text)}</p>
    ${host ? `<div class="close__ctas">${contactLinks(msg, { large: false })}</div>` : ''}</div>`;
}

/* ---------- result ---------- */
function itemRow(p, mode) {
  const href = safeUrl(p.url);
  const img = thumb(p.image);
  const title = href ? `<a href="${esc(href)}" target="_blank" rel="noopener nofollow">${esc(p.title)}</a>` : `<span>${esc(p.title)}</span>`;
  const sub = mode === 'new' && p.createdAt ? `<small>Added ${new Date(p.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small>`
    : mode === 'oos' ? '<small>Out of stock</small>' : '';
  const price = `<span class="rw-price">${money(p.price)}${p.compareAt ? `<s>${money(p.compareAt)}</s>` : ''}</span>`;
  const off = mode === 'deep' && p.discount ? `<span class="rw-off">−${pct(p.discount)}</span>` : '';
  return `<div class="rw-item">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="40" height="40">` : '<span class="rw-noimg"></span>'}
    <div>${title}${sub}</div><div>${price}${off}</div></div>`;
}
function items(list, mode, empty) {
  return list && list.length ? `<div class="rw-items">${list.map((p) => itemRow(p, mode)).join('')}</div>` : `<p class="rw-empty">${empty}</p>`;
}
function bands(b) {
  const max = Math.max(1, ...b.map((x) => x.count));
  return `<div class="rw-bands">${b.map((x, i) => {
    const label = x.to == null ? `${money(x.from)} and up` : `${money(x.from)} – ${money(x.to)}`;
    return `<div class="rw-band"><span>${label}</span><span class="rw-band__bar"><i style="width:${(x.count / max) * 100}%;animation-delay:${i * 70}ms"></i></span><b>${num(x.count)}</b></div>`;
  }).join('')}</div>`;
}

function render(r) {
  setCurrency(r.store.currency);
  const host = r.store.host.replace(/^www\./, '');
  const storeUrl = safeUrl(r.store.url) || `https://${r.store.host}`;
  const fetched = new Date(r.fetchedAt);
  const ago = Math.max(0, Math.round((Date.now() - fetched) / 60000));
  const when = ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : fetched.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const shareUrl = `${location.origin}/rival/?u=${encodeURIComponent(host)}`;
  result.innerHTML = `
    <article class="rw-card" aria-label="${esc(r.store.name)} at a glance">
      <div class="rw-card__top">
        <div class="rw-store"><b>${esc(r.store.name)}</b><a href="${esc(storeUrl)}" target="_blank" rel="noopener nofollow">${esc(host)} · ${esc(r.store.platform)} <svg class="ic"><use href="#i-ext"/></svg></a></div>
        <span class="rw-live"><i aria-hidden="true"></i>Live data, read ${when} from the store's public catalogue</span>
      </div>
      <div class="rw-kpis">
        <div class="rw-kpi"><span>Products listed</span><b>${num(r.counts.products)}${r.truncated ? '+' : ''}</b><small>${num(r.counts.available)} in stock</small></div>
        <div class="rw-kpi"><span>On sale right now</span><b>${pct(r.discount.share)}</b><small>${num(r.counts.onSale)} products, typically ${pct(r.discount.median)} off</small></div>
        <div class="rw-kpi"><span>Typical price</span><b>${money(r.price.median)}</b><small>${money(r.price.min)} to ${money(r.price.max)}</small></div>
        <div class="rw-kpi"><span>Added in the last 30 days</span><b>${num(r.counts.newLast30)}</b><small>new products</small></div>
      </div>
      <div class="rw-grid">
        <section><div class="rw-h"><b>Deepest discounts</b><span>price now vs their original price</span></div>${items(r.deepest, 'deep', 'Nothing is marked down right now.')}</section>
        <section><div class="rw-h"><b>Newest products</b><span>most recently added</span></div>${items(r.newest, 'new', 'The store doesn’t say when products were added.')}</section>
      </div>
      <div class="rw-grid">
        <section><div class="rw-h"><b>Where their prices sit</b><span>products per price band</span></div>${bands(r.bands)}</section>
        <section><div class="rw-h"><b>What they sell most</b><span>products per type</span></div>
          <div class="rw-types">${r.types.map((t) => `<span>${esc(t.type)}<b>${num(t.count)}</b></span>`).join('')}</div>
          ${r.outOfStock && r.outOfStock.length ? `<div class="rw-h" style="margin-top:22px"><b>Out of stock</b><span>${num(r.counts.products - r.counts.available)} products</span></div>${items(r.outOfStock.slice(0, 4), 'oos', '')}` : ''}
        </section>
      </div>
      <div class="rw-card__foot">
        <p><b>This is one moment.</b> Want to know what ${esc(r.store.name)} changes tomorrow? We'll track it for 14 days, free, and send you what moved each morning.</p>
        <div class="rw-card__ctas">${contactLinks(`Please track ${host} for me for 14 days`, { large: false })}
          <button class="btn btn--quiet" type="button" data-copy="${esc(shareUrl)}"><svg class="ic"><use href="#i-copy"/></svg>Copy link</button></div>
      </div>
    </article>
    ${r.truncated ? '<p class="rw-share">This store has a very large catalogue; the summary covers the first part of it.</p>' : ''}`;
  result.hidden = false;
  const copy = result.querySelector('[data-copy]');
  copy?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copy.dataset.copy); copy.lastChild.textContent = 'Link copied'; }
    catch { copy.lastChild.textContent = copy.dataset.copy; }
  });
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
    const res = await fetch(`/api/rival?u=${encodeURIComponent(site)}&hp=${encodeURIComponent(hp)}`, { headers: { accept: 'application/json' } });
    body = await res.json().catch(() => null);
    failed = !res.ok;
  } catch { failed = true; }
  stopSteps(); busy = false; go.disabled = false;
  const host = site.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!body) return note('We couldn’t finish that lookup', 'Check your connection and try again.', { bad: true });
  if (failed || body.ok === false) return note('That didn’t work', body.message || 'Try again in a moment.', { bad: true, host: body.code === 'input' || body.code === 'blocked' ? '' : host });
  if (!body.supported) {
    const title = body.reason === 'robots' ? 'This store opts out' : body.reason === 'empty' ? 'Nothing to read here' : 'We can’t read this one instantly';
    const extra = body.reason === 'robots' ? '' : ' Send it to us and we’ll build a tracker for it by hand.';
    return note(title, body.message + extra, { host: body.reason === 'robots' ? '' : body.host || host });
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
