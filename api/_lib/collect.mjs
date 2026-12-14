// Read a store's public catalogue and analyse it. Shopify first (its /products.json feed is
// public on every store unless the owner turns it off), then WooCommerce's Store API. Anything
// else is reported as unsupported. Beyond the feed, a lookup also reads the homepage's visible
// text (for advertised codes and offers) and a few product pages (to confirm the feed's prices):
// see storefront.mjs. What each product is (single, bundle, free gift) is decided from the
// catalogue's own structure in classify.mjs before anything is counted.
//
// Every sentence the report makes is a claim with a grade, and the wording is never stronger than
// the grade: seen on the store's pages, read from its catalogue feed, advertised but not tested,
// or not knowable from outside.
//
// Everything here is derived from what the store itself publishes: prices and list prices per
// variant, stock flags, product types, tags, vendors, option names, image counts, description
// length, and the dates products were created and last updated. No guesses, no benchmarks
// against other stores. Bulky fields (descriptions, image URLs beyond one thumbnail) are reduced
// to numbers as soon as they are read.

import { safeGet, normaliseSite, FetchError } from './safe-fetch.mjs';
import { loadRobots, isAllowed, refusal } from './robots.mjs';
import { classifyCatalogue } from './classify.mjs';
import { readStorefront } from './storefront.mjs';

const SHOPIFY_PAGE = 250;
const SHOPIFY_PAGES = 4;          // up to 1,000 products
const WOO_PAGE = 100;
const WOO_PAGES = 4;
const MAX_BELIEVABLE = 0.85;
// Two tiers of markdown. Above 10% off is a sale; up to 10% is a small markdown. The half-point of
// slack keeps a "10% off" that lands on a charm price (1,199 to 1,079 is 10.008%) in the small tier.
// Always compared on the exact figure, never the rounded one shown on the page.
const SALE_MIN = 0.105;
const DAY = 864e5;
// Below this many products, the report speaks in counts ("13 of 14"), never percentages.
const SMALL_STORE = 20;
// A publish date this long after the created date is a republish, not a launch.
const REPUBLISH_GAP = 60 * DAY;

const median = (xs) => quantile(xs, 0.5);
function quantile(xs, q) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (x, d = 0) => x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d;
const share = (n, d) => (d ? round((n / d) * 100, 1) : 0);
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };
const strip = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;/gi, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const words = (html) => strip(html).split(' ').filter(Boolean).length;

/** One product reduced to what the analysis needs. Prices in major units of the store's currency. */
function item(p) {
  const discount = p.compareAt && p.compareAt > p.price ? (p.compareAt - p.price) / p.compareAt : 0;
  return {
    title: String(p.title || '').slice(0, 120), handle: p.handle, url: p.url, type: (p.type || '').trim(),
    price: p.price, compareAt: discount ? p.compareAt : null, discount, available: !!p.available,
    kind: 'single', size: p.size || null, variantList: p.variantList || null, bodyText: p.bodyText || '',
    createdAt: p.createdAt || null, publishedAt: p.publishedAt || null, updatedAt: p.updatedAt || null, image: p.image || null,
    vendor: (p.vendor || '').trim(), tags: (p.tags || []).slice(0, 40), options: p.options || [],
    variants: p.variants || 1, variantsAvailable: p.variantsAvailable ?? (p.available ? 1 : 0),
    variantMin: p.variantMin ?? p.price, variantMax: p.variantMax ?? p.price,
    variantsOnSale: p.variantsOnSale ?? (discount ? 1 : 0),
    images: p.images ?? (p.image ? 1 : 0), descWords: p.descWords ?? null,
  };
}

// Answers that mean the site turned our reader away (bot protection, rate limits, Shopify's 430),
// not that the address isn't a shop. Kept apart so a refusal is never reported as "not Shopify".
const REFUSALS = new Set([401, 403, 429, 430, 503]);
function noteRefusal(stats, res, path) {
  if (REFUSALS.has(res.status) && !stats.refused) stats.refused = refusal(res, path);
}
// A short Retry-After is honoured once: wait as asked, then ask again. Longer waits are reported.
const MAX_WAIT_S = 3;
async function politeGet(url, path, stats, opts) {
  let res = await safeGet(url, opts);
  const r = (res.status === 429 || res.status === 430) ? refusal(res, path) : null;
  if (r && r.retryAfter != null && r.retryAfter <= MAX_WAIT_S) {
    await new Promise((ok) => setTimeout(ok, Math.max(1, r.retryAfter) * 1000));
    stats.requests++; stats.retried = (stats.retried || 0) + 1;
    res = await safeGet(url, opts);
  }
  return res;
}

