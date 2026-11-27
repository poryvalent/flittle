// Read a store's public catalogue and summarise it. Shopify first (its /products.json feed is
// public on every store unless the owner turns it off), then WooCommerce's Store API. Anything
// else is reported as unsupported; this does not scrape HTML.
//
// The summary is deliberately small: counts, price spread, how much of the range is on sale and
// how deep, the deepest discounts, the newest launches and the mix of product types. Product
// descriptions and other bulky fields are dropped as soon as they are read.

import { safeGet, normaliseSite, FetchError } from './safe-fetch.mjs';
import { loadRobots, isAllowed } from './robots.mjs';

const SHOPIFY_PAGE = 250;
const SHOPIFY_PAGES = 4;          // up to 1,000 products
const WOO_PAGE = 100;
const WOO_PAGES = 4;
const MAX_BELIEVABLE = 0.85;

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const round = (x, d = 0) => x == null ? null : Math.round(x * 10 ** d) / 10 ** d;
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** One product reduced to what the summary needs. Prices in major units (rupees). */
function item({ title, handle, url, type, price, compareAt, available, createdAt, image }) {
  const discount = compareAt && compareAt > price ? (compareAt - price) / compareAt : 0;
  return { title: String(title || '').slice(0, 120), url, type: type || '', price, compareAt: discount ? compareAt : null,
    discount, available: !!available, createdAt: createdAt || null, image: image || null, handle };
}

async function shopify(origin, rules) {
  if (!isAllowed(rules, '/products.json')) return { blocked: true };
  const first = await safeGet(`${origin}/products.json?limit=${SHOPIFY_PAGE}&page=1`);
  const data = json(first.body);
  if (first.status !== 200 || !data || !Array.isArray(data.products)) return null;
  // the store may have redirected us (bare domain to www, or to a custom domain)
  const base = new URL(first.url).origin;
  let products = data.products, truncated = false;
  for (let page = 2; products.length === SHOPIFY_PAGE * (page - 1) && page <= SHOPIFY_PAGES + 1; page++) {
    if (page > SHOPIFY_PAGES) { truncated = true; break; }
    const res = await safeGet(`${base}/products.json?limit=${SHOPIFY_PAGE}&page=${page}`).catch(() => null);
    const more = res && json(res.body);
    if (!res || res.status !== 200 || !more) { truncated = true; break; }   // a later page failed: say the result is partial
    if (!Array.isArray(more.products) || !more.products.length) break;
    products = products.concat(more.products);
  }
  let meta = null;
  if (isAllowed(rules, '/meta.json')) {
    const m = await safeGet(`${base}/meta.json`, { maxBytes: 256 * 1024, timeoutMs: 4000 }).catch(() => null);
    meta = m && m.status === 200 ? json(m.body) : null;
  }
  const items = products.map((p) => {
    const vs = Array.isArray(p.variants) ? p.variants : [];
    const priced = vs.map(v => ({ price: parseFloat(v.price), compareAt: parseFloat(v.compare_at_price) || null, available: v.available !== false }))
      .filter(v => Number.isFinite(v.price) && v.price > 0);
    if (!priced.length) return null;
    const cheapest = priced.reduce((a, b) => (b.price < a.price ? b : a));
    return item({
      title: p.title, handle: p.handle, url: `${base}/products/${encodeURIComponent(p.handle)}`, type: p.product_type,
      price: cheapest.price, compareAt: cheapest.compareAt, available: priced.some(v => v.available),
      // created_at is when the product was added; published_at resets whenever it is republished
      createdAt: p.created_at || p.published_at, image: p.images && p.images[0] && p.images[0].src,
    });
  }).filter(Boolean);
  return {
    platform: 'Shopify', base, items, truncated,
    name: meta && meta.name ? String(meta.name).slice(0, 80) : null,
    currency: meta && meta.currency ? String(meta.currency).slice(0, 3) : null,
  };
}

async function woo(origin, rules) {
  const path = '/wp-json/wc/store/v1/products';
  if (!isAllowed(rules, path)) return { blocked: true };
  const first = await safeGet(`${origin}${path}?per_page=${WOO_PAGE}&page=1`);
  const data = json(first.body);
  if (first.status !== 200 || !Array.isArray(data)) return null;
  const base = new URL(first.url).origin;
  let products = data, truncated = false;
  const totalPages = Number(first.headers['x-wp-totalpages'] || 1);
  for (let page = 2; page <= Math.min(totalPages, WOO_PAGES); page++) {
    const res = await safeGet(`${base}${path}?per_page=${WOO_PAGE}&page=${page}`).catch(() => null);
    const more = res && json(res.body);
    if (!res || res.status !== 200) { truncated = true; break; }
    if (!Array.isArray(more) || !more.length) break;
    products = products.concat(more);
  }
  if (totalPages > WOO_PAGES) truncated = true;
  let currency = null;
  const items = products.map((p) => {
    const pr = p.prices || {};
    const unit = 10 ** Number(pr.currency_minor_unit ?? 2);
    const price = Number(pr.price) / unit, regular = Number(pr.regular_price) / unit;
    if (!Number.isFinite(price) || price <= 0) return null;
    currency = currency || pr.currency_code || null;
    return item({
      title: p.name, handle: p.slug, url: p.permalink, type: p.categories && p.categories[0] && p.categories[0].name,
      price, compareAt: regular > price ? regular : null, available: p.is_in_stock !== false,
      createdAt: null, image: p.images && p.images[0] && (p.images[0].thumbnail || p.images[0].src),
    });
  }).filter(Boolean);
  return { platform: 'WooCommerce', base, items, truncated, name: null, currency };
}

