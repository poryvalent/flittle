// One read of a client's market board: the client's store and its rivals, compared and written to
// the JSON the board page draws from. Run it again and it also records what changed since the
// previous read. Every figure is public data read at the time it says.
//
//   node tools/board-snapshot.mjs boards/<id>             one read
//   node tools/board-snapshot.mjs boards/<id> --every 30  a read every 30 minutes, until stopped
//   ... --quiet                                           say nothing that names the client or a store
//
// boards/ is private and never committed: a board says who the client is and whom they watch.
// <dir>/board.config.json (or BOARD_CONFIG) names the client, its store and its rivals. The run writes:
//   <dir>/board.json        the board in the clear, for looking at on this machine only
//   <dir>/board.enc         the same board sealed with the board's password: the only form that is
//                           published (password from BOARD_PASSWORD or <dir>/password; see api/_lib/vault.mjs)
//   <dir>/data/state.json   the last read of every price, crossed-out price and stock flag
//   <dir>/data/events.jsonl every change found between two reads
//   <dir>/data/reads.jsonl  one line per read: each line's price and each rival's matched price
//
// A read where any store cannot be reached is skipped whole and logged, so the board never mixes
// stores read at different times. Exit code: 0 read, 1 skipped, 2 failed.

import fs from 'node:fs';
import path from 'node:path';
import { readCatalogue, summarise } from '../api/_lib/collect.mjs';
import { classifyCatalogue } from '../api/_lib/classify.mjs';
import { readStorefront } from '../api/_lib/storefront.mjs';
import { keyring, ringFor, seal } from '../api/_lib/vault.mjs';
import { describe, anchorLines, anchorSets, matchLine, matchSet, position, stateOf, diffStates, liveDates, setParts, sizeGroups, sizeSteps, materialGap, COOK } from '../api/_lib/board.mjs';

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith('--'));
const every = args.includes('--every') ? Number(args[args.indexOf('--every') + 1]) : 0;
const quiet = args.includes('--quiet');
if (!dir || !(process.env.BOARD_CONFIG || fs.existsSync(path.join(dir, 'board.config.json')))) { console.error('usage: node tools/board-snapshot.mjs <dir with board.config.json> [--every <minutes>] [--quiet]'); process.exit(2); }

const DAY = 864e5;
const file = (...p) => path.join(dir, ...p);
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
const readLines = (p) => { try { return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (t) => String(t || '').split('|')[0].replace(/\s+/g, ' ').trim();
const thumb = (src) => (src ? `${src}${src.includes('?') ? '&' : '?'}width=160` : null);
// in --quiet the log may be public (a CI run), so it never carries a client or store name
const say = (loud, hushed) => console.error(quiet ? hushed : loud);

// The key for sealing, made once per run. The salt of the last sealed board is kept, so browsers
// that already hold the key keep reading without asking for the password again.
let ring;
function sealer() {
  if (ring !== undefined) return ring;
  let pw = process.env.BOARD_PASSWORD;
  if (!pw) { try { pw = fs.readFileSync(file('password'), 'utf8'); } catch { /* no password: nothing is sealed */ } }
  if (!pw || !pw.trim()) return (ring = null);
  let last = null;
  try { last = fs.readFileSync(file('board.enc'), 'utf8'); } catch { /* first sealing */ }
  try { ring = last ? ringFor(last, pw) : keyring(pw); } catch (e) { if (/at least 12/.test(e.message)) throw e; ring = keyring(pw); }
  return ring;
}

async function readStore(host) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(attempt * 8000);
    try {
      const stats = { requests: 0, pages: 0, bytes: 0, started: Date.now() };
      const r = await readCatalogue(host, stats);
      if (!r.found || r.unsupported) continue;
      classifyCatalogue(r.found.items);
      const front = await readStorefront(r.found.base, r.rules, r.found.items, r.found.platform, stats);
      const summary = summarise(r.host, r.found, stats, front);
      return { host, items: describe(r.found.items), summary, requests: stats.requests, seconds: Math.round((Date.now() - stats.started) / 100) / 10, readAt: new Date().toISOString() };
    } catch (e) { say(`${host}: ${e.message}`, 'a store did not answer; trying again'); }
  }
  return null;
}

