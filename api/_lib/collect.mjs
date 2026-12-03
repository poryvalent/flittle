// Read a store's public catalogue and analyse it. Shopify first (its /products.json feed is
// public on every store unless the owner turns it off), then WooCommerce's Store API. Anything
// else is reported as unsupported; this does not scrape HTML.
//
// Everything here is derived from what the store itself publishes: prices and list prices per
// variant, stock flags, product types, tags, vendors, option names, image counts, description
// length, and the dates products were created and last updated. No guesses, no benchmarks
// against other stores. Bulky fields (descriptions, image URLs beyond one thumbnail) are reduced
// to numbers as soon as they are read.

import { safeGet, normaliseSite, FetchError } from './safe-fetch.mjs';
import { loadRobots, isAllowed } from './robots.mjs';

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
// Bundles, kits and routines: their crossed-out price is usually the items' total bought
// separately, a standing saving rather than a sale, so they are counted apart from discounts.
const BUNDLE = /\b(combos?|kits?|set of|gift (?:set|box|pack|hamper)|hampers?|bundles?|pack of|duo|trio|value pack|regimen?|routines?)\b|\s\+\s/i;
// Free gifts and samples handed out at checkout are not part of what the store sells.
const FREEBIE = /\b(free gift|freebie|free sample|gift with purchase)\b|\(free\b/i;
const FREEBIE_TAG = /^(free ?gift|freebie|gwp|gift with purchase|free sample|sample)$|freebie/i;
const kindOf = (p) => FREEBIE.test(p.title || '') || (p.tags || []).some((t) => FREEBIE_TAG.test(String(t).trim())) ? 'freebie'
  : BUNDLE.test(p.title || '') || /\b(bundles?|kits?|combos?)\b/i.test(p.type || '') ? 'bundle' : 'single';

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
const words = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').split(/\s+/).filter(Boolean).length;

/** One product reduced to what the analysis needs. Prices in major units of the store's currency. */
function item(p) {
  const discount = p.compareAt && p.compareAt > p.price ? (p.compareAt - p.price) / p.compareAt : 0;
  return {
    title: String(p.title || '').slice(0, 120), handle: p.handle, url: p.url, type: (p.type || '').trim(),
    price: p.price, compareAt: discount ? p.compareAt : null, discount, available: !!p.available,
    kind: kindOf(p), size: p.size || null,
    createdAt: p.createdAt || null, updatedAt: p.updatedAt || null, image: p.image || null,
    vendor: (p.vendor || '').trim(), tags: (p.tags || []).slice(0, 40), options: p.options || [],
    variants: p.variants || 1, variantsAvailable: p.variantsAvailable ?? (p.available ? 1 : 0),
    variantMin: p.variantMin ?? p.price, variantMax: p.variantMax ?? p.price,
    variantsOnSale: p.variantsOnSale ?? (discount ? 1 : 0),
    images: p.images ?? (p.image ? 1 : 0), descWords: p.descWords ?? null,
  };
}

async function shopify(origin, rules, stats) {
  if (!isAllowed(rules, '/products.json')) return { blocked: true };
  const first = await safeGet(`${origin}/products.json?limit=${SHOPIFY_PAGE}&page=1`);
  stats.requests++;
  const data = json(first.body);
  if (first.status !== 200 || !data || !Array.isArray(data.products)) return null;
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
    const priced = vs.map(v => ({ price: parseFloat(v.price), compareAt: parseFloat(v.compare_at_price) || null, available: v.available !== false, title: v.title }))
      .filter(v => Number.isFinite(v.price) && v.price > 0);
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
      // created_at is when the product was added; published_at resets whenever it is republished
      createdAt: p.created_at || p.published_at, updatedAt: p.updated_at || null,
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
  if (first.status !== 200 || !Array.isArray(data)) return null;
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
    if (!Number.isFinite(price) || price <= 0) return null;
    currency = currency || pr.currency_code || null;
    return item({
      title: p.name, handle: p.slug, url: p.permalink, type: p.categories && p.categories[0] && p.categories[0].name,
      price, compareAt: regular > price ? regular : null, available: p.is_in_stock !== false,
      image: p.images && p.images[0] && (p.images[0].thumbnail || p.images[0].src),
      tags: (p.tags || []).map(t => t.name), options: (p.attributes || []).map(a => a.name),
      variants: Array.isArray(p.variations) && p.variations.length ? p.variations.length : 1,
      images: Array.isArray(p.images) ? p.images.length : 0, descWords: words(p.description),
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

export function summarise(host, found, stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() }) {
  const now = Date.now();
  // Free gifts are left out entirely. Bundles stay in the range figures but not in the discount
  // figures, which are read on single products at their main size. A store that sells almost
  // nothing but bundles falls back to all products, and says so.
  const freebies = found.items.filter(i => i.kind === 'freebie');
  const items = found.items.filter(i => i.kind !== 'freebie'), n = items.length;
  const singles = items.filter(i => i.kind === 'single'), bundles = items.filter(i => i.kind === 'bundle');
  const basis = singles.length >= 3 ? 'single' : 'all';
  const core = basis === 'single' ? singles : items;
  const isCore = (i) => basis === 'all' || i.kind === 'single';
  const prices = core.map(i => i.price);
  const markedDown = core.filter(i => i.discount > 0);
  const onSale = markedDown.filter(i => i.discount > SALE_MIN);
  const small = markedDown.filter(i => i.discount <= SALE_MIN);
  const smallDepths = small.map(i => i.discount);
  // Discounts this deep are almost always data slips in the store (a list price left from a
  // bundle, a test product), so they count towards "marked down" but stay out of the headline list.
  const believable = markedDown.filter(i => i.discount <= MAX_BELIEVABLE && !/\btest\b/i.test(i.title));
  const depths = markedDown.map(i => i.discount);
  const pick = (i) => ({ title: i.title, url: i.url, price: round(i.price, 2), compareAt: round(i.compareAt, 2),
    discount: round(i.discount * 100, 1), available: i.available, createdAt: i.createdAt, image: i.image,
    variants: i.variants, type: i.type, kind: i.kind, size: i.size });

  // variants and stock
  const variants = items.reduce((a, i) => a + i.variants, 0);
  const variantsAvailable = items.reduce((a, i) => a + i.variantsAvailable, 0);
  const fullyOut = items.filter(i => i.variantsAvailable === 0).length;
  const partlyOut = items.filter(i => i.variantsAvailable > 0 && i.variantsAvailable < i.variants).length;

  // price structure
  const edges = bandEdges(prices);
  const bands = edges.map((lo, k) => {
    const inBand = core.filter(i => bandOf(edges, i.price) === k);
    const sale = inBand.filter(i => i.discount > SALE_MIN);
    return { from: lo, to: edges[k + 1] ?? null, count: inBand.length, onSale: share(sale.length, inBand.length),
      small: inBand.filter(i => i.discount > 0 && i.discount <= SALE_MIN).length,
      medianDiscount: round((median(sale.map(i => i.discount)) || 0) * 100, 1) };
  });
  const endings = counted(items.map(i => priceEnding(i.price)), 8).map(e => ({ ...e, share: share(e.count, n) }));
  const points = counted(items.map(i => String(Math.round(i.price))), 8).map(p => ({ price: Number(p.label), count: p.count, share: share(p.count, n) }));
  const spreads = items.filter(i => i.variants > 1).map(i => i.variantMax / i.variantMin);

  // discount depth distribution
  // the first edge is the sale threshold, so the chart and the two tiers always agree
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
      new90: found.hasDates ? list.filter(i => i.createdAt && now - Date.parse(i.createdAt) < 90 * DAY).length : null };
  }).sort((a, b) => b.count - a.count);

  // bundles vs single products (classified when the catalogue was read)
  const saleDepth = (list) => round((median(list.filter(i => i.discount > 0).map(i => i.discount)) || 0) * 100, 1);

  // launches and activity (Shopify publishes the dates; WooCommerce's public API does not)
  let launches = null, activity = null;
  if (found.hasDates) {
    const months = [];
    const d = new Date(); d.setUTCDate(1);
    for (let k = 11; k >= 0; k--) {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1));
      months.push({ key: m.toISOString().slice(0, 7), count: 0 });
    }
    const idx = new Map(months.map((m, k) => [m.key, k]));
    for (const i of items) { if (!i.createdAt) continue; const k = idx.get(new Date(i.createdAt).toISOString().slice(0, 7)); if (k != null) months[k].count++; }
    const created = items.map(i => Date.parse(i.createdAt)).filter(Number.isFinite).sort((a, b) => b - a);
    const ago = (days) => created.filter(t => now - t < days * DAY).length;
    const gaps = created.slice(0, 20).map((t, k, a) => (k ? (a[k - 1] - t) / DAY : null)).filter(x => x != null);
    launches = {
      months, last30: ago(30), last90: ago(90), last365: ago(365),
      perMonth: round(ago(365) / 12, 1),
      lastLaunch: created[0] ? new Date(created[0]).toISOString() : null,
      medianGapDays: round(median(gaps), 1),
      oldest: created.length ? new Date(created[created.length - 1]).toISOString() : null,
    };
    // Shopify's updated_at changes on every inventory sync, so it says nothing about how actively
    // a catalogue is managed. It is deliberately not reported.
  }

  // listing quality
  const imgs = items.map(i => i.images);
  // Description length is not reported: many stores keep product copy in fields this feed omits.
  const listing = {
    avgImages: round(mean(imgs), 1), medianImages: round(median(imgs), 0),
    oneOrNoImage: share(items.filter(i => i.images <= 1).length, n),
    sixPlusImages: share(items.filter(i => i.images >= 6).length, n),
  };

  // automatic, data-only observations
  const insights = [];
  const sharePct = share(onSale.length, core.length), smallPct = share(small.length, core.length), markedPct = share(markedDown.length, core.length);
  const what = basis === 'single' ? 'single products' : 'products';
  const pctTxt = (x) => `${round(x * 100, 0)}%`;
  const saleTypical = pctTxt(median(onSale.map(i => i.discount)) || 0);
  const smallRange = small.length ? (round(Math.min(...smallDepths) * 100, 0) === round(Math.max(...smallDepths) * 100, 0) ? pctTxt(smallDepths[0]) : `${round(Math.min(...smallDepths) * 100, 0)}–${pctTxt(Math.max(...smallDepths))}`) : null;
  // the same depth on almost everything is usually a standing list price, not a time-limited sale
  const spread = depths.length >= 4 ? quantile(depths, .75) - quantile(depths, .25) : 1;
  const standing = markedPct >= 80 && markedDown.length >= 4 && spread <= 0.03;
  const smallNote = small.length ? ` ${small.length} more ${small.length === 1 ? 'has a small markdown' : 'have small markdowns'} of ${smallRange}.` : '';
  if (standing) insights.push(`Almost every one of the ${what} shows a crossed-out price at about the same depth (${pctTxt(median(depths))}). That usually means a standing list price rather than a sale. Only daily tracking shows whether it ever changes.`);
  else if (sharePct >= 50) insights.push(`${onSale.length} of ${core.length} ${what} are on sale, more than 10% off and typically ${saleTypical}. When most of the range is on sale, the discount is effectively the regular price.${smallNote}`);
  else if (smallPct >= 50) insights.push(`Most ${what} sit ${smallRange} under their crossed-out price: a steady small gap rather than a sale.${onSale.length ? ` ${onSale.length} ${onSale.length === 1 ? 'is' : 'are'} on sale at more than 10% off, typically ${saleTypical}.` : ''}`);
  else if (onSale.length) insights.push(`Sales are selective: ${onSale.length} of ${core.length} ${what} are more than 10% off, typically ${saleTypical}.${smallNote}`);
  else if (small.length) insights.push(`No real sales: ${small.length} of ${core.length} ${what} have small markdowns of ${smallRange}, and the rest sell at list price.`);
  else insights.push(`Nothing is marked down: the ${what} sell at list price.`);
  const bundleSaving = bundles.filter(i => i.discount > 0);
  if (basis === 'single' && bundleSaving.length) insights.push(`${bundleSaving.length} of ${bundles.length} bundles and kits show a crossed-out price, and charge typically ${saleDepth(bundles)}% below it. The store sets that crossed-out figure; we have not checked it against the items bought separately. These are counted apart from discounts.`);
  const hotType = types.filter(t => t.count >= 5 && t.base >= 4).sort((a, b) => b.onSale - a.onSale)[0];
  if (hotType && hotType.onSale > sharePct + 10) insights.push(`Sales are concentrated in ${hotType.type}: ${hotType.onSale}% on sale, against ${sharePct}% overall.`);
  const charm = endings.filter(e => /9/.test(e.label)).reduce((a, e) => a + e.share, 0);
  if (charm >= 50) insights.push(`${round(charm, 0)}% of prices end in 9 or 99: classic charm pricing.`);
  if (launches && launches.perMonth && launches.last30 >= 5 && launches.last30 > launches.perMonth * 1.5) insights.push(`Launch pace is up: ${launches.last30} new products in 30 days, against ${launches.perMonth} a month over the past year.`);
  if (fullyOut / n >= 0.15) insights.push(`${share(fullyOut, n)}% of products are fully out of stock.`);
  if (bundles.length >= 5) insights.push(`${bundles.length} bundles and sets make up ${share(bundles.length, n)}% of the range.`);

  return {
    ok: true, supported: true,
    store: { host, name: found.name || host.replace(/^www\./, ''), platform: found.platform, currency: found.currency || null, url: found.base },
    counts: {
      products: n, available: items.filter(i => i.available).length, onSale: onSale.length, smallMarkdowns: small.length, markedDown: markedDown.length,
      singles: singles.length, bundles: bundles.length, freebies: freebies.length, basis, discountBase: core.length,
      newLast30: launches ? launches.last30 : 0,
      variants, variantsAvailable, fullyOut, partlyOut,
      types: byType.size, vendors: new Set(items.map(i => i.vendor).filter(Boolean)).size,
    },
    price: {
      min: round(Math.min(...prices), 2), p10: round(quantile(prices, .1), 0), p25: round(quantile(prices, .25), 0),
      median: round(median(prices), 2), p75: round(quantile(prices, .75), 0), p90: round(quantile(prices, .9), 0),
      max: round(Math.max(...prices), 2), mean: round(mean(prices), 0),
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
      standing,
    },
    bands, endings, points, types: types.slice(0, 12),
    tags: counted(items.flatMap(i => i.tags), 16),
    vendors: counted(items.map(i => i.vendor).filter(Boolean), 6),
    options: counted(items.flatMap(i => i.options), 6).map(o => ({ ...o, share: share(o.count, n) })),
    bundles: { count: bundles.length, share: share(bundles.length, n), medianPrice: round(median(bundles.map(i => i.price)), 0),
      singleMedianPrice: round(median(singles.map(i => i.price)), 0), saleDepth: saleDepth(bundles), singleSaleDepth: saleDepth(singles),
      withSaving: bundleSaving.length },
    launches, activity, listing,
    stock: { variantRate: share(variantsAvailable, variants), productRate: share(items.filter(i => i.available).length, n), fullyOut, partlyOut },
    insights: insights.slice(0, 7),
    // one compact row per product for the "every product" map: singles first, each group by price
    map: [...singles, ...bundles].slice(0, 1000).sort((x, y) => (x.kind === y.kind ? x.price - y.price : x.kind === 'single' ? -1 : 1))
      .map(i => ({ t: i.title.slice(0, 70), p: round(i.price, 2), d: round(i.discount * 100, 1), k: i.kind === 'bundle' ? 'b' : 's', a: i.available ? 1 : 0,
        n: found.hasDates && i.createdAt && now - Date.parse(i.createdAt) < 30 * DAY ? 1 : 0, z: i.size || undefined })),
    deepest: [...believable].sort((a, b) => b.discount - a.discount).slice(0, 8).map(pick),
    newest: items.filter(i => i.createdAt).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8).map(pick),
    outOfStock: items.filter(i => !i.available).slice(0, 8).map(pick),
    priciest: [...items].sort((a, b) => b.price - a.price).slice(0, 5).map(pick),
    mostVariants: [...items].sort((a, b) => b.variants - a.variants).filter(i => i.variants > 1).slice(0, 5).map(pick),
    method: { platform: found.platform, requests: stats.requests, pages: stats.pages, kilobytes: round(stats.bytes / 1024, 0),
      seconds: round((Date.now() - stats.started) / 1000, 1), robots: 'allowed', truncated: !!found.truncated,
      source: found.platform === 'Shopify' ? '/products.json and /meta.json' : '/wp-json/wc/store/v1/products' },
    truncated: !!found.truncated,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Read a store's catalogue without summarising it: { host, found } where found holds the
 * platform, name, currency and every product (title, handle, url, type, price, compareAt,
 * discount, available, createdAt and more). Unsupported stores return { host, unsupported }.
 * Used by the daily tracker, which needs the full list to see what changed.
 */