function summarise(host, found) {
  const items = found.items;
  const prices = items.map(i => i.price);
  const onSale = items.filter(i => i.discount > 0);
  // Discounts this deep are almost always data slips in the store (a bundle's list price, a test
  // product), so they count towards "on sale" but stay out of the headline list.
  const believable = onSale.filter(i => i.discount <= MAX_BELIEVABLE && !/\btest\b/i.test(i.title));
  const depths = onSale.map(i => i.discount);
  const types = {};
  for (const i of items) { const t = i.type || 'Other'; types[t] = (types[t] || 0) + 1; }
  const pick = (i) => ({ title: i.title, url: i.url, price: round(i.price, 2), compareAt: round(i.compareAt, 2),
    discount: round(i.discount * 100, 1), available: i.available, createdAt: i.createdAt, image: i.image });
  const since = Date.now() - 30 * 864e5;
  return {
    ok: true, supported: true,
    store: { host, name: found.name || host.replace(/^www\./, ''), platform: found.platform, currency: found.currency || 'INR', url: found.base },
    counts: {
      products: items.length,
      available: items.filter(i => i.available).length,
      onSale: onSale.length,
      newLast30: items.filter(i => i.createdAt && Date.parse(i.createdAt) > since).length,
    },
    price: { min: round(Math.min(...prices), 2), median: round(median(prices), 2), max: round(Math.max(...prices), 2) },
    discount: { share: round(onSale.length / items.length * 100, 1), median: round((median(depths) || 0) * 100, 1), max: round(Math.max(0, ...depths) * 100, 1) },
    bands: priceBands(prices),
    deepest: [...believable].sort((a, b) => b.discount - a.discount).slice(0, 8).map(pick),
    newest: items.filter(i => i.createdAt).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8).map(pick),
    outOfStock: items.filter(i => !i.available).slice(0, 8).map(pick),
    types: Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([type, count]) => ({ type, count })),
    truncated: !!found.truncated,
    fetchedAt: new Date().toISOString(),
  };
}

/** Five price bands with readable edges, for a small histogram. */
function priceBands(prices) {
  if (!prices.length) return [];
  const s = [...prices].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const nice = (x) => { if (x <= 0) return 0; const m = 10 ** Math.floor(Math.log10(x)); return Math.round(x / m * 2) / 2 * m; };
  const edges = [...new Set([0, nice(q(.2)), nice(q(.4)), nice(q(.6)), nice(q(.8))])].sort((a, b) => a - b);
  return edges.map((lo, i) => {
    const hi = edges[i + 1];
    return { from: lo, to: hi ?? null, count: s.filter(p => p >= lo && (hi == null || p < hi)).length };
  });
}

/**
 * Read a store's catalogue without summarising it: { host, found } where found holds the
 * platform, name, currency and every product as { title, handle, url, type, price, compareAt,
 * discount, available, createdAt }. Unsupported stores return { host, unsupported: reason }.
 * Used by the daily tracker, which needs the full list to see what changed.
 */
export async function readCatalogue(input) {
  const { host, origin } = normaliseSite(input);
  const rules = await loadRobots(origin);
  let found = await shopify(origin, rules).catch((e) => { if (e instanceof FetchError && ['blocked', 'unreachable', 'input'].includes(e.code)) throw e; return null; });
  if (found && found.blocked) return { host, unsupported: 'robots' };
  if (!found) {
    const w = await woo(origin, rules).catch(() => null);
    if (w && w.blocked) return { host, unsupported: 'robots' };
    found = w;
  }
  if (!found) return { host, unsupported: 'platform' };
  if (!found.items.length) return { host, unsupported: 'empty' };
  return { host, found };
}

/**
 * The whole lookup. Returns a summary, or { ok: true, supported: false, reason, message } for a
 * store we can't read, and throws FetchError for bad input or an unreachable site.
 */
export async function collect(input) {
  const r = await readCatalogue(input);
  const messages = {
    robots: 'This store asks automated tools not to read its catalogue, so we don’t.',
    platform: 'We can read Shopify and WooCommerce stores instantly. This one runs on something else.',
    empty: 'This store’s public catalogue is empty or switched off.',
  };
  if (r.unsupported) return { ok: true, supported: false, reason: r.unsupported, host: r.host, message: messages[r.unsupported] };
  return summarise(r.host, r.found);
}
