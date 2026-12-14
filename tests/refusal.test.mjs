// A store that turns the reader away must be reported as a refusal, never as "not Shopify",
// and the reader must back off: no WooCommerce probe, no nearby-address guesses, and a short
// Retry-After is waited out once. The store's answers are faked; nothing touches the network.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Module mocking needs `node --test --experimental-test-module-mocks` (run the suite that way to include these).
const canMock = typeof mock.module === 'function';
const real = await import('../api/_lib/safe-fetch.mjs');
let answer = () => ({ status: 404, headers: {}, body: '' });
const calls = [];
if (canMock) mock.module('../api/_lib/safe-fetch.mjs', {
  exports: {
    ...real,
    safeGet: async (url) => { calls.push(new URL(url).pathname); return { url, ...answer(new URL(url)) }; },
  },
});
const { collect } = canMock ? await import('../api/_lib/collect.mjs') : {};
const skip = canMock ? false : 'needs --experimental-test-module-mocks';

const products = JSON.stringify({ products: [{ id: 1, title: 'Pan', handle: 'pan', variants: [{ price: '100.00', available: true }] }] });

test('a 429 on the product feed is a refusal, with no further probing', { skip }, async () => {
  calls.length = 0;
  answer = (u) => u.pathname === '/products.json' ? { status: 429, headers: { 'retry-after': '60' }, body: 'Too many' } : { status: 404, headers: {}, body: '' };
  const r = await collect('refuser.example');
  assert.equal(r.supported, false);
  assert.equal(r.reason, 'refused');
  assert.equal(r.answered, 429);
  assert.equal(r.refusedPath, '/products.json');
  assert.equal(r.retryAfter, 60);
  assert.ok(!r.suggestion, 'no guesses at other addresses');
  assert.deepEqual(calls, ['/robots.txt', '/products.json'], 'robots, one feed request, nothing else');
});

test('a 429 on robots.txt stops the lookup before the catalogue is asked for', { skip }, async () => {
  calls.length = 0;
  answer = () => ({ status: 429, headers: {}, body: '' });
  const r = await collect('refuser.example');
  assert.equal(r.reason, 'refused');
  assert.equal(r.refusedPath, '/robots.txt');
  assert.deepEqual(calls, ['/robots.txt']);
});

test('a short Retry-After is waited out once, then the read goes ahead', { skip }, async () => {
  calls.length = 0;
  let feedAsks = 0;
  answer = (u) => {
    if (u.pathname !== '/products.json') return { status: 404, headers: {}, body: '' };
    feedAsks++;
    return feedAsks === 1 ? { status: 429, headers: { 'retry-after': '1' }, body: '' } : { status: 200, headers: {}, body: u.searchParams.get('page') === '1' ? products : '{"products":[]}' };
  };
  const r = await collect('slowdown.example');
  assert.notEqual(r.reason, 'refused');
  assert.equal(calls.filter((p) => p === '/products.json').length >= 2, true);
});

test('a store that is simply not a shop is still reported as such', { skip }, async () => {
  answer = () => ({ status: 404, headers: {}, body: '' });
  const r = await collect('notashop.example');
  assert.equal(r.reason, 'platform');
});
