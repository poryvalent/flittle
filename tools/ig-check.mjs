#!/usr/bin/env node
// One question, answered first-hand: with our own token and no app review, will Meta's official
// lookup read Instagram accounts we do not manage?
//
//   node tools/ig-check.mjs <token-file> <handle> [handle ...]
//
// It reads our own account first as a control. If that works and the other handles are refused
// for permission, the refusal is about them being someone else's, which means review is needed.
// The token is read from a file and never printed.
import fs from 'node:fs';
import { NEEDED, cleanHandle, lookupFields, parseLookup, engagementRate, problemOf, refusedField } from '../api/_lib/instagram.mjs';

const [file, ...asked] = process.argv.slice(2);
if (!file || !asked.length) {
  console.error('Usage: node tools/ig-check.mjs <token-file> <handle> [handle ...]');
  process.exit(1);
}
let token;
try {
  token = fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).find(Boolean);
} catch {
  console.error(`Could not read a token from ${file}.`);
  process.exit(1);
}
if (!token) { console.error(`${file} is empty.`); process.exit(1); }

const BASE = (process.env.IG_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '')
  + (process.env.IG_GRAPH_VERSION ? `/${process.env.IG_GRAPH_VERSION}` : '');
const safe = (s) => String(s).split(token).join('[token]');
const n = (v) => (v == null ? 'not given' : v.toLocaleString('en-IN'));
const line = (label, text) => console.log(`${label.padEnd(13)}${text}`);
let used = null;

async function graph(path, params = {}) {
  const url = new URL(`${BASE}/${path}`);
  for (const [k, v] of Object.entries({ ...params, access_token: token })) url.searchParams.set(k, v);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    const usage = res.headers.get('x-app-usage');
    if (usage) try { used = Math.max(used ?? 0, ...Object.values(JSON.parse(usage)).filter(Number.isFinite)); } catch { /* not a counter */ }
    const json = await res.json().catch(() => null);
    if (json?.error) return { error: json.error };
    if (!res.ok || !json) return { error: { code: 'network', message: `Meta answered ${res.status} with no readable body` } };
    return { json };
  } catch (e) {
    return { error: { code: 'network', message: safe(e?.message ?? e) } };
  }
}

async function lookup(igId, handle) {
  const drop = [];
  for (;;) {
    const r = await graph(igId, { fields: lookupFields(handle, { limit: 5, drop }) });
    const field = r.error && refusedField(r.error);
    if (field && !drop.includes(field) && drop.length < 4) { drop.push(field); continue; }
    return r.error ? { error: r.error, drop } : { account: parseLookup(r.json), drop };
  }
}

const say = (error) => safe(`${error.message ?? 'no message'}${error.code != null ? ` (code ${error.code}${error.error_subcode ? `, ${error.error_subcode}` : ''})` : ''}`);
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'no date');

function show(a, drop) {
  console.log(`\n@${a.handle}${a.name ? `  ${a.name}` : ''}`);
  console.log(`  ${n(a.followers)} followers · ${n(a.posts)} posts`);
  for (const m of a.media) {
    console.log(`  ${day(m.at).padEnd(7)} ${m.kind.padEnd(9)} likes ${n(m.likes).padEnd(12)} comments ${n(m.comments).padEnd(10)}${m.kind === 'reel' || m.views != null ? ` views ${n(m.views)}` : ''}`);
  }
  if (!a.media.length) console.log('  no recent posts came back');
  const e = engagementRate(a.media, a.followers);
  if (e) console.log(`  typical engagement ${(e.rate * 100).toFixed(2)}% of followers (median of ${e.posts} post${e.posts === 1 ? '' : 's'})`);
  else if (a.media.length) console.log('  engagement not worked out: like counts did not come back');
  if (drop.length) console.log(`  Meta refused these fields, so they are missing above: ${drop.join(', ')}`);
}

line('Token', `read from ${file} (${token.length} characters, not shown)`);

const perms = await graph('me/permissions');
if (perms.error) {
  line('Token', `Meta refused it: ${say(perms.error)}`);
  if (problemOf(perms.error) === 'token') console.log('The token is expired or was copied incompletely. Generate a new one.');
  process.exit(1);
}
const granted = (perms.json.data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission);
const lacking = NEEDED.filter((p) => !granted.includes(p));
line('Permissions', lacking.length ? `missing ${lacking.join(', ')}` : 'all four granted');

const pages = await graph('me/accounts', { fields: 'name,instagram_business_account{id,username}', limit: 100 });
if (pages.error) { line('Pages', `Meta refused the list: ${say(pages.error)}`); process.exit(1); }
const page = (pages.json.data ?? []).find((p) => p.instagram_business_account?.id);
if (!page) {
  line('Our account', 'none found');
  console.log('The token works, but no Facebook Page it can see has an Instagram professional account linked.\nLink the Instagram account to a Page, tick that Page when generating the token, and run this again.');
  process.exit(1);
}
const ig = page.instagram_business_account;
const own = cleanHandle(ig.username);
line('Our account', `@${ig.username ?? 'unknown'} (Page "${page.name}")`);

let control = null;
if (own) {
  control = await lookup(ig.id, own);
  line('Control', control.error ? `our own account was refused: ${say(control.error)}` : `our own account reads fine (${n(control.account.followers)} followers)`);
}

const results = [];
for (const raw of asked) {
  const handle = cleanHandle(raw);
  if (!handle) { console.log(`\n${raw}\n  not a valid Instagram handle, skipped`); continue; }
  if (handle === own) { console.log(`\n@${handle}\n  this is our own account, so it proves nothing about other accounts; skipped`); continue; }
  const r = await lookup(ig.id, handle);
  results.push({ handle, ...r, kind: r.error ? problemOf(r.error) : 'ok' });
  if (r.error) {
    console.log(`\n@${handle}\n  refused: ${say(r.error)}`);
    if (problemOf(r.error) === 'missing') console.log('  Meta finds no public professional account with this handle. It may be personal, private, age-restricted or renamed.');
  } else show(r.account, r.drop);
}

console.log('');
const ok = results.filter((r) => r.kind === 'ok');
const refused = results.filter((r) => r.kind === 'permission');
let code = 1;
if (ok.length) {
  line('Verdict', `Meta answered for ${ok.length} account${ok.length === 1 ? '' : 's'} we do not manage, with our own token. No review is needed for this.`);
  code = 0;
} else if (refused.length && control?.account) {
  line('Verdict', 'Our own account reads, and accounts we do not manage are refused for permission. This needs Meta\'s review.');
  code = 2;
} else if (refused.length) {
  line('Verdict', lacking.length ? `Refused for permission, and the token is missing ${lacking.join(', ')}. Add those and run this again before concluding anything.` : 'Refused for permission, and the control did not read either, so this says nothing yet about review.');
} else if (results.length && results.every((r) => r.kind === 'missing')) {
  line('Verdict', 'None of these handles is a public professional account Meta can find. Try a handle you know is a creator account.');
} else if (results.some((r) => r.kind === 'limit')) {
  line('Verdict', 'Meta says the hourly allowance is used up. Run this again in an hour.');
} else {
  line('Verdict', 'Nothing conclusive. Meta\'s messages above say why.');
}
if (used != null) line('Allowance', `this run brought the hourly counter to ${used}% (Meta's own figure)`);
process.exit(code);
