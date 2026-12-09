// Sealing a private board so its file can sit somewhere public. AES-256-GCM, with the key
// stretched from the board's password by PBKDF2-SHA256. The page opens it with the same recipe
// (dashboard/vault.js), in the browser, so the password is never sent to a server.
//
// What this does not do: stop guessing. Anyone can fetch a sealed file and try passwords against
// it on their own machine, so the password has to be long and random (tools/board-publish.mjs
// makes one). A word somebody chose would not hold.

import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const ITER = 600000;
const b64 = (buf) => Buffer.from(buf).toString('base64');
const tidy = (password) => String(password ?? '').normalize('NFKC').trim();

// The salt is kept from one sealing to the next, so a browser that already holds the key for
// this board keeps reading new files without asking for the password again.
export function keyring(password, salt = crypto.randomBytes(16), iter = ITER) {
  const pw = tidy(password);
  if (pw.length < 12) throw new Error('the board password must be at least 12 characters');
  return { salt, iter, key: crypto.pbkdf2Sync(pw, salt, iter, 32, 'sha256') };
}

export function seal(value, ring) {
  const plain = zlib.gzipSync(Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)));
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', ring.key, iv);
  const data = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: ring.iter, salt: b64(ring.salt), iv: b64(iv), gz: true, data: b64(data) });
}

export function envelope(text) {
  const e = JSON.parse(text);
  if (e.v !== 1 || e.kdf !== 'PBKDF2-SHA256' || !e.salt || !e.iv || !e.data) throw new Error('not a sealed board');
  return e;
}

// The keyring a sealed file was made with, rebuilt from the password. Throws nothing by itself:
// a wrong password only shows when unseal() is tried.
export const ringFor = (text, password) => { const e = envelope(text); return keyring(password, Buffer.from(e.salt, 'base64'), e.iter); };

export function unseal(text, ring) {
  const e = envelope(text), raw = Buffer.from(e.data, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', ring.key, Buffer.from(e.iv, 'base64'));
  d.setAuthTag(raw.subarray(raw.length - 16));
  let plain;
  try { plain = Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]); } catch { throw new Error('wrong password, or the file was altered'); }
  return e.gz ? zlib.gunzipSync(plain) : plain;
}

// 80 bits from an alphabet with no look-alikes (no 0/o, 1/l/i), in four groups that survive
// being read out or pasted from a chat.
export function newPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', out = [];
  while (out.length < 16) { const b = crypto.randomBytes(1)[0]; if (b < 248) out.push(abc[b % 31]); }
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
}
