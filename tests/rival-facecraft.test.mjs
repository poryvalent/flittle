// Facecraft, audited against what the brand's founder told us on 3 Dec 2026: three products at
// 5–10% off. Rival Watch once said 15 of 16 products were "on sale at 20% off". The fixture is
// their public catalogue and homepage text as read that day, so the test needs no network.
// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStore, assertInvariants } from './helpers.mjs';

const { found, report: r } = loadStore({
  host: 'thefacecraftproject.com', name: 'The Facecraft Project',
  products: 'facecraft-products-2026-12-03.json', home: 'facecraft-home-2026-12-03.html',
});

test('splits the range into single products, bundles and a free gift', () => {
  assert.equal(r.counts.singles, 5);
  assert.equal(r.counts.bundles, 10);
  assert.equal(r.counts.freebies, 1);
  assert.equal(r.counts.basis, 'single');
});

test('reads each single product at its main size, not the travel mini', () => {
  const clean = r.deepest.find((p) => p.title.startsWith('Clean'));
  assert.ok(clean, 'Clean face wash is in the markdown list');
  assert.equal(clean.discount, 4.9);
  assert.equal(clean.size, '150ml');
});

test('two tiers: 2 on sale above 10%, 3 small markdowns up to 10%', () => {
  assert.equal(r.counts.onSale, 2);
  assert.equal(r.counts.smallMarkdowns, 3);
  assert.equal(r.discount.saleMedian, 20);
});

test('the tier boundary uses exact figures: Soft at 9.92% and Nourish at 10.01% are small markdowns', () => {
  const tierOf = (title) => {
    const i = found.items.find((x) => x.title.startsWith(title));
    return i.discount > r.discount.saleMin / 100 ? 'sale' : 'small';
  };
  assert.equal(tierOf('Soft – Barrier'), 'small');
  assert.equal(tierOf('Nourish'), 'small');
  assert.equal(tierOf('Exfoliate'), 'sale');
});

test('describes a steady small gap, not "effectively the regular price"', () => {
  assert.ok(!r.insights.some((t) => /effectively the regular price/i.test(t)), r.insights.join('\n'));
  assert.ok(r.insights.some((t) => /steady small gap rather than a sale/i.test(t)), r.insights.join('\n'));
});

test('bundles whose items cannot be identified are said to be unchecked, never cheaper than their items', () => {
  assert.equal(r.bundles.checked, 0);
  assert.ok(!r.insights.some((t) => /below their items bought separately|cheaper than buying/i.test(t)));
  const k = r.claims.find((x) => x.k === 'bundles-unchecked');
  assert.equal(k.g, 'unknown');
  assert.match(k.t, /10 bundles’ crossed-out prices could not be checked/);
});

test('the homepage bundle offer is reported as advertised', () => {
  assert.ok(r.promos.offers.some((o) => /20% OFF on Skin Longevity Bundles/i.test(o.text)));
});

test('the report obeys every general rule', () => assertInvariants(r, found, 'Facecraft'));