async function once() {
  const cfg = process.env.BOARD_CONFIG ? JSON.parse(process.env.BOARD_CONFIG) : readJson(file('board.config.json'));
  const hosts = [cfg.anchor, ...cfg.rivals];
  fs.mkdirSync(file('data'), { recursive: true });
  const started = Date.now(), t = new Date(started).toISOString();

  const stores = [];
  for (const host of hosts) {
    const s = await readStore(host);
    if (!s) {
      fs.appendFileSync(file('data', 'reads.jsonl'), `${JSON.stringify({ t, failed: host })}\n`);
      say(`${t} skipped: ${host} could not be read`, `${t} skipped: a store could not be read`);
      return false;
    }
    stores.push(s);
  }
  const [anchor, ...rivals] = stores;
  const name = (host) => cfg.names[host] || host;

  /* the client's range, and each rival's closest product for every line of it */
  const lines = anchorLines(anchor.items).map((l) => {
    const comps = Object.fromEntries(rivals.map((r) => [r.host, matchLine(l, r.items)]));
    return { ...l, comps, position: position(l, Object.values(comps)) };
  });
  const sets = anchorSets(anchor.items).map((s) => {
    const comps = Object.fromEntries(rivals.map((r) => [r.host, matchSet(s, r.items)]));
    return { ...s, comps, position: position(s, Object.values(comps)) };
  });
  const anchorCats = [...new Set(lines.map((l) => l.category))];
  // which of the client's lines each rival product is the comp for
  const compFor = {};
  for (const l of [...lines, ...sets]) for (const [host, c] of Object.entries(l.comps)) if (c) (compFor[`${host}|${c.handle}`] ||= []).push(l.id);

  /* launches, dated from each catalogue */
  const launches = [];
  const brands = stores.map((s) => {
    const live = liveDates(s.items), sum = s.summary;
    const sold = s.items.filter((i) => i.kind === 'single' || i.kind === 'bundle');
    const since = (days, list = sold) => list.filter((i) => started - live.get(i.handle) < days * DAY).length;
    // "in range": a pan in one of the client's categories, or a cookware set (not knives, tools or storage)
    const inRange = (i) => (i.kind === 'single' ? anchorCats.includes(i.board.category)
      : setParts(i).pans >= 1 || (/\bset of \d|\d[\s-]?(?:piece|pc)\b|\bduo\b|\btrio\b|cookware set/i.test(i.title) && /ceramic|cast iron|enamel|tri-?ply|stainless|cookware/i.test(i.title)
        && !/kni(?:fe|ves)|tool|spatula|storage|coaster|scrub|mug|bowl|container|pressure|bottle/i.test(i.title)));
    for (const i of sold) {
      const at = live.get(i.handle);
      if (!Number.isFinite(at) || started - at > 90 * DAY) continue;
      // a new pan in one of the client's categories is set beside the client's line of the same size
      const vs = [];
      // only a coated or clad pan: a bare iron pan at a third of the price says nothing about the client's
      if (s.host !== cfg.anchor && i.kind === 'single' && anchorCats.includes(i.board.category) && (s.items.brandMaterial || materialGap(lines[0].material, i.board.material) <= 2)) {
        for (const g of sizeGroups(i)) {
          const l = lines.filter((x) => x.category === i.board.category).map((x) => ({ x, d: sizeSteps(x, g, x.category) })).filter((m) => m.d && m.d.d <= 1)
            .sort((a, b) => a.d.d - b.d.d || (a.x.lid === 'without' ? 1 : 0) - (b.x.lid === 'without' ? 1 : 0))[0];
          if (l && vs.length < 3) vs.push({ size: g.label, price: g.price, line: l.x.id, same: l.d.d <= 0.5 });
        }
      }
      launches.push({ t: new Date(at).toISOString(), host: s.host, handle: i.handle, title: clean(i.title).slice(0, 96), url: i.url, image: thumb(i.image), kind: i.kind,
        category: i.board.category, material: i.board.material, price: i.price, compareAt: i.compareAt && i.compareAt > i.price ? i.compareAt : null, range: inRange(i), vs });
    }
    return {
      host: s.host, name: name(s.host), anchor: s.host === cfg.anchor, url: sum.store.url, readAt: s.readAt, requests: s.requests, seconds: s.seconds,
      counts: { products: sold.length, pans: sold.filter((i) => i.kind === 'single' && COOK.includes(i.board.category)).length, sets: sold.filter((i) => i.kind === 'bundle').length,
        prices: sum.counts.variants, out: sum.counts.fullyOut, partOut: sum.counts.partlyOut },
      sale: { onSale: sum.counts.onSale, base: sum.counts.discountBase, share: sum.discount.share, median: sum.discount.saleMedian, max: sum.discount.max, standing: !!sum.discount.standing },
      offers: [...(sum.promos.codes || []).map((c) => ({ code: c.code, text: c.text })), ...(sum.promos.offers || []).map((o) => ({ text: o.text, kind: o.kind }))],
      homepageRead: !!sum.promos.homepageRead, verify: sum.verify ? { checked: sum.verify.checked, matched: sum.verify.matched } : null,
      launches: { d7: since(7), d30: since(30), d90: since(90), perMonth: Math.round((since(365) / 12) * 10) / 10, d30range: since(30, sold.filter(inRange)) },
    };
  });
  launches.sort((a, b) => Date.parse(b.t) - Date.parse(a.t));

  /* stock gaps at rivals, in the client's categories */
  const openings = [];
  for (const r of rivals) {
    for (const i of r.items) {
      if (i.kind !== 'single' || !anchorCats.includes(i.board.category)) continue;
      const groups = sizeGroups(i), outNames = (i.variantList || []).filter((v) => !v.available).map((v) => v.title).filter((n) => n && !/^default title$/i.test(n));
      const fully = !i.available;
      if (!fully && !outNames.length) continue;
      openings.push({ host: r.host, handle: i.handle, title: clean(i.title).slice(0, 96), url: i.url, image: thumb(i.image), category: i.board.category, material: i.board.material,
        price: i.price, state: fully ? 'out' : 'part', out: fully ? i.variants || 1 : outNames.length, variants: i.variants || 1, names: outNames.slice(0, 6),
        sizes: groups.filter((g) => !g.available && g.label).map((g) => g.label), lines: compFor[`${r.host}|${i.handle}`] || [] });
    }
  }
  openings.sort((a, b) => (b.lines.length ? 1 : 0) - (a.lines.length ? 1 : 0) || (a.state === 'out' ? 0 : 1) - (b.state === 'out' ? 0 : 1) || b.price - a.price);

  /* what changed since the previous read */
  const prev = readJson(file('data', 'state.json'), {});
  const state = {}, fresh = [];
  for (const s of stores) {
    state[s.host] = stateOf(s.items, s.summary.promos);
    if (prev[s.host]) fresh.push(...diffStates(prev[s.host], state[s.host], { host: s.host, t }));
  }
  for (const e of fresh) { e.lines = e.handle ? compFor[`${e.host}|${e.handle}`] || [] : []; e.range = e.kind === 'bundle' || anchorCats.includes(e.category); }
  if (fresh.length) fs.appendFileSync(file('data', 'events.jsonl'), fresh.map((e) => JSON.stringify(e)).join('\n') + '\n');
  fs.writeFileSync(file('data', 'state.json'), JSON.stringify(state));

  fs.appendFileSync(file('data', 'reads.jsonl'), `${JSON.stringify({ t, changes: fresh.length,
    lines: Object.fromEntries([...lines, ...sets].map((l) => [l.id, [l.price, Object.fromEntries(Object.entries(l.comps).map(([h, c]) => [h, c ? c.price : null]))]])),
    sale: Object.fromEntries(brands.map((b) => [b.host, [b.sale.share, b.sale.median]])) })}\n`);
  const reads = readLines(file('data', 'reads.jsonl'));
  const good = reads.filter((r) => r.lines);
  // at most 240 points a line: a year of hourly reads still draws as one light file
  const step = Math.max(1, Math.ceil(good.length / 240));
  const kept = good.filter((_, k) => k % step === 0 || k === good.length - 1);
  const series = { t: kept.map((r) => r.t), lines: {} };
  for (const l of [...lines, ...sets]) {
    series.lines[l.id] = { self: kept.map((r) => (r.lines[l.id] ? r.lines[l.id][0] : null)),
      rivals: Object.fromEntries(rivals.map((r) => [r.host, kept.map((row) => (row.lines[l.id] ? row.lines[l.id][1][r.host] ?? null : null))])) };
  }
  const allEvents = readLines(file('data', 'events.jsonl'));
  const events = allEvents.slice(-400).reverse();
  // a launch the board saw appear between two reads carries the time of the read that caught it
  const seen = new Map(allEvents.filter((e) => e.type === 'launch').map((e) => [`${e.host}|${e.handle}`, e.t]));
  for (const l of launches) { const at = seen.get(`${l.host}|${l.handle}`); if (at && Date.parse(at) - Date.parse(l.t) < DAY) l.seen = at; }

  const board = {
    v: 2, client: cfg.client, for: cfg.for || null, asked: cfg.asked || null, contact: cfg.contact || null, notes: cfg.notes || [],
    generatedAt: t, since: good[0].t, reads: good.length, skipped: reads.length - good.length, every: every || cfg.every || null,
    took: Math.round((Date.now() - started) / 100) / 10, requests: stores.reduce((a, s) => a + s.requests, 0),
    brands, categories: anchorCats, lines, sets, launches, openings, events, series,
    readLog: reads.slice(-96).map((r) => ({ t: r.t, ok: !!r.lines, changes: r.changes || 0, failed: r.failed || null })),
  };
  fs.writeFileSync(file('board.json'), JSON.stringify(board));
  const key = sealer();
  if (key) { fs.writeFileSync(file('board.enc.tmp'), seal(board, key)); fs.renameSync(file('board.enc.tmp'), file('board.enc')); }
  const took = `${fresh.length} changes · ${Math.round((Date.now() - started) / 1000)}s${key ? ' · sealed' : ''}`;
  say(`${t} read ${stores.map((s) => `${name(s.host)} ${s.items.length}`).join(', ')} · ${took}`, `${t} read ${stores.length} stores · ${took}`);
  return true;
}

if (every > 0) {
  for (;;) {
    const began = Date.now();
    try { await once(); } catch (e) { say(e, 'the read failed'); }
    await sleep(Math.max(60e3, every * 60e3 - (Date.now() - began)));
  }
} else {
  let ok;
  try { ok = await once(); } catch (e) { say(e, 'the read failed'); process.exit(2); }
  process.exit(ok ? 0 : 1);
}
