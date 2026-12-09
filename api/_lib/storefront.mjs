// What a shopper sees, beyond the product feed. Two reads, both public and robots-checked:
//
//   the homepage    its visible text, for site-wide codes and offers ("Use code FLAT20",
//                   "Rs. 60 off prepaid"). Reported as advertised, never as tested: we never
//                   add anything to a cart or try a code at checkout.
//   product pages   a handful of products' own page data (Shopify's /products/<handle>.js), to
//                   confirm the prices the feed gave us are the ones on the page.

import { safeGet } from './safe-fetch.mjs';
import { isAllowed } from './robots.mjs';

const VERIFY_N = 5;

/** The text a visitor can read: scripts, styles, templates and tags removed. */
export function visibleText(html) {
  return String(html || '')
    .replace(/<head\b[\s\S]*?<\/head>/i, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#8377;|&#x20b9;/gi, '₹').replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Codes and offers advertised in a page's visible text. Returns
 *   codes   [{ code, text }]   a code a shopper is told to use, with the sentence around it
 *   offers  [{ kind, text }]   other site-wide offers: % off, amount off, prepaid, free gift, free shipping
 */
export function extractPromos(html) {
  // one line per block of the page (a banner, a button, a heading), so a quote is the banner itself
  const blocks = visibleText(String(html || '').replace(/<(?:br|hr)\b[^>]*>|<\/(?:p|div|li|h[1-6]|a|button|span|section|header|footer|td|label|strong|b|em)>/gi, '\u0001'))
    .split('\u0001').map((b) => b.trim()).filter(Boolean);
  const text = blocks.join('\u0001');
  const around = (i, len) => {
    const start = text.lastIndexOf('\u0001', i) + 1, end = text.indexOf('\u0001', i + len);
    let t = text.slice(start, end < 0 ? text.length : end).trim();
    // a block that is just the code ("FLAT20") borrows the block before it ("Get 20% off. Use code:")
    if (/^["“']?[A-Z][A-Z0-9]{2,15}["”']?$/.test(t) && start > 1) { const prev = text.lastIndexOf('\u0001', start - 2) + 1; t = `${text.slice(prev, start - 1).trim()} ${t}`; }
    return t.length > 160 ? t.slice(0, 159) + '…' : t;
  };
  const codes = new Map();
  // "Use code: FLAT20", "code FLAT20", "coupon WELCOME10", "Apply WELCOME10 at checkout"
  const codeRx = /\b(?:use|apply|enter)?\s*(?:promo\s*|discount\s*|coupon\s*)?code\s*[:\-–]?\s*["“']?([A-Z][A-Z0-9]{2,15})\b|\b(?:use|apply)\s+["“']?([A-Z][A-Z0-9]{3,15})["”']?\s+(?:at checkout|to get|for)/g;
  for (const m of text.replace(/\u0001/g, ' ').matchAll(codeRx)) {
    const code = m[1] || m[2];
    if (!code || /^(CODE|COUPON|OFF|NOW|SHOP|FREE|THE|AND|FOR|USE)$/.test(code)) continue;
    if (!codes.has(code)) codes.set(code, { code, text: around(m.index, m[0].length) });
  }
  const offers = [];
  const seen = new Set();
  // an offer is worded as one ("Get 20% off", "Flat 25% off on combos", "Rs. 60 off on prepaid");
  // a price badge on a product card ("₹499 17% off", "Bestseller 28% off") is not
  const OFFER_WORDS = /\b(get|use|apply|flat|extra|save|sale|sitewide|site-?wide|storewide|on all|on orders?|everything|up ?to|shop for|above|over|min(?:imum)?|orders?|pre-?paid|checkout|free)\b/i;
  const add = (kind, i, len) => {
    const phrase = text.slice(i, i + len).toLowerCase();
    // the code's own sentence already carries its offer, and one banner gives one offer
    const t = around(i, len);
    if (!OFFER_WORDS.test(t.replace(/\b\d+\s*%\s*off\b/gi, '')) || /^(?:[₹$£€]|rs\.?)\s*[\d,.]+\s/i.test(t)) return;
    // free shipping only counts with its threshold ("on orders over ₹499"); a cart nudge has none
    if (kind === 'shipping' && !/\d/.test(t)) return;
    if ([...codes.keys()].some((code) => t.includes(code))) return;
    if (offers.some((o) => o.text.toLowerCase().includes(phrase))) return;
    const key = kind + '|' + t.toLowerCase().replace(/\W+/g, '').slice(0, 60);
    if (seen.has(key)) return;
    seen.add(key); offers.push({ kind, text: t });
  };
  for (const m of text.matchAll(/\b(?:up to\s+|flat\s+|extra\s+|get\s+)?\d{1,2}\s*%\s*off\b/gi)) add('percent', m.index, m[0].length);
  for (const m of text.matchAll(/(?:₹|rs\.?|inr|\$|£|€)\s*\d[\d,]*\s*off\b/gi)) add('amount', m.index, m[0].length);
  for (const m of text.matchAll(/\bpre-?paid\b/gi)) add('prepaid', m.index, m[0].length);
  for (const m of text.matchAll(/\bfree\s+(?:gift|mini|sample)s?\b/gi)) add('gift', m.index, m[0].length);
  for (const m of text.matchAll(/\bfree\s+(?:shipping|delivery)\b/gi)) add('shipping', m.index, m[0].length);
  for (const m of text.matchAll(/\bbuy\s+\d+\s+get\s+\d+\b|\bbogo\b/gi)) add('multibuy', m.index, m[0].length);
  return { codes: [...codes.values()].slice(0, 6), offers: offers.slice(0, 8) };
}

/** Page title, for confirming which business the address belongs to. */
export function pageTitle(html) {
  const m = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? visibleText(m[1]).slice(0, 120) : null;
}

/**
 * Compare a few products' own page data with the feed. Each check is
 *   { title, handle, feed: { price, compareAt }, page: { price, compareAt }, match }
 * Products are picked to cover what the report leans on: marked-down singles first, then bundles,
 * then the rest. Shopify only (WooCommerce's Store API is already the page's own data).
 */
export async function verifyPrices(base, rules, items, stats) {
  const pool = [
    ...items.filter((i) => i.kind === 'single' && i.discount > 0),
    ...items.filter((i) => i.kind === 'bundle'),
    ...items.filter((i) => i.kind === 'single' && !(i.discount > 0)),
  ].filter((i) => i.handle);
  const picks = [...new Set(pool)].slice(0, VERIFY_N);
  const checks = await Promise.all(picks.map(async (i) => {
    const path = `/products/${encodeURIComponent(i.handle)}.js`;
    if (!isAllowed(rules, path)) return null;
    const res = await safeGet(`${base}${path}`, { maxBytes: 1024 * 1024, timeoutMs: 5000 }).catch(() => null);
    stats.requests++;
    let data = null; try { data = res && res.status === 200 ? JSON.parse(res.body) : null; } catch { data = null; }
    if (!data || !Array.isArray(data.variants)) return null;
    stats.bytes += res.body.length;
    // the same main size the feed was read at
    const v = data.variants.find((x) => x.title === (i.size || x.title) && x.available) || data.variants.find((x) => x.available) || data.variants[0];
    const page = { price: v.price / 100, compareAt: v.compare_at_price && v.compare_at_price > v.price ? v.compare_at_price / 100 : null };
    const feed = { price: i.price, compareAt: i.compareAt };
    const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.6);
    return { title: i.title, handle: i.handle, feed, page, match: same(feed.price, page.price) && same(feed.compareAt, page.compareAt) };
  }));
  const done = checks.filter(Boolean);
  return { checked: done.length, matched: done.filter((c) => c.match).length, mismatches: done.filter((c) => !c.match).slice(0, 5) };
}

/** Everything beyond the feed, in parallel. Never throws: a failed read is reported as not read. */
export async function readStorefront(base, rules, items, platform, stats) {
  const home = isAllowed(rules, '/')
    ? safeGet(`${base}/`, { accept: 'text/html', maxBytes: 4 * 1024 * 1024, timeoutMs: 7000 }).then((r) => {
      stats.requests++;
      if (!r || r.status !== 200) return { read: false };
      stats.bytes += r.body.length;
      return { read: true, title: pageTitle(r.body), ...extractPromos(r.body) };
    }).catch(() => ({ read: false }))
    : Promise.resolve({ read: false, robots: true });
  const verify = platform === 'Shopify' ? verifyPrices(base, rules, items, stats).catch(() => ({ checked: 0, matched: 0, mismatches: [] })) : Promise.resolve(null);
  const [h, v] = await Promise.all([home, verify]);
  return { home: h, verify: v };
}
