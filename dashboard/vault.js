// Opening a private board in the browser. The board arrives sealed (AES-256-GCM); the key is
// stretched from the password here, with the recipe the sealed file names, and the password
// itself is never sent anywhere. The same recipe, on the sealing side, is api/_lib/vault.mjs.

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function fetchSealed(id, retry = true) {
  const r = await fetch(`/api/board?b=${encodeURIComponent(id)}`, { cache: 'no-cache' });
  // a new read replaces the file, so a request can land in the moment it is missing: ask once more
  if (r.status === 404 && retry) { await new Promise((res) => setTimeout(res, 1500)); return fetchSealed(id, false); }
  if (!r.ok) throw Object.assign(new Error(`board ${r.status}`), { status: r.status });
  const e = await r.json();
  if (e.v !== 1 || e.kdf !== 'PBKDF2-SHA256' || !e.salt || !e.iv || !e.data) throw Object.assign(new Error('not a sealed board'), { status: 502 });
  return e;
}

// Not extractable: once made, the key can open boards but cannot be read back out of the browser.
export async function keyFrom(password, sealed) {
  const pw = new TextEncoder().encode(String(password).normalize('NFKC').trim());
  const base = await crypto.subtle.importKey('raw', pw, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sealed.salt), iterations: sealed.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}

// Rejects when the key is wrong: the cipher checks every byte, so there is no half-open board.
export async function open(sealed, key) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(sealed.iv) }, key, bytes(sealed.data));
  if (!sealed.gz) return JSON.parse(new TextDecoder().decode(plain));
  return JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}

/* "Keep this device signed in": the key (never the password) stays in this browser's own store. */
const store = () => new Promise((resolve, reject) => {
  const r = indexedDB.open('flittle-boards', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('keys');
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const tx = async (mode, run) => {
  const db = await store();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('keys', mode), q = run(t.objectStore('keys'));
      t.oncomplete = () => resolve(q.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
};
// A private window, or a browser told to keep nothing, simply asks for the password each time.
export const remember = (id, key, salt) => tx('readwrite', (s) => s.put({ key, salt }, id)).catch(() => {});
export const recall = (id) => tx('readonly', (s) => s.get(id)).catch(() => null);
export const forget = (id) => tx('readwrite', (s) => s.delete(id)).catch(() => {});
