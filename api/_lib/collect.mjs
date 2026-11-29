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
const DAY = 864e5;
const BUNDLE = /\b(combo|kit|set of|gift set|bundle|pack of|duo|trio|value pack|regime|routine)\b/i;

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
  const items = products.map((p) => {
    const vs = Array.isArray(p.variants) ? p.variants : [];
    const priced = vs.map(v => ({ price: parseFloat(v.price), compareAt: parseFloat(v.compare_at_price) || null, available: v.available !== false }))
      .filter(v => Number.isFinite(v.price) && v.price > 0);
    if (!priced.length) return null;
    const cheapest = priced.reduce((a, b) => (b.price < a.price ? b : a));
    const tags = Array.isArray(p.tags) ? p.tags : String(p.tags || '').split(',');
    return item({
      title: p.title, handle: p.handle, url: `${base}/products/${encodeURIComponent(p.handle)}`, type: p.product_type,
      price: cheapest.price, compareAt: cheapest.compareAt, available: priced.some(v => v.available),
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
  return {
    platform: 'Shopify', base, items, truncated,
    name: meta && meta.name ? String(meta.name).slice(0, 80) : null,
    currency: meta && meta.currency ? String(meta.currency).slice(0, 3) : null,
    hasDates: true,
  };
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

function summarise(host, found, stats) {
  const items = found.items, n = items.length, now = Date.now();
  const prices = items.map(i => i.price);
  const onSale = items.filter(i => i.discount > 0);
  // Discounts this deep are almost always data slips in the store (a bundle's list price, a test
  // product), so they count towards "on sale" but stay out of the headline list.
  const believable = onSale.filter(i => i.discount <= MAX_BELIEVABLE && !/\btest\b/i.test(i.title));
  const depths = onSale.map(i => i.discount);
  const pick = (i) => ({ title: i.title, url: i.url, price: round(i.price, 2), compareAt: round(i.compareAt, 2),
    discount: round(i.discount * 100, 1), available: i.available, createdAt: i.createdAt, image: i.image,
    variants: i.variants, type: i.type });

  // variants and stock
  const variants = items.reduce((a, i) => a + i.variants, 0);
  const variantsAvailable = items.reduce((a, i) => a + i.variantsAvailable, 0);
  const fullyOut = items.filter(i => i.variantsAvailable === 0).length;
  const partlyOut = items.filter(i => i.variantsAvailable > 0 && i.variantsAvailable < i.variants).length;

  // price structure
  const edges = bandEdges(prices);
  const bands = edges.map((lo, k) => {
    const inBand = items.filter(i => bandOf(edges, i.price) === k);
    const sale = inBand.filter(i => i.discount > 0);
    return { from: lo, to: edges[k + 1] ?? null, count: inBand.length, onSale: share(sale.length, inBand.length),
      medianDiscount: round((median(sale.map(i => i.discount)) || 0) * 100, 1) };
  });
  const endings = counted(items.map(i => priceEnding(i.price)), 8).map(e => ({ ...e, share: share(e.count, n) }));
  const points = counted(items.map(i => String(Math.round(i.price))), 8).map(p => ({ price: Number(p.label), count: p.count, share: share(p.count, n) }));
  const spreads = items.filter(i => i.variants > 1).map(i => i.variantMax / i.variantMin);

  // discount depth distribution
  const bins = [[0, 0.1], [0.1, 0.2], [0.2, 0.3], [0.3, 0.4], [0.4, 0.5], [0.5, 1.01]];
  const discountBins = bins.map(([lo, hi]) => ({ from: Math.round(lo * 100), to: hi > 1 ? null : Math.round(hi * 100),
    count: onSale.filter(i => i.discount > lo - 1e-9 && i.discount < hi).length }));
  const savings = onSale.map(i => i.compareAt - i.price);

  // categories
  const byType = new Map();
  for (const i of items) { const t = i.type || 'Uncategorised'; if (!byType.has(t)) byType.set(t, []); byType.get(t).push(i); }
  const types = [...byType.entries()].map(([type, list]) => {
    const sale = list.filter(i => i.discount > 0);
    return { type, count: list.length, share: share(list.length, n), medianPrice: round(median(list.map(i => i.price)), 0),
      onSale: share(sale.length, list.length), medianDiscount: round((median(sale.map(i => i.discount)) || 0) * 100, 1),
      inStock: share(list.filter(i => i.available).length, list.length),
      new90: found.hasDates ? list.filter(i => i.createdAt && now - Date.parse(i.createdAt) < 90 * DAY).length : null };
  }).sort((a, b) => b.count - a.count);

  // bundles vs single products
  const bundles = items.filter(i => BUNDLE.test(i.title));
  const singles = items.filter(i => !BUNDLE.test(i.title));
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
  const bDepth = saleDepth(bundles), sDepth = saleDepth(singles);
  if (bundles.length >= 5 && Math.abs(bDepth - sDepth) >= 5) bundles.saleDepthGap = `Bundles are discounted ${bDepth > sDepth ? 'deeper' : 'less'} than single products: typically ${bDepth}% off against ${sDepth}%.`;
  const sharePct = share(onSale.length, n);
  if (sharePct >= 50) insights.push(`${sharePct}% of the range is discounted. When most products are on sale, the discount is effectively the regular price.`);
  else if (sharePct > 0) insights.push(`Discounts are selective: ${sharePct}% of products are marked down, typically by ${round((median(depths) || 0) * 100, 0)}%.`);
  else insights.push('Nothing is marked down: they hold list price across the range.');
  const hotType = types.filter(t => t.count >= 5).sort((a, b) => b.onSale - a.onSale)[0];
  if (hotType && hotType.onSale > sharePct + 10) insights.push(`Discounting is concentrated in ${hotType.type}: ${hotType.onSale}% on sale, against ${sharePct}% overall.`);
  const charm = endings.filter(e => /9/.test(e.label)).reduce((a, e) => a + e.share, 0);
  if (charm >= 50) insights.push(`${round(charm, 0)}% of prices end in 9 or 99: classic charm pricing.`);
  if (launches && launches.perMonth && launches.last30 >= 5 && launches.last30 > launches.perMonth * 1.5) insights.push(`Launch pace is up: ${launches.last30} new products in 30 days, against ${launches.perMonth} a month over the past year.`);
  if (fullyOut / n >= 0.15) insights.push(`${share(fullyOut, n)}% of products are fully out of stock.`);
  if (bundles.saleDepthGap) insights.push(bundles.saleDepthGap);
  if (bundles.length >= 5) insights.push(`${bundles.length} bundles and sets make up ${share(bundles.length, n)}% of the range.`);

  return {
    ok: true, supported: true,
    store: { host, name: found.name || host.replace(/^www\./, ''), platform: found.platform, currency: found.currency || null, url: found.base },
    counts: {
      products: n, available: items.filter(i => i.available).length, onSale: onSale.length,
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
      share: sharePct, median: round((median(depths) || 0) * 100, 1), mean: round((mean(depths) || 0) * 100, 1),
      max: round(Math.max(0, ...depths) * 100, 1), bins: discountBins,
      medianSaving: round(median(savings), 0), totalListSaving: round(savings.reduce((a, b) => a + b, 0), 0),
      variantShare: share(items.reduce((a, i) => a + i.variantsOnSale, 0), variants),
    },
    bands, endings, points, types: types.slice(0, 12),
    tags: counted(items.flatMap(i => i.tags), 16),
    vendors: counted(items.map(i => i.vendor).filter(Boolean), 6),
    options: counted(items.flatMap(i => i.options), 6).map(o => ({ ...o, share: share(o.count, n) })),
    bundles: { count: bundles.length, share: share(bundles.length, n), medianPrice: round(median(bundles.map(i => i.price)), 0),
      singleMedianPrice: round(median(singles.map(i => i.price)), 0), saleDepth: saleDepth(bundles), singleSaleDepth: saleDepth(singles) },
    launches, activity, listing,
    stock: { variantRate: share(variantsAvailable, variants), productRate: share(items.filter(i => i.available).length, n), fullyOut, partlyOut },
    insights: insights.slice(0, 7),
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