async function shopify(origin, rules, stats) {
  if (!isAllowed(rules, '/products.json')) return { blocked: true };
  const first = await politeGet(`${origin}/products.json?limit=${SHOPIFY_PAGE}&page=1`, '/products.json', stats);
  stats.requests++;
  const data = json(first.body);
  if (first.status !== 200 || !data || !Array.isArray(data.products)) { noteRefusal(stats, first, '/products.json'); return null; }
  stats.pages = 1; stats.bytes += first.body.length;
  // the store may have redirected us (bare domain to www, or to a custom domain)
  const base = new URL(first.url).origin;
  let products = data.products, truncated = false;
  for (let page = 2; products.length === SHOPIFY_PAGE * (page - 1) && page <= SHOPIFY_PAGES + 1; page++) {
    if (page > SHOPIFY_PAGES) { truncated = true; break; }
    const res = await safeGet(`${base}/products.json?limit=${SHOPIFY_PAGE}&page=${page}`).catch(() => null);
    stats.requests++;
    const more = res && json(res.body);
    if (!res || res.status !== 200 || !more) { truncated = true; break; }   // a later page failed: say the result is partial
    if (!Array.isArray(more.products) || !more.products.length) break;
    stats.pages++; stats.bytes += res.body.length;
    products = products.concat(more.products);
  }
  let meta = null;
  if (isAllowed(rules, '/meta.json')) {
    const m = await safeGet(`${base}/meta.json`, { maxBytes: 256 * 1024, timeoutMs: 4000 }).catch(() => null);
    stats.requests++;
    meta = m && m.status === 200 ? json(m.body) : null;
  }
  const items = shopifyItems(base, products);
  return {
    platform: 'Shopify', base, items, truncated,
    name: meta && meta.name ? String(meta.name).slice(0, 80) : null,
    currency: meta && meta.currency ? String(meta.currency).slice(0, 3) : null,
    hasDates: true,
  };
}

/** Shopify /products.json rows to analysis items. Exported for the regression tests. */
export function shopifyItems(base, products) {
  return products.map((p) => {
    const vs = Array.isArray(p.variants) ? p.variants : [];
    const all = vs.map(v => ({ price: parseFloat(v.price), compareAt: parseFloat(v.compare_at_price) || null, available: v.available !== false, title: v.title }))
      .filter(v => Number.isFinite(v.price) && v.price >= 0);
    // a product whose every variant is free is a gift handed out with orders: kept, and classed as one
    const priced = all.some(v => v.price > 0) ? all.filter(v => v.price > 0) : all;
    if (!priced.length) return null;
    // The main size is the first available variant in the store's own order: the one the product
    // page opens on. The cheapest variant is often a travel mini with a different discount.
    const mainIdx = Math.max(0, priced.findIndex(v => v.available));
    const main = priced[mainIdx];
    const tags = Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',');
    return item({
      title: p.title, handle: p.handle, url: `${base}/products/${encodeURIComponent(p.handle)}`, type: p.product_type,
      price: main.price, compareAt: main.compareAt, available: priced.some(v => v.available),
      size: priced.length > 1 && main.title && !/^default title$/i.test(main.title) ? String(main.title).slice(0, 40) : null,
      // created_at is when the product was added; published_at when it went live (or was republished)
      createdAt: p.created_at || p.published_at, publishedAt: p.published_at || null, updatedAt: p.updated_at || null,
      variantList: priced.map(v => ({ title: v.title, price: v.price, compareAt: v.compareAt && v.compareAt > v.price ? v.compareAt : null, available: v.available })),
      bodyText: strip(p.body_html).slice(0, 3000),
      image: p.images && p.images[0] && p.images[0].src,
      vendor: p.vendor, tags: tags.map(t => String(t).trim()).filter(Boolean),
      options: (p.options || []).map(o => String(o.name || '').trim()).filter(n => n && n.toLowerCase() !== 'title'),
      variants: priced.length, variantsAvailable: priced.filter(v => v.available).length,
      variantMin: Math.min(...priced.map(v => v.price)), variantMax: Math.max(...priced.map(v => v.price)),
      variantsOnSale: priced.filter(v => v.compareAt && v.compareAt > v.price).length,
      images: Array.isArray(p.images) ? p.images.length : 0, descWords: words(p.body_html),
    });
  }).filter(Boolean);
}

async function woo(origin, rules, stats) {
  const path = '/wp-json/wc/store/v1/products';
  if (!isAllowed(rules, path)) return { blocked: true };
  const first = await safeGet(`${origin}${path}?per_page=${WOO_PAGE}&page=1`);
  stats.requests++;
  const data = json(first.body);
  if (first.status !== 200 || !Array.isArray(data)) { noteRefusal(stats, first, path); return null; }
  stats.pages = 1; stats.bytes += first.body.length;
  const base = new URL(first.url).origin;
  let products = data, truncated = false;
  const totalPages = Number(first.headers['x-wp-totalpages'] || 1);
  for (let page = 2; page <= Math.min(totalPages, WOO_PAGES); page++) {
    const res = await safeGet(`${base}${path}?per_page=${WOO_PAGE}&page=${page}`).catch(() => null);
    stats.requests++;
    const more = res && json(res.body);
    if (!res || res.status !== 200) { truncated = true; break; }
    if (!Array.isArray(more) || !more.length) break;
    stats.pages++; stats.bytes += res.body.length;
    products = products.concat(more);
  }
  if (totalPages > WOO_PAGES) truncated = true;
  let currency = null;
  const items = products.map((p) => {
    const pr = p.prices || {};
    const unit = 10 ** Number(pr.currency_minor_unit ?? 2);
    const price = Number(pr.price) / unit, regular = Number(pr.regular_price) / unit;
    if (!Number.isFinite(price) || price < 0) return null;
    currency = currency || pr.currency_code || null;
    return item({
      title: p.name, handle: p.slug, url: p.permalink, type: p.categories && p.categories[0] && p.categories[0].name,
      price, compareAt: regular > price ? regular : null, available: p.is_in_stock !== false,
      image: p.images && p.images[0] && (p.images[0].thumbnail || p.images[0].src),
      tags: (p.tags || []).map(t => t.name), options: (p.attributes || []).map(a => a.name),
      variants: Array.isArray(p.variations) && p.variations.length ? p.variations.length : 1,
      images: Array.isArray(p.images) ? p.images.length : 0, descWords: words(p.description), bodyText: strip(p.description).slice(0, 3000),
    });
  }).filter(Boolean);
  return { platform: 'WooCommerce', base, items, truncated, name: null, currency, hasDates: false };
}

