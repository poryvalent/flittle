// The free 14-day tracker, run by hand. For each store: read today's public catalogue, save it,
// compare with the last saved day, and print a short WhatsApp-ready message of what changed.
//
//   node tools/digest.mjs beminimalist.co            one store
//   node tools/digest.mjs --all                      every store in data/trackers/
//   node tools/digest.mjs beminimalist.co --dry      compare without saving today
//
// Snapshots live in data/trackers/<host>/<YYYY-MM-DD>.json (gitignored: they are customer work,
// not site content). The first run for a store only saves; the message starts on day two.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCatalogue } from '../api/_lib/collect.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(root, 'data', 'trackers');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });   // YYYY-MM-DD, India time

const rupees = (v) => '₹' + Math.round(v).toLocaleString('en-IN');
const pct = (v) => Math.round(v * 100) + '%';
const shorten = (t, n = 48) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);

async function lastSnapshot(dir) {
  const files = (await fs.readdir(dir).catch(() => [])).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f !== `${today}.json`).sort();
  if (!files.length) return null;
  const file = files[files.length - 1];
  return { date: file.slice(0, 10), data: JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) };
}

function diff(prev, now) {
  const before = new Map(prev.items.map((i) => [i.handle, i]));
  const after = new Map(now.items.map((i) => [i.handle, i]));
  const added = [...after.values()].filter((i) => !before.has(i.handle));
  const removed = [...before.values()].filter((i) => !after.has(i.handle));
  const cuts = [], rises = [], saleOn = [], saleOff = [], soldOut = [], restocked = [];
  for (const [h, a] of after) {
    const b = before.get(h); if (!b) continue;
    if (a.price < b.price - 0.5) cuts.push({ a, b });
    else if (a.price > b.price + 0.5) rises.push({ a, b });
    if (a.discount > 0 && !(b.discount > 0)) saleOn.push(a);
    if (!(a.discount > 0) && b.discount > 0) saleOff.push(a);
    if (!a.available && b.available) soldOut.push(a);
    if (a.available && !b.available) restocked.push(a);
  }
  cuts.sort((x, y) => (y.b.price - y.a.price) / y.b.price - (x.b.price - x.a.price) / x.b.price);
  return { added, removed, cuts, rises, saleOn, saleOff, soldOut, restocked };
}

function message(name, d, since) {
  const lines = [];
  const one = (label, list, fmt) => { if (list.length) lines.push(`${label}: ${list.length}${list.length ? ' · ' + list.slice(0, 2).map(fmt).join(', ') : ''}${list.length > 2 ? ' …' : ''}`); };
  one('Price cuts', d.cuts, ({ a, b }) => `${shorten(a.title, 34)} ${rupees(b.price)}→${rupees(a.price)} (−${pct((b.price - a.price) / b.price)})`);
  one('Price rises', d.rises, ({ a, b }) => `${shorten(a.title, 34)} ${rupees(b.price)}→${rupees(a.price)}`);
  one('New products', d.added, (i) => `${shorten(i.title, 40)} ${rupees(i.price)}`);
  one('Went on sale', d.saleOn, (i) => `${shorten(i.title, 40)} −${pct(i.discount)}`);
  one('Sold out', d.soldOut, (i) => shorten(i.title, 40));
  one('Removed', d.removed, (i) => shorten(i.title, 40));
  if (d.restocked.length) lines.push(`Back in stock: ${d.restocked.length}`);
  if (d.saleOff.length) lines.push(`Sale ended on: ${d.saleOff.length}`);
  const head = `*${name}*, changes since ${since}`;
  if (!lines.length) return `${head}\nNo changes to prices, stock or the range.`;
  return [head, ...lines.slice(0, 6)].join('\n');
}

async function run(site) {
  const r = await readCatalogue(site);
  if (r.unsupported) { console.log(`${r.host}: can't read (${r.unsupported}).`); return; }
  const host = r.host.replace(/^www\./, '');
  const dir = path.join(DIR, host);
  const snap = {
    date: today, host, name: r.found.name || host, platform: r.found.platform, truncated: !!r.found.truncated,
    items: r.found.items.map(({ title, handle, price, compareAt, discount, available }) => ({ title, handle, price, compareAt, discount, available })),
  };
  const prev = await lastSnapshot(dir);
  if (!dry) { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, `${today}.json`), JSON.stringify(snap)); }
  if (!prev) { console.log(`${snap.name}: first snapshot saved (${snap.items.length} products). The first message comes tomorrow.`); return; }
  console.log(message(snap.name, diff(prev.data, snap), new Date(prev.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })));
}

const sites = args.includes('--all')
  ? (await fs.readdir(DIR).catch(() => []))
  : args.filter((a) => !a.startsWith('--'));
if (!sites.length) { console.log('Usage: node tools/digest.mjs <store website> [--dry] | --all'); process.exit(1); }
for (const s of sites) {
  try { await run(s); } catch (e) { console.log(`${s}: ${e.message}`); }
  console.log('');
}
