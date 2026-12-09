// Shared test helpers: load a saved store (catalogue + homepage text) and run the same analysis a
// live lookup runs, with no network. Product-page checks are not replayed offline (verify: null),
// so markdown claims are graded 'feed' in these tests.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { shopifyItems, summarise } from '../api/_lib/collect.mjs';
import { extractPromos, pageTitle } from '../api/_lib/storefront.mjs';

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url);

export function loadStore({ host, products, home = null, name = null, currency = 'INR' }) {
  const { products: rows } = JSON.parse(fs.readFileSync(fixture(products)));
  const base = `https://${host}`;
  const found = { platform: 'Shopify', base, items: shopifyItems(base, rows), name, currency, truncated: false, hasDates: true };
  const front = home
    ? { home: { read: true, title: pageTitle(fs.readFileSync(fixture(home), 'utf8')), ...extractPromos(fs.readFileSync(fixture(home), 'utf8')) }, verify: null }
    : { home: { read: false }, verify: null };
  return { found, report: summarise(host, found, undefined, front), rows };
}

export function readHome(file) { return extractPromos(fs.readFileSync(fixture(file), 'utf8')); }

/** Rules every report must satisfy, whatever the store. */
export function assertInvariants(r, found, label = '') {
  const c = r.counts, at = (m) => `${label}: ${m}`;
  // counts add up
  assert.equal(c.singles + c.bundles, c.products, at('singles + bundles = products'));
  assert.equal(c.products + c.freebies + (c.addons || 0), found.items.length, at('every catalogue item is counted exactly once'));
  assert.equal(c.onSale + c.smallMarkdowns, c.markedDown, at('sales + small markdowns = all markdowns'));
  assert.ok(c.markedDown <= c.discountBase, at('markdowns never exceed the products they are counted on'));
  assert.equal(r.map.length, Math.min(c.products, 1000), at('one map square per product'));
  assert.ok(r.price.coreCount <= r.price.coreBase, at('core range count is within its base'));
  // percentages match their counts
  const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  assert.equal(r.discount.share, pct(c.onSale, c.discountBase), at('sale share matches its count'));
  // the depth chart agrees with the tiers
  assert.equal(r.discount.bins[0].count, c.smallMarkdowns, at('first depth bucket = small markdowns'));
  assert.equal(r.discount.bins.slice(1).reduce((a, b) => a + b.count, 0), c.onSale, at('other buckets = sales'));
  // every claim is graded, and no claim is stronger than its evidence
  const grades = new Set(['page', 'feed', 'advertised', 'unknown']);
  for (const k of r.claims) assert.ok(grades.has(k.g), at(`claim has a grade: ${k.t}`));
  const promoSeen = r.promos.codes.length || r.promos.offers.length;
  for (const k of r.claims) {
    if (/list prices?/i.test(k.t)) {
      assert.ok(r.promos.homepageRead && !promoSeen && !c.markedDown, at(`"list price" only when there are no markdowns, codes or offers: ${k.t}`));
    }
    assert.ok(!/no real sales/i.test(k.t), at(`never "no real sales": ${k.t}`));
    if (k.g === 'advertised') assert.ok(/advertis/i.test(k.t), at(`advertised claims say so: ${k.t}`));
  }
  if (!r.promos.homepageRead) assert.ok(r.claims.some((k) => k.k === 'codes' && k.g === 'unknown'), at('an unread homepage is said to be unknown'));
  // the quote block holds only what was seen or read
  for (const t of r.quote) assert.ok(r.claims.find((k) => k.t === t && (k.g === 'page' || k.g === 'feed')), at(`quote is page or feed: ${t}`));
  // every bundle named in a claim exists, and its real saving has the items behind it
  for (const k of r.claims.filter((x) => x.k === 'bundle-claims')) {
    for (const m of k.t.matchAll(/“([^”]+)”/g)) {
      const name = m[1].replace(/…$/, '');
      assert.ok(found.items.some((i) => i.title.startsWith(name)), at(`named bundle exists: ${name}`));
    }
  }
  for (const b of r.bundles.rows) if (b.real != null) assert.ok(b.items && b.items.length >= 2, at(`real saving has its items: ${b.title}`));
  // no single product is quoted as a bundle item of itself
  for (const i of found.items.filter((x) => x.components)) assert.ok(!i.components.some((x) => x.title === i.title), at(`bundle is not its own item: ${i.title}`));
}