/* ------------------------------------------------------------------ analysis */

/** Five price bands with readable edges. */
function bandEdges(prices) {
  const s = [...prices].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const nice = (x) => { if (x <= 0) return 0; const m = 10 ** Math.floor(Math.log10(x)); return Math.round(x / m * 2) / 2 * m; };
  return [...new Set([0, nice(q(.2)), nice(q(.4)), nice(q(.6)), nice(q(.8))])].sort((a, b) => a - b);
}
function bandOf(edges, p) { let k = 0; for (let i = 0; i < edges.length; i++) if (p >= edges[i]) k = i; return k; }

function priceEnding(p) {
  const r = Math.round(p);
  if (Math.abs(p - r) > 0.001) return 'Paise (.50, .99)';
  if (r % 100 === 99) return 'Ends in 99';
  if (r % 10 === 9) return 'Ends in 9';
  if (r % 100 === 49) return 'Ends in 49';
  if (r % 100 === 0) return 'Round hundreds';
  if (r % 10 === 0) return 'Ends in 0';
  if (r % 10 === 5) return 'Ends in 5';
  return 'Other';
}

function counted(list, limit) {
  const m = new Map();
  for (const x of list) { const k = x.trim(); if (!k) continue; const key = k.toLowerCase(); const cur = m.get(key) || { label: k, count: 0 }; cur.count++; m.set(key, cur); }
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/** When a product went live: its publish date, unless that is a later republish. */
function liveAt(i) {
  const c = Date.parse(i.createdAt), p = Date.parse(i.publishedAt);
  if (Number.isFinite(p) && (!Number.isFinite(c) || p - c <= REPUBLISH_GAP)) return p;
  return Number.isFinite(c) ? c : null;
}

/**
 * The analysis. `front` is what the storefront read found (homepage codes and offers, product-page
 * checks); without it, the report says those things are unknown rather than assuming them.
 */
export function summarise(host, found, stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() }, front = null) {
  const now = Date.now();
  classifyCatalogue(found.items);
  const freebies = found.items.filter(i => i.kind === 'freebie');
  const addons = found.items.filter(i => i.kind === 'addon');
  const items = found.items.filter(i => i.kind !== 'freebie' && i.kind !== 'addon'), n = items.length;
  const singles = items.filter(i => i.kind === 'single'), bundles = items.filter(i => i.kind === 'bundle');
  // headline price and markdown figures come from single products at their main size; a store that
  // sells almost nothing but bundles falls back to all products, and says so
  const basis = singles.length >= 3 ? 'single' : 'all';
  const core = basis === 'single' ? singles : items;
  const isCore = (i) => basis === 'all' || i.kind === 'single';
  const small_ = n < SMALL_STORE;
  const prices = core.map(i => i.price);
  // a gap under 1% (a rupee or two) is a rounding slip in the store, not a markdown
  const markedDown = core.filter(i => i.discount >= 0.01);
  const onSale = markedDown.filter(i => i.discount > SALE_MIN);
  const small = markedDown.filter(i => i.discount <= SALE_MIN);
  const smallDepths = small.map(i => i.discount);
  // Discounts this deep are almost always data slips in the store, so they count towards "marked
  // down" but stay out of the headline list.
  const believable = markedDown.filter(i => i.discount <= MAX_BELIEVABLE && !/\btest\b/i.test(i.title));
  const depths = markedDown.map(i => i.discount);
  const pick = (i) => ({ title: i.title, url: i.url, price: round(i.price, 2), compareAt: round(i.compareAt, 2),
    discount: round(i.discount * 100, 1), available: i.available, createdAt: i.createdAt, liveAt: liveAt(i) ? new Date(liveAt(i)).toISOString() : null,
    image: i.image, variants: i.variants, type: i.type, kind: i.kind, size: i.size });

  // what the storefront read could and could not see
  const home = front && front.home ? front.home : { read: false };
  const verify = front && front.verify ? front.verify : null;
  const codes = home.read ? home.codes || [] : [];
  const offers = home.read ? home.offers || [] : [];
  const mismatched = verify ? verify.checked - verify.matched : 0;
  const withheld = !!(verify && verify.checked >= 3 && mismatched >= 2);
  const priceGrade = withheld ? 'unknown' : verify && verify.checked >= 3 && mismatched === 0 ? 'page' : 'feed';

  // variants and stock
  const variants = items.reduce((a, i) => a + i.variants, 0);
  const variantsAvailable = items.reduce((a, i) => a + i.variantsAvailable, 0);
  const fullyOut = items.filter(i => i.variantsAvailable === 0).length;
  const partlyOut = items.filter(i => i.variantsAvailable > 0 && i.variantsAvailable < i.variants).length;
  const soldOutSizes = items.filter(i => i.variantsAvailable > 0 && Array.isArray(i.variantList))
    .map(i => ({ title: i.title, sizes: i.variantList.filter(v => !v.available).map(v => v.title) })).filter(x => x.sizes.length);

  // price structure
  const edges = bandEdges(prices);
  const bands = edges.map((lo, k) => {
    const inBand = core.filter(i => bandOf(edges, i.price) === k);
    const sale = inBand.filter(i => i.discount > SALE_MIN);
    return { from: lo, to: edges[k + 1] ?? null, count: inBand.length, onSale: share(sale.length, inBand.length),
      small: inBand.filter(i => i.discount > 0 && i.discount <= SALE_MIN).length,
      medianDiscount: round((median(sale.map(i => i.discount)) || 0) * 100, 1) };
  });
  // the core range is read off real prices (nearest rank), so it never names a price no product has
  const sorted = [...prices].sort((a, b) => a - b), rank = (q) => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
  const coreLo = round(rank(.1), 0), coreHi = round(rank(.9), 0);
  const coreCount = core.filter(i => i.price >= coreLo - 0.5 && i.price <= coreHi + 0.5).length;
  const endings = counted(core.map(i => priceEnding(i.price)), 8).map(e => ({ ...e, share: share(e.count, core.length) }));
  const points = counted(items.map(i => String(Math.round(i.price))), 8).map(p => ({ price: Number(p.label), count: p.count, share: share(p.count, n) }));
  const spreads = items.filter(i => i.variants > 1).map(i => i.variantMax / i.variantMin);

  // discount depth distribution; the first edge is the sale threshold, so the chart and the tiers agree
  const bins = [[0, SALE_MIN, 0, 10], [SALE_MIN, 0.2, 10, 20], [0.2, 0.3, 20, 30], [0.3, 0.4, 30, 40], [0.4, 0.5, 40, 50], [0.5, 1.01, 50, null]];
  const discountBins = bins.map(([lo, hi, from, to], k) => ({ from, to,
    count: markedDown.filter(i => k === 0 ? i.discount <= SALE_MIN
      : i.discount > SALE_MIN && i.discount >= lo - 1e-9 && i.discount < hi - 1e-9).length }));
  const savings = markedDown.map(i => i.compareAt - i.price);

  // categories
  const byType = new Map();
  for (const i of items) { const t = i.type || 'Uncategorised'; if (!byType.has(t)) byType.set(t, []); byType.get(t).push(i); }
  const types = [...byType.entries()].map(([type, list]) => {
    const sale = list.filter(i => isCore(i) && i.discount > SALE_MIN), coreN = list.filter(isCore).length;
    return { type, count: list.length, base: coreN, share: share(list.length, n), medianPrice: round(median(list.map(i => i.price)), 0),
      onSale: share(sale.length, coreN), medianDiscount: round((median(sale.map(i => i.discount)) || 0) * 100, 1),
      inStock: share(list.filter(i => i.available).length, list.length),
      new90: found.hasDates ? list.filter(i => liveAt(i) && now - liveAt(i) < 90 * DAY).length : null };
  }).sort((a, b) => b.count - a.count);

  // bundles: real saving against their items where we could identify them
  const saleDepth = (list) => round((median(list.filter(i => i.discount > 0).map(i => i.discount)) || 0) * 100, 1);
  const checkedB = bundles.filter(i => i.components);
  // judged against the most generous reading of the items' sizes
  const inflated = checkedB.filter(i => i.claimCheck === 'inflated' && i.discount - i.realSavingMax >= 0.03).sort((a, b) => (b.discount - b.realSavingMax) - (a.discount - a.realSavingMax));
  const dearer = checkedB.filter(i => i.claimCheck === 'costs-more');
  const midSaving = (i) => (i.realSavingMin + i.realSavingMax) / 2;
  const uncheckedB = bundles.filter(i => !i.components && i.compareAt);
  const bundleRows = [...bundles].sort((a, b) => (b.discount || 0) - (a.discount || 0)).slice(0, 12).map(i => ({
    title: i.title, url: i.url, price: round(i.price, 2), compareAt: round(i.compareAt, 2), claimed: round(i.discount * 100, 1),
    itemsTotal: i.itemsTotal ? round(i.itemsTotal, 2) : null, itemsMin: i.components ? round(i.itemsMin, 2) : null, itemsMax: i.components ? round(i.itemsMax, 2) : null,
    real: i.components && !i.sizesUncertain ? round(i.realSaving * 100, 1) : null,
    realMin: i.components ? round(Math.min(i.realSavingMin, i.realSavingMax) * 100, 1) : null, realMax: i.components ? round(Math.max(i.realSavingMin, i.realSavingMax) * 100, 1) : null,
    sizesUncertain: !!i.sizesUncertain,
    check: i.claimCheck, items: i.components ? i.components.map(c => c.title.split('|')[0].trim().slice(0, 40)) : null, available: i.available, why: i.kindWhy }));
  // multi-packs
  const packItems = items.filter(i => i.packs && i.packs.length);
  const packSavings = packItems.flatMap(i => i.packs.map(p => p.perUnitSaving)).filter(x => x > 0.005);

  // launches, by the date each product went live
  let launches = null;
  const lives = items.map(liveAt).filter(Number.isFinite).sort((a, b) => b - a);
  if (found.hasDates) {
    const months = [];
    const d = new Date(); d.setUTCDate(1);
    for (let k = 11; k >= 0; k--) {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1));
      months.push({ key: m.toISOString().slice(0, 7), count: 0 });
    }
    const idx = new Map(months.map((m, k) => [m.key, k]));
    for (const t of lives) { const k = idx.get(new Date(t).toISOString().slice(0, 7)); if (k != null) months[k].count++; }
    const ago = (days) => lives.filter(t => now - t < days * DAY).length;
    const gaps = lives.slice(0, 20).map((t, k, a) => (k ? (a[k - 1] - t) / DAY : null)).filter(x => x != null);
    launches = {
      months, last30: ago(30), last90: ago(90), last365: ago(365),
      perMonth: round(ago(365) / 12, 1),
      lastLaunch: lives[0] ? new Date(lives[0]).toISOString() : null,
      medianGapDays: round(median(gaps), 1),
      oldest: lives.length ? new Date(lives[lives.length - 1]).toISOString() : null,
    };
  }
  const newest = items.filter(i => liveAt(i)).sort((a, b) => liveAt(b) - liveAt(a));

  // listing quality
  const imgs = items.map(i => i.images);
  const listing = {
    avgImages: round(mean(imgs), 1), medianImages: round(median(imgs), 0),
    oneOrNoImage: share(items.filter(i => i.images <= 1).length, n),
    sixPlusImages: share(items.filter(i => i.images >= 6).length, n),
  };

  /* ---------------------------------------------------------------- the claims, by rule
     Each claim: { k: rule, t: text, g: grade }. Grades: 'page' seen on the store's pages, 'feed'
     read from its catalogue, 'advertised' stated by the store but not tested, 'unknown' not
     knowable from outside. Rules fire only with enough products to support them. */
  const claims = [];
  const say = (k, t, g) => claims.push({ k, t, g });
  const sharePct = share(onSale.length, core.length), smallPct = share(small.length, core.length), markedPct = share(markedDown.length, core.length);
  const what = basis === 'single' ? 'single products' : 'products';
  const pctTxt = (x) => `${round(x * 100, 0)}%`;
  const short = (t) => { const s = String(t).split('|')[0].trim(); return s.length > 48 ? s.slice(0, 47) + '…' : s; };
  const saleTypical = pctTxt(median(onSale.map(i => i.discount)) || 0);
  const lo = (xs) => Math.max(1, round(Math.min(...xs) * 100, 0)), hi = (xs) => Math.max(1, round(Math.max(...xs) * 100, 0));
  const rangeTxt = (xs) => (lo(xs) === hi(xs) ? `${lo(xs)}%` : `${lo(xs)}–${hi(xs)}%`);
  const smallRange = small.length ? rangeTxt(smallDepths) : null;
  const spread = depths.length >= 4 ? quantile(depths, .75) - quantile(depths, .25) : 1;
  const standing = markedPct >= 80 && markedDown.length >= 6 && spread <= 0.03;
  const smallNote = small.length ? ` ${small.length} more ${small.length === 1 ? 'has a small markdown' : 'have small markdowns'} of ${smallRange}.` : '';

  // 1. markdowns on product pages
  if (withheld) say('markdowns', `Prices on ${mismatched} of ${verify.checked} product pages differ from the store's catalogue feed, so markdown figures are withheld for this store.`, 'page');
  else if (standing) say('markdowns', `Almost every one of the ${what} shows a crossed-out price at about the same depth (${pctTxt(median(depths))}). That usually means a standing list price rather than a sale; only daily tracking shows whether it ever changes.`, priceGrade);
  else if (sharePct >= 50 && core.length >= 5) say('markdowns', `${onSale.length} of ${core.length} ${what} are on sale, more than 10% off and typically ${saleTypical}. When most of the range is on sale, the discount is effectively the regular price.${smallNote}`, priceGrade);
  else if (smallPct >= 50 && core.length >= 4) say('markdowns', `Most ${what} sit ${smallRange} under their crossed-out price: a steady small gap rather than a sale.${onSale.length ? ` ${onSale.length} ${onSale.length === 1 ? 'is' : 'are'} on sale at more than 10% off, typically ${saleTypical}.` : ''}`, priceGrade);
  else if (onSale.length) say('markdowns', `${onSale.length} of ${core.length} ${what} are on sale at more than 10% off, typically ${saleTypical}.${smallNote}`, priceGrade);
  else if (small.length) say('markdowns', `No product page shows a sale: ${small.length} of ${core.length} ${what} have small markdowns of ${smallRange}, and the rest show no crossed-out price.`, priceGrade);
  else say('markdowns', `None of the ${core.length} ${what} shows a crossed-out price on its page.`, priceGrade);

  // 2. codes and offers, which product pages never show
  // prices in the store's own currency, dates as people write them
  const moneyFmt = (() => { try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: found.currency || 'XXX', maximumFractionDigits: 0 }); } catch { return null; } })();
  const money = (v) => (moneyFmt && found.currency ? moneyFmt.format(v) : String(round(v, 0)));
  const dateTxt = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const quoteBit = (t) => `“${t.length > 90 ? t.slice(0, 89) + '…' : t}”`;
  if (!home.read) say('codes', `We could not read the homepage, so site-wide codes and offers are unknown. A store can discount through codes without changing a single product price.`, 'unknown');
  else if (codes.length) {
    const more = codes.length > 1 ? ` (and ${codes.slice(1).map(c => c.code).join(', ')})` : '';
    say('codes', `The homepage advertises the code ${codes[0].code}${more}: ${quoteBit(codes[0].text)}. Not tested at checkout.`, 'advertised');
  }
  if (home.read && offers.length) say('offers', `The homepage also advertises: ${offers.slice(0, 2).map(o => quoteBit(o.text)).join(' and ')}.`, 'advertised');
  if (home.read && !codes.length && !offers.length) {
    if (!markedDown.length && !withheld) say('codes', `No codes or offers are advertised on the homepage either, so the range sells at its list prices as far as a visitor can see.`, 'page');
    else say('codes', `No codes or offers are advertised on the homepage.`, 'page');
  }

  // 3. bundles, at the saving they really give
  if (checkedB.length) {
    const typical = round(median(checkedB.map(midSaving)) * 100, 0);
    say('bundles', `${checkedB.length} of ${bundles.length} bundles were checked against the items inside them: typically ${typical}% cheaper than buying those items separately.`, 'feed');
  }
  if (inflated.length) {
    const below = (i) => i.sizesUncertain
      ? `${round(Math.max(0, i.realSavingMin) * 100, 0)}–${pctTxt(i.realSavingMax)} below its items, depending on their sizes (${money(i.price)} against ${money(i.itemsMin)}–${money(i.itemsMax)})`
      : `${pctTxt(Math.max(0, i.realSaving))} below its items (${money(i.price)} against ${money(i.itemsTotal)})`;
    const ex = inflated.slice(0, 2).map(i => `“${short(i.title)}” shows ${pctTxt(i.discount)} off, but is ${below(i)}`).join('; ');
    say('bundle-claims', `${inflated.length} ${inflated.length === 1 ? 'bundle shows' : 'bundles show'} a bigger saving than ${inflated.length === 1 ? 'it gives' : 'they give'}: ${ex}.`, 'feed');
  }
  if (dearer.length) {
    const ex = dearer.slice(0, 2).map(i => `“${short(i.title)}” (${money(i.price)} against ${money(i.itemsMax)} for its items at their dearest)`).join('; ');
    say('bundle-dearer', `${dearer.length} ${dearer.length === 1 ? 'bundle costs' : 'bundles cost'} more than buying ${dearer.length === 1 ? 'its' : 'their'} items separately: ${ex}.`, 'feed');
  }
  if (uncheckedB.length) say('bundles-unchecked', `${uncheckedB.length} ${uncheckedB.length === 1 ? 'bundle’s' : 'bundles’'} crossed-out ${uncheckedB.length === 1 ? 'price' : 'prices'} could not be checked, because the items inside could not be identified.`, 'unknown');

  // 4. multi-packs
  if (packItems.length && packSavings.length) say('packs', `${packItems.length} ${packItems.length === 1 ? 'product sells' : 'products sell'} multi-packs at ${rangeTxt(packSavings)} off per unit.`, 'feed');
  // 5. free gifts
  if (freebies.length) say('gifts', `${freebies.length} free gift ${freebies.length === 1 ? 'item' : 'items'} (priced at zero) ${freebies.length === 1 ? 'is' : 'are'} in the catalogue, usually handed out with orders. They are left out of every figure.`, 'feed');
  // 6. stock
  const outItems = items.filter(i => i.variantsAvailable === 0);
  if (outItems.length && outItems.length <= 3) say('stock', `Sold out: ${outItems.map(i => short(i.title)).join('; ')}.`, 'feed');
  else if (outItems.length) say('stock', `${outItems.length} of ${n} products are fully sold out.`, 'feed');
  if (soldOutSizes.length && soldOutSizes.length <= 3) say('sizes', `Some sizes are sold out: ${soldOutSizes.map(x => `${short(x.title)} (${x.sizes.join(', ')})`).join('; ')}.`, 'feed');
  // 7. launches
  if (launches && newest.length) {
    const latest = newest[0], when = dateTxt(liveAt(latest));
    const pace = launches.perMonth && launches.last30 >= 5 && launches.last30 > launches.perMonth * 1.5 ? ` Launch pace is up: ${launches.last30} in 30 days, against ${launches.perMonth} a month over the past year.` : '';
    say('launches', `Latest launch: ${short(latest.title)}, live ${when}. ${launches.last30} new in 30 days, ${launches.last90} in 90.${pace}`, 'feed');
  }
  // 8. categories, pricing habits, mix (only with enough products to mean something)
  const hotType = types.filter(t => t.type !== 'Uncategorised' && t.count >= 5 && t.base >= 4).sort((a, b) => b.onSale - a.onSale)[0];
  if (hotType && hotType.onSale > sharePct + 10) say('category', `Sales are concentrated in ${hotType.type}: ${hotType.onSale}% on sale, against ${sharePct}% overall.`, priceGrade);
  const charmN = core.filter(i => /9/.test(priceEnding(i.price))).length;
  if (core.length >= 10 && charmN / core.length >= 0.5) say('charm', `${charmN} of ${core.length} ${what} are priced ending in 9 or 99.`, 'feed');
  if (bundles.length >= 3) say('mix', `Bundles make up ${bundles.length} of the ${n} products.`, 'feed');

  const quote = claims.filter(c => c.g === 'page' || c.g === 'feed').map(c => c.t);
  const caveats = claims.filter(c => c.g === 'advertised' || c.g === 'unknown').map(c => c.t);

  return {
    ok: true, supported: true,
    store: { host, name: found.name || host.replace(/^www\./, ''), platform: found.platform, currency: found.currency || null, url: found.base,
      homepageTitle: home.title || null },
    counts: {
      products: n, available: items.filter(i => i.available).length, onSale: onSale.length, smallMarkdowns: small.length, markedDown: markedDown.length,
      singles: singles.length, bundles: bundles.length, freebies: freebies.length, addons: addons.length, basis, discountBase: core.length, smallStore: small_,
      newLast30: launches ? launches.last30 : 0,
      variants, variantsAvailable, fullyOut, partlyOut,
      types: byType.size, vendors: new Set(items.map(i => i.vendor).filter(Boolean)).size,
    },
    price: {
      min: round(Math.min(...prices), 2), p10: coreLo, p25: round(quantile(prices, .25), 0),
      median: round(median(prices), 2), p75: round(quantile(prices, .75), 0), p90: coreHi,
      max: round(Math.max(...prices), 2), mean: round(mean(prices), 0), coreCount, coreBase: core.length,
      variantSpread: round(median(spreads), 2), multiVariant: share(spreads.length, n),
    },
    discount: {
      share: sharePct, smallShare: smallPct, markedShare: markedPct, saleMin: SALE_MIN * 100,
      saleMedian: round((median(onSale.map(i => i.discount)) || 0) * 100, 1),
      smallMin: small.length ? round(Math.min(...smallDepths) * 100, 1) : null, smallMax: small.length ? round(Math.max(...smallDepths) * 100, 1) : null,
      median: round((median(depths) || 0) * 100, 1), mean: round((mean(depths) || 0) * 100, 1),
      max: round(Math.max(0, ...depths) * 100, 1), bins: discountBins,
      medianSaving: round(median(savings), 0), totalListSaving: round(savings.reduce((a, b) => a + b, 0), 0),
      variantShare: share(core.reduce((a, i) => a + i.variantsOnSale, 0), core.reduce((a, i) => a + i.variants, 0)),
      standing, withheld, grade: priceGrade,
    },
    promos: { homepageRead: !!home.read, robots: !!home.robots, codes, offers },
    verify,
    bands, endings, points, types: types.slice(0, 12),
    tags: counted(items.flatMap(i => i.tags), 16),
    vendors: counted(items.map(i => i.vendor).filter(Boolean), 6),
    options: counted(items.flatMap(i => i.options), 6).map(o => ({ ...o, share: share(o.count, n) })),
    bundles: { count: bundles.length, share: share(bundles.length, n), medianPrice: round(median(bundles.map(i => i.price)), 0),
      singleMedianPrice: round(median(singles.map(i => i.price)), 0), saleDepth: saleDepth(bundles), singleSaleDepth: saleDepth(singles),
      withSaving: bundles.filter(i => i.discount > 0).length, checked: checkedB.length, inflated: inflated.length, dearer: dearer.length,
      realMedian: checkedB.length ? round(median(checkedB.map(midSaving)) * 100, 1) : null, rows: bundleRows },
    packs: { count: packItems.length, min: packSavings.length ? round(Math.min(...packSavings) * 100, 1) : null, max: packSavings.length ? round(Math.max(...packSavings) * 100, 1) : null,
      rows: packItems.slice(0, 8).map(i => ({ title: i.title, url: i.url, single: round(i.price, 2), packs: i.packs.map(p => ({ n: p.n, price: round(p.price, 2), perUnit: round(p.perUnitSaving * 100, 1), available: p.available })) })) },
    freebies: freebies.slice(0, 12).map(i => i.title),
    launches, listing,
    stock: { variantRate: share(variantsAvailable, variants), productRate: share(items.filter(i => i.available).length, n), fullyOut, partlyOut, soldOutSizes: soldOutSizes.slice(0, 8) },
    claims, quote, caveats,
    insights: claims.map(c => c.t),
    // one compact row per product for the "every product" map: singles first, each group by price
    map: [...singles, ...bundles].slice(0, 1000).sort((x, y) => (x.kind === y.kind ? x.price - y.price : x.kind === 'single' ? -1 : 1))
      .map(i => ({ t: i.title.slice(0, 70), p: round(i.price, 2), d: round(i.discount * 100, 1), k: i.kind === 'bundle' ? 'b' : 's', a: i.available ? 1 : 0,
        n: found.hasDates && liveAt(i) && now - liveAt(i) < 30 * DAY ? 1 : 0, z: i.size || undefined,
        r: i.components ? round(midSaving(i) * 100, 1) : undefined })),
    deepest: [...believable].sort((a, b) => b.discount - a.discount).slice(0, 8).map(pick),
    newest: newest.slice(0, 8).map(pick),
    outOfStock: items.filter(i => !i.available).slice(0, 8).map(pick),
    priciest: [...core].sort((a, b) => b.price - a.price).slice(0, 5).map(pick),
    mostVariants: [...items].sort((a, b) => b.variants - a.variants).filter(i => i.variants > 1).slice(0, 5).map(pick),
    method: { platform: found.platform, requests: stats.requests, pages: stats.pages, kilobytes: round(stats.bytes / 1024, 0),
      seconds: round((Date.now() - stats.started) / 1000, 1), robots: 'allowed', truncated: !!found.truncated,
      homepage: home.read ? 'read' : home.robots ? 'robots.txt asks us not to' : 'not read',
      source: found.platform === 'Shopify' ? '/products.json, /meta.json, the homepage and a few product pages' : '/wp-json/wc/store/v1/products and the homepage' },
    truncated: !!found.truncated,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Read a store's catalogue without summarising it: { host, found } where found holds the
 * platform, name, currency and every product. Unsupported stores return { host, unsupported }.
 * Used by the daily tracker, which needs the full list to see what changed.
 */
export async function readCatalogue(input, stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() }) {
  const { host, origin } = normaliseSite(input);
  const rules = await loadRobots(origin);
  stats.requests++;
  if (rules.refused) return { host, unsupported: 'refused', refusal: rules.refused };
  let slow = false;
  let found = await shopify(origin, rules, stats).catch((e) => {
    if (e instanceof FetchError && ['blocked', 'unreachable', 'input'].includes(e.code)) throw e;
    if (e instanceof FetchError && ['timeout', 'too-big'].includes(e.code)) slow = true;   // a big Shopify store, not a different platform
    return null;
  });
  if (slow) return { host, unsupported: 'slow' };
  if (found && found.blocked) return { host, unsupported: 'robots' };
  // Shopify refused the feed: don't go on to ask the same server for WooCommerce's
  if (!found && stats.refused) return { host, unsupported: 'refused', refusal: stats.refused };
  if (!found) {
    const w = await woo(origin, rules, stats).catch(() => null);
    if (w && w.blocked) return { host, unsupported: 'robots' };
    found = w;
  }
  if (!found && stats.refused) return { host, unsupported: 'refused', refusal: stats.refused };
  if (!found) return { host, unsupported: 'platform' };
  if (!found.items.length) return { host, unsupported: 'empty' };
  return { host, found, rules };
}

