// Reading codes and offers from a homepage's visible text. Offers must be worded as offers;
// a price badge on a product card is not a site-wide offer.
// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readHome } from './helpers.mjs';
import { extractPromos } from '../api/_lib/storefront.mjs';

test('Bombay Shaving: product price badges are not offers, the shipping threshold is', () => {
  const p = readHome('bombayshaving-home-2026-12-03.html');
  assert.ok(!p.offers.some((o) => /^(?:₹|rs)\s*[\d,]+\s+\d+% off$/i.test(o.text)), JSON.stringify(p.offers));
  assert.ok(p.offers.some((o) => /free shipping on orders over ₹499/i.test(o.text)), JSON.stringify(p.offers));
});

test('a code is quoted with its own banner, not the menu around it', () => {
  const p = extractPromos('<nav><a>Skip to content</a><a>Shop all</a></nav><div class="bar"><p>Get 20% off. Use code: FLAT20</p></div><a>Open cart</a>');
  assert.deepEqual(p.codes, [{ code: 'FLAT20', text: 'Get 20% off. Use code: FLAT20' }]);
});

test('a bare code borrows the line before it', () => {
  const p = extractPromos('<p>Use code</p><p><b>WELCOME10</b></p><p>Shop now</p>');
  assert.equal(p.codes[0].code, 'WELCOME10');
});

test('nothing in the page head or scripts is read as an offer', () => {
  const p = extractPromos('<head><title>Flat 50% off everything</title><script>var x = "Use code: HIDDEN99"</script></head><body><p>Our story</p></body>');
  assert.deepEqual(p, { codes: [], offers: [] });
});

test('a cart nudge without a threshold is not a free-shipping offer', () => {
  const p = extractPromos('<p>Spend a little more to earn free shipping!</p>');
  assert.equal(p.offers.length, 0);
});
