// Regression test for the Facecraft case: Rival Watch once told a prospect that 15 of their 16
// products were "on sale at 20% off" when only three were marked down, by 5 to 10%. The fixture is
// their public catalogue as read on 3 Dec 2026, so this test does not depend on the live store.
// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shopifyItems, summarise } from '../api/_lib/collect.mjs';

const { products } = JSON.parse(fs.readFileSync(new URL('./fixtures/facecraft-products-2026-12-03.json', import.meta.url)));
const base = 'https://thefacecraftproject.com';
const found = { platform: 'Shopify', base, items: shopifyItems(base, products), name: 'The Facecraft Project', currency: 'INR', truncated: false, hasDates: true };
const r = summarise('thefacecraftproject.com', found);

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

test('the depth chart uses the same boundary as the tiers', () => {
  assert.equal(r.discount.bins[0].count, 3, 'up to 10%: Soft, Nourish, Clean');
  assert.equal(r.discount.bins.slice(1).reduce((a, b) => a + b.count, 0), 2, 'over 10%: Exfoliate, Restore');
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

test('does not say the discount is effectively the regular price', () => {
  assert.ok(!r.insights.some((t) => /effectively the regular price/i.test(t)), r.insights.join('\n'));
  assert.ok(r.insights.some((t) => /steady small gap rather than a sale/i.test(t)), r.insights.join('\n'));
});

test('does not claim bundles are cheaper than their items bought separately', () => {
  assert.ok(!r.insights.some((t) => /priced below their items bought separately/i.test(t)));
  assert.ok(r.insights.some((t) => /crossed-out price, and charge typically/i.test(t)));
});
