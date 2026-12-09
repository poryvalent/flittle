#!/usr/bin/env node
// Moving a private board between the machine that reads the stores and the place its sealed
// files are kept. Nothing here prints a client's name, a store or a password.
//
//   node tools/board-publish.mjs password <dir>
//       make a random password for the board, kept in <dir>/password (not shown)
//   node tools/board-publish.mjs pack <dir> <out> <id>
//       <out>/<id>.enc        the sealed board, as the page fetches it
//       <out>/<id>.state.enc  the board's history (state, changes, reads), sealed with the same key
//   node tools/board-publish.mjs unpack <out> <id> <dir> [--require-state]
//       the reverse, before a read on a fresh machine. With --require-state a missing history is
//       an error, so a failed download can never start the history again from nothing.
//
// The password comes from BOARD_PASSWORD or <dir>/password. BOARD_CONFIG, when set, is written
// to <dir>/board.config.json by unpack.

import fs from 'node:fs';
import path from 'node:path';
import { ringFor, seal, unseal, newPassword } from '../api/_lib/vault.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const flags = rest.filter((a) => a.startsWith('--')), pos = rest.filter((a) => !a.startsWith('--'));
const HISTORY = ['state.json', 'events.jsonl', 'reads.jsonl'];
const fail = (msg) => { console.error(msg); process.exit(1); };
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const passwordFor = (dir) => {
  const pw = process.env.BOARD_PASSWORD || read(path.join(dir, 'password'));
  if (!pw || !pw.trim()) fail('no password: set BOARD_PASSWORD or run "board-publish.mjs password <dir>"');
  return pw;
};

if (cmd === 'password') {
  const [dir] = pos;
  if (!dir) fail('usage: board-publish.mjs password <dir>');
  const p = path.join(dir, 'password');
  if (read(p)) fail(`${p} already exists; delete it first if you mean to change the password`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(p, `${newPassword()}\n`, { mode: 0o600 });
  console.log(`password written to ${p}`);
} else if (cmd === 'pack') {
  const [dir, out, id] = pos;
  if (!dir || !out || !id) fail('usage: board-publish.mjs pack <dir> <out> <id>');
  const board = read(path.join(dir, 'board.enc'));
  if (!board) fail('no sealed board to pack: run the reader with a password first');
  const ring = ringFor(board, passwordFor(dir));
  try { unseal(board, ring); } catch { fail('the sealed board does not open with this password'); }
  const files = Object.fromEntries(HISTORY.map((n) => [n, read(path.join(dir, 'data', n))]).filter(([, v]) => v != null));
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${id}.enc`), board);
  fs.writeFileSync(path.join(out, `${id}.state.enc`), seal({ v: 1, files }, ring));
  console.log(`packed ${id}: board and ${Object.keys(files).length} history files`);
} else if (cmd === 'unpack') {
  const [out, id, dir] = pos;
  if (!out || !id || !dir) fail('usage: board-publish.mjs unpack <out> <id> <dir> [--require-state]');
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  if (process.env.BOARD_CONFIG) {
    try { JSON.parse(process.env.BOARD_CONFIG); } catch { fail('BOARD_CONFIG is not valid JSON'); }
    fs.writeFileSync(path.join(dir, 'board.config.json'), process.env.BOARD_CONFIG);
  }
  const state = read(path.join(out, `${id}.state.enc`)), board = read(path.join(out, `${id}.enc`));
  if (!state) {
    if (flags.includes('--require-state')) fail('no sealed history found; refusing to start a new one');
    console.log(`unpacked ${id}: no history yet`);
  } else {
    let bundle;
    try { bundle = JSON.parse(unseal(state, ringFor(state, passwordFor(dir))).toString('utf8')); } catch { fail('the sealed history does not open with this password'); }
    let n = 0;
    for (const [name, text] of Object.entries(bundle.files || {})) {
      if (!HISTORY.includes(name) || typeof text !== 'string') continue;
      fs.writeFileSync(path.join(dir, 'data', name), text); n++;
    }
    if (board) fs.writeFileSync(path.join(dir, 'board.enc'), board);
    console.log(`unpacked ${id}: ${n} history files`);
  }
} else {
  fail('usage: board-publish.mjs password|pack|unpack ...');
}