/** Other spellings of an address worth trying when it isn't a shop we can read. */
export function nearbyHosts(host) {
  const h = host.replace(/^www\./, '');
  const m = h.match(/^(.+?)\.(com|in|co\.in|co|store|shop|net|org|co\.uk|io)$/);
  if (!m) return [];
  const [, name, tld] = m;
  const out = new Set();
  if (name.includes('-')) out.add(`${name.replace(/-/g, '')}.${tld}`);
  for (const t of ['com', 'in', 'co.in', 'co', 'store', 'shop']) if (t !== tld) out.add(`${name}.${t}`);
  return [...out].slice(0, 6);
}

/** A quick, robots-respecting check that an address is a Shopify shop: its name, or null. */
async function probeShop(host) {
  try {
    const origin = `https://${host}`;
    const rules = await loadRobots(origin);
    if (!isAllowed(rules, '/products.json')) return null;
    const r = await safeGet(`${origin}/products.json?limit=1`, { maxBytes: 512 * 1024, timeoutMs: 4000 });
    const d = r && r.status === 200 ? json(r.body) : null;
    if (!d || !Array.isArray(d.products)) return null;
    const m = await safeGet(`${origin}/meta.json`, { maxBytes: 64 * 1024, timeoutMs: 3000 }).catch(() => null);
    const meta = m && m.status === 200 ? json(m.body) : null;
    return { host: new URL(r.url).host.replace(/^www\./, ''), name: meta && meta.name ? String(meta.name).slice(0, 80) : null };
  } catch { return null; }
}

