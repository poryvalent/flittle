// A private board is sealed on the reading side (api/_lib/vault.mjs) and opened in the browser
// (dashboard/vault.js). These tests seal with the first and open with the second, the very code
// the page runs, so the two can never drift apart unnoticed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { keyring, ringFor, seal, unseal, envelope, newPassword } from '../api/_lib/vault.mjs';
import { keyFrom, open } from '../dashboard/vault.js';

const PW = 'test-only-pass-word-2345';
const board = { v: 2, client: 'Example & Co', lines: [{ id: 'pan:24', price: 3199 }], note: 'ünïcode ₹ ✓' };
const ring = keyring(PW);
const sealed = seal(board, ring);

test('what the reader seals, the page opens', async () => {
  const e = JSON.parse(sealed);
  assert.deepEqual(await open(e, await keyFrom(PW, e)), board);
});

test('the sealed file shows nothing of the board', () => {
  assert.ok(!sealed.includes('Example') && !sealed.includes('3199') && !sealed.includes('pan:24'));
  assert.deepEqual(Object.keys(JSON.parse(sealed)).sort(), ['data', 'gz', 'iter', 'iv', 'kdf', 'salt', 'v']);
});

test('a wrong password opens nothing', async () => {
  const e = JSON.parse(sealed);
  await assert.rejects(async () => open(e, await keyFrom('test-only-pass-word-2346', e)));
  assert.throws(() => unseal(sealed, ringFor(sealed, 'another-long-password')), /wrong password/);
});

test('a file altered by one character is refused, not half-read', async () => {
  const e = JSON.parse(sealed);
  const i = 40, swap = e.data[i] === 'A' ? 'B' : 'A';
  const bad = { ...e, data: e.data.slice(0, i) + swap + e.data.slice(i + 1) };
  await assert.rejects(async () => open(bad, await keyFrom(PW, bad)));
});

test('a password pasted with a stray space or line break still opens the board', async () => {
  const e = JSON.parse(sealed);
  assert.deepEqual(await open(e, await keyFrom(`  ${PW}\n`, e)), board);
});

test('the next sealing keeps the salt, so a signed-in browser keeps reading, and never repeats an IV', async () => {
  const again = seal({ ...board, v: 3 }, ringFor(sealed, PW));
  const a = envelope(sealed), b = envelope(again);
  assert.equal(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  const key = await keyFrom(PW, a);                    // the key a browser kept from the first file
  assert.equal((await open(b, key)).v, 3);
});

test('a short password is refused, and the made-up ones are long and unambiguous', () => {
  assert.throws(() => keyring('short'), /at least 12/);
  const p = newPassword();
  assert.match(p, /^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$/);
  assert.notEqual(p, newPassword());
});

test('history packed on one machine unpacks on another, and a missing history is an error when required', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'board-')), a = path.join(tmp, 'a'), b = path.join(tmp, 'b'), out = path.join(tmp, 'out');
  const env = { ...process.env, BOARD_PASSWORD: PW, BOARD_CONFIG: '' };
  const run = (...args) => execFileSync(process.execPath, ['tools/board-publish.mjs', ...args], { env, stdio: 'pipe' }).toString();
  try {
    fs.mkdirSync(path.join(a, 'data'), { recursive: true });
    fs.writeFileSync(path.join(a, 'board.enc'), sealed);
    fs.writeFileSync(path.join(a, 'data', 'state.json'), '{"x":1}');
    fs.writeFileSync(path.join(a, 'data', 'events.jsonl'), '{"t":"a"}\n{"t":"b"}\n');
    run('pack', a, out, 'demo');
    assert.ok(!fs.readFileSync(path.join(out, 'demo.state.enc'), 'utf8').includes('"x"'));
    run('unpack', out, 'demo', b, '--require-state');
    assert.equal(fs.readFileSync(path.join(b, 'data', 'state.json'), 'utf8'), '{"x":1}');
    assert.equal(fs.readFileSync(path.join(b, 'data', 'events.jsonl'), 'utf8'), '{"t":"a"}\n{"t":"b"}\n');
    assert.equal(fs.readFileSync(path.join(b, 'board.enc'), 'utf8'), sealed);
    assert.throws(() => run('unpack', out, 'nothing-here', path.join(tmp, 'c'), '--require-state'));
    assert.throws(() => execFileSync(process.execPath, ['tools/board-publish.mjs', 'unpack', out, 'demo', path.join(tmp, 'd')], { env: { ...env, BOARD_PASSWORD: 'a-different-long-password' }, stdio: 'pipe' }));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
