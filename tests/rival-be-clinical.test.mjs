// Be Clinical, audited by hand on 3 Dec 2026 (catalogue, storefront and live pages). The first
// version of Rival Watch said "No real sales" here while the homepage advertised a 20% code,
// counted the "PlumpX and Neck Repair" duo as a single product, and took two bundles' crossed-out
// prices at face value. Expected values below are the audit's.
// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStore, assertInvariants } from './helpers.mjs';

const { found, report: r } = loadStore({
  host: 'be-clinical.com', name: 'Be Clinical',
  products: 'be-clinical-products-2026-12-03.json', home: 'be-clinical-home-2026-12-03.html',
});
const item = (start) => found.items.find((i) => i.title.startsWith(start));
const row = (start) => r.bundles.rows.find((b) => b.title.startsWith(start));

test('13 single products, 10 bundles, 8 free gifts left out', () => {
  assert.equal(r.counts.singles, 13);
  assert.equal(r.counts.bundles, 10);
  assert.equal(r.counts.freebies, 8);
  assert.equal(r.counts.products, 23);
  assert.equal(r.bundles.share, 43.5);
});

test('the PlumpX and Neck Repair duo is a bundle, found from the names in its title', () => {
  assert.equal(item('PlumpX and Neck Repair').kind, 'bundle');
  assert.deepEqual(item('PlumpX and Neck Repair').components.map((c) => c.price).sort(), [1399, 1499]);
});

test('no single product is marked down, and prices match the audit', () => {
  assert.equal(r.counts.markedDown, 0);
  assert.equal(r.price.max, 1599);
  assert.equal(r.price.p75, 1499);
  assert.equal(r.price.median, 1399);
  assert.equal(r.price.p10, 999);
  assert.equal(r.price.p90, 1599);
  assert.equal(r.price.coreCount, 13);
});

test('the homepage code and prepaid offer are reported as advertised, not tested', () => {
  assert.deepEqual(r.promos.codes.map((c) => c.code), ['FLAT20']);
  assert.match(r.promos.codes[0].text, /Get 20% off\. Use code: FLAT20/);
  assert.ok(r.promos.offers.some((o) => /60 off on pre-?paid/i.test(o.text)));
  const codes = r.claims.find((k) => k.k === 'codes');
  assert.equal(codes.g, 'advertised');
  assert.match(codes.t, /Not tested at checkout/);
  assert.ok(!r.quote.some((t) => /FLAT20/.test(t)), 'an advertised code is never in the safe-to-quote list');
});

test('the headline never says the range sells at list price or has no sales', () => {
  assert.ok(!r.insights.some((t) => /list price|no real sales/i.test(t)), r.insights.join('\n'));
  assert.match(r.claims.find((k) => k.k === 'markdowns').t, /None of the 13 single products shows a crossed-out price/);
});

test('bundles are measured against their items: two claim more than they save', () => {
  assert.equal(r.bundles.checked, 10);
  const bb = row('Blemish Balance and FirmX');
  assert.equal(bb.claimed, 22);
  assert.equal(bb.real, 10);
  assert.equal(bb.itemsTotal, 2598);
  assert.equal(bb.check, 'inflated');
  const en = row('Eye & Neck Wrinkle Repair Duo');
  assert.equal(en.claimed, 10);
  assert.equal(en.real, 3.6);
  assert.equal(en.itemsTotal, 2798);
  assert.equal(en.check, 'inflated');
  assert.equal(r.bundles.inflated, 2);
  assert.equal(row('Hand & Hair Care Duo').check, 'matches');
});

test('multi-packs are measured per unit', () => {
  assert.equal(r.packs.count, 4);
  assert.equal(r.packs.min, 10);
  assert.equal(r.packs.max, 15);
});

test('stock: the trio and two Neck Repair packs are sold out', () => {
  assert.ok(r.claims.some((k) => k.k === 'stock' && /FirmX, Neck Repair and PlumpX/.test(k.t)));
  const nr = r.stock.soldOutSizes.find((x) => x.title.startsWith('Neck Repair Skin Tightening Night Cream | 50g'));
  assert.deepEqual(nr.sizes, ['Pack of 2', 'Pack of 3']);
});

test('launches use the date a product went live', () => {
  const duo = r.newest.find((p) => p.title === 'Eye & Neck Wrinkle Repair Duo');
  assert.equal(duo.liveAt.slice(0, 10), '2026-09-14');
  assert.ok(r.newest[0].title.startsWith('SculptX Body Cream for Men'));
});

test('the report obeys every general rule', () => assertInvariants(r, found, 'Be Clinical'));