/**
 * The whole lookup. Returns the analysis, or { ok: true, supported: false, reason, message } for
 * a store we can't read, and throws FetchError for bad input or an unreachable site. When the
 * address isn't a shop, nearby spellings are tried and offered, never silently analysed.
 */
export async function collect(input) {
  const stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() };
  const messages = {
    robots: 'This store asks automated tools not to read its catalogue, so we don’t.',
    platform: 'We can read Shopify and WooCommerce stores instantly. This address isn’t one of those, and may not be the business you meant.',
    empty: 'This store’s public catalogue is empty or switched off.',
    slow: 'This store’s catalogue is very large and took too long to read just now. Try again in a minute.',
    refused: 'This store’s website turned our reader away just now, so we couldn’t read its catalogue. That says nothing about the store itself.',
  };
  const suggest = async (host) => {
    const tries = await Promise.all(nearbyHosts(host).map(probeShop));
    return tries.find(Boolean) || null;
  };
  let r;
  try { r = await readCatalogue(input, stats); }
  catch (e) {
    if (e instanceof FetchError && e.code === 'unreachable') {
      const host = normaliseSite(input).host;
      const s = await suggest(host);
      if (s) return { ok: true, supported: false, reason: 'platform', host, suggestion: s, message: `We couldn’t reach ${host}.` };
    }
    throw e;
  }
  if (r.unsupported) {
    const s = r.unsupported === 'platform' ? await suggest(r.host) : null;
    return { ok: true, supported: false, reason: r.unsupported, host: r.host, message: messages[r.unsupported],
      ...(r.refusal ? { answered: r.refusal.status, refusedPath: r.refusal.path, retryAfter: r.refusal.retryAfter } : {}),
      ...(s ? { suggestion: s } : {}) };
  }
  classifyCatalogue(r.found.items);
  const front = await readStorefront(r.found.base, r.rules, r.found.items, r.found.platform, stats);
  return summarise(r.host, r.found, stats, front);
}
