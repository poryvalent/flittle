// The Instagram reader's pure rules. The response shapes follow Meta's published Business
// Discovery examples; they have not yet been checked against a live answer with our own token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanHandle, lookupFields, parseLookup, engagementRate, problemOf, refusedField } from '../api/_lib/instagram.mjs';

const answer = {
  business_discovery: {
    username: 'Some.Creator', name: 'Some Creator', biography: 'Food', followers_count: 200000, follows_count: 310, media_count: 842,
    media: {
      data: [
        { id: '1', media_type: 'VIDEO', media_product_type: 'REELS', like_count: 9000, comments_count: 1000, view_count: 410000, timestamp: '2026-12-06T14:05:00+0000', permalink: 'https://www.instagram.com/reel/a/', caption: 'With @brand #ad' },
        { id: '2', media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED', like_count: 3000, comments_count: 1000, timestamp: '2026-12-04T09:00:00+0000', permalink: 'https://www.instagram.com/p/b/' },
        { id: '3', media_type: 'IMAGE', media_product_type: 'FEED', comments_count: 40, timestamp: '2026-12-01T09:00:00+0000', permalink: 'https://www.instagram.com/p/c/' },
        { id: '4', media_type: 'IMAGE', media_product_type: 'FEED', like_count: 100000, comments_count: 20000, timestamp: '2026-11-28T09:00:00+0000', permalink: 'https://www.instagram.com/p/d/' },
      ],
      paging: { cursors: { after: 'QVFIUabc_-=' } },
    },
    id: '17841400000000000',
  },
  id: '17841411111111111',
};

test('a handle is accepted as @name, a bare name or a profile link, and nothing else', () => {
  assert.equal(cleanHandle('@Some.Creator'), 'some.creator');
  assert.equal(cleanHandle('https://www.instagram.com/some_creator/?hl=en'), 'some_creator');
  assert.equal(cleanHandle('instagram.com/name'), 'name');
  assert.equal(cleanHandle('name){id},media'), null);
  assert.equal(cleanHandle('two words'), null);
  assert.equal(cleanHandle(''), null);
  assert.equal(cleanHandle('a'.repeat(31)), null);
});

test('the request asks for the account and its recent posts in one go', () => {
  const f = lookupFields('some.creator', { limit: 5 });
  assert.match(f, /^business_discovery\.username\(some\.creator\)\{username,name,biography,followers_count,follows_count,media_count,media\.limit\(5\)\{/);
  assert.match(f, /like_count,comments_count,view_count/);
});

test('a field Meta refuses is dropped from the next request, and a bad cursor is not sent', () => {
  const f = lookupFields('x', { drop: ['view_count', 'biography'], after: 'abc){evil' });
  assert.ok(!f.includes('view_count') && !f.includes('biography') && !f.includes('after'));
  assert.ok(lookupFields('x', { after: 'QVFIUabc_-=' }).includes('.after(QVFIUabc_-=)'));
  assert.ok(lookupFields('x', { limit: 5000 }).includes('media.limit(50)'));
});

test('an answer becomes one account with its posts, newest first as Meta sent them', () => {
  const a = parseLookup(answer);
  assert.equal(a.handle, 'some.creator');
  assert.deepEqual([a.followers, a.following, a.posts], [200000, 310, 842]);
  assert.deepEqual(a.media.map((m) => m.kind), ['reel', 'carousel', 'photo', 'photo']);
  assert.equal(a.media[0].at, '2026-12-06T14:05:00.000Z');
  assert.equal(a.media[0].views, 410000);
  assert.equal(a.after, 'QVFIUabc_-=');
  assert.equal(parseLookup({ id: '1' }), null);
});

test('a count Meta leaves out is unknown, never zero', () => {
  const a = parseLookup(answer);
  assert.equal(a.media[2].likes, null);
  assert.equal(a.media[1].views, null);
  assert.equal(a.media[2].comments, 40);
});

test('engagement is the median post, so one viral post does not set it, and hidden likes are left out', () => {
  const a = parseLookup(answer);
  const e = engagementRate(a.media, a.followers);
  assert.equal(e.posts, 3);
  assert.equal(e.rate, 0.05);
  assert.equal(engagementRate(a.media.slice(2, 3), a.followers), null);
  assert.equal(engagementRate(a.media, 0), null);
});

test('Meta\'s refusals are told apart: token, allowance, no such account, permission', () => {
  assert.equal(problemOf({ code: 190, message: 'Error validating access token' }), 'token');
  assert.equal(problemOf({ code: 4, message: 'Application request limit reached' }), 'limit');
  assert.equal(problemOf({ code: 110, error_subcode: 2207013, message: 'Invalid user id' }), 'missing');
  assert.equal(problemOf({ code: 100, error_subcode: 2207013, message: 'The user with username: x cannot be found.' }), 'missing');
  assert.equal(problemOf({ code: 10, message: '(#10) Application does not have permission for this action' }), 'permission');
  assert.equal(problemOf({ code: 200, message: '(#200) Requires instagram_basic permission' }), 'permission');
  assert.equal(problemOf({ code: 100, message: '(#100) Tried accessing nonexisting field (view_count)' }), 'request');
  assert.equal(problemOf({ code: 1, message: 'An unknown error occurred' }), 'unknown');
});

test('a refused field is named so it can be dropped', () => {
  assert.equal(refusedField({ code: 100, message: '(#100) Tried accessing nonexisting field (view_count) on node type (IGMedia)' }), 'view_count');
  assert.equal(refusedField({ code: 10, message: 'nonexisting field (x)' }), null);
  assert.equal(refusedField({ code: 100, message: 'something else' }), null);
});