export async function readCatalogue(input, stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() }) {
  const { host, origin } = normaliseSite(input);
  const rules = await loadRobots(origin);
  stats.requests++;
  let slow = false;
  let found = await shopify(origin, rules, stats).catch((e) => {
    if (e instanceof FetchError && ['blocked', 'unreachable', 'input'].includes(e.code)) throw e;
    if (e instanceof FetchError && ['timeout', 'too-big'].includes(e.code)) slow = true;   // a big Shopify store, not a different platform
    return null;
  });
  if (slow) return { host, unsupported: 'slow' };
  if (found && found.blocked) return { host, unsupported: 'robots' };
  if (!found) {
    const w = await woo(origin, rules, stats).catch(() => null);
    if (w && w.blocked) return { host, unsupported: 'robots' };
    found = w;
  }
  if (!found) return { host, unsupported: 'platform' };
  if (!found.items.length) return { host, unsupported: 'empty' };
  return { host, found };
}

/**
 * The whole lookup. Returns the analysis, or { ok: true, supported: false, reason, message } for
 * a store we can't read, and throws FetchError for bad input or an unreachable site.
 */
export async function collect(input) {
  const stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() };
  const r = await readCatalogue(input, stats);
  const messages = {
    robots: 'This store asks automated tools not to read its catalogue, so we don’t.',
    platform: 'We can read Shopify and WooCommerce stores instantly. This one runs on something else.',
    empty: 'This store’s public catalogue is empty or switched off.',
    slow: 'This store’s catalogue is very large and took too long to read just now. Try again in a minute.',
  };
  if (r.unsupported) return { ok: true, supported: false, reason: r.unsupported, host: r.host, message: messages[r.unsupported] };
  return summarise(r.host, r.found, stats);
}
