// A guarded GET for fetching other people's public pages from our server.
//
// The danger with "type any website and we fetch it" is that the address can point inward: at
// localhost, the cloud metadata service, or a private network. So every connection resolves the
// hostname itself and refuses private, loopback, link-local and reserved addresses. The check
// runs inside the socket's own DNS lookup, so the address that was checked is the address that
// is connected to (no window for DNS rebinding). Redirects are followed by hand, at most three,
// and each hop goes through the same check. Bodies are capped in size and time.

import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const USER_AGENT = 'FlittleRivalWatch/1.0 (+https://flittle.space/rival/)';

export class FetchError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function v4Private(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||          // carrier-grade NAT
    (a === 169 && b === 254) ||                      // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}
export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) return v4Private(ip);
  const x = ip.toLowerCase();
  if (x.startsWith('::ffff:')) return isPrivateAddress(x.slice(7));
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe8') ||
    x.startsWith('fe9') || x.startsWith('fea') || x.startsWith('feb') || x.startsWith('ff') || x.startsWith('64:ff9b');
}

function guardedLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err);
    const bad = addresses.find(a => isPrivateAddress(a.address));
    if (bad || !addresses.length) return callback(new FetchError('blocked', 'That address points at a private network.'));
    const pick = addresses.find(a => a.family === 4) || addresses[0];
    if (options && options.all) return callback(null, [pick]);
    callback(null, pick.address, pick.family);
  });
}

/** Normalise what a visitor typed into an https origin, or throw. */
export function normaliseSite(input) {
  let raw = String(input || '').trim();
  if (!raw) throw new FetchError('input', 'Enter a website, like example.com.');
  if (raw.length > 300) throw new FetchError('input', 'That address is too long.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'https://' + raw;
  let url;
  try { url = new URL(raw); } catch { throw new FetchError('input', "That doesn't look like a website address."); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('input', 'Only web addresses (http or https) work here.');
  if (url.username || url.password) throw new FetchError('input', "That doesn't look like a website address.");
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) throw new FetchError('input', 'Enter the store’s name, like example.com, not a number address.');
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') {
    throw new FetchError('input', "That doesn't look like a public website.");
  }
  return { host, origin: 'https://' + host + (url.port && url.port !== '443' ? ':' + url.port : '') };
}

/**
 * GET a URL. Returns { status, url, headers, body } with body as a string.
 * Options: maxBytes (default 5 MB), timeoutMs (default 8 s), accept.
 */
export async function safeGet(target, { maxBytes = 5 * 1024 * 1024, timeoutMs = 8000, accept = 'application/json' } = {}) {
  let url = new URL(target);
  const deadline = Date.now() + timeoutMs;
  for (let hop = 0; hop <= 3; hop++) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new FetchError('blocked', 'The site redirected somewhere unsafe.');
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new FetchError('blocked', 'The site redirected to a raw address.');
    const res = await once(url, { maxBytes, timeLeft: Math.max(500, deadline - Date.now()), accept });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      url = new URL(res.headers.location, url);
      continue;
    }
    return { ...res, url: url.toString() };
  }
  throw new FetchError('redirects', 'The site redirected too many times.');
}

function once(url, { maxBytes, timeLeft, accept }) {
  const mod = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(url, {
      method: 'GET',
      lookup: guardedLookup,
      headers: { 'user-agent': USER_AGENT, accept, 'accept-encoding': 'identity' },
      timeout: timeLeft,
    }, (res) => {
      const chunks = []; let size = 0;
      const declared = Number(res.headers['content-length'] || 0);
      if (declared > maxBytes) { res.destroy(); return reject(new FetchError('too-big', 'The site sent more data than we read in one go.')); }
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) { res.destroy(); reject(new FetchError('too-big', 'The site sent more data than we read in one go.')); return; }
        chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    const timer = setTimeout(() => req.destroy(new FetchError('timeout', 'The site took too long to answer.')), timeLeft);
    req.on('timeout', () => req.destroy(new FetchError('timeout', 'The site took too long to answer.')));
    req.on('error', (e) => {
      clearTimeout(timer);
      if (e instanceof FetchError) return reject(e);
      if (e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN') return reject(new FetchError('unreachable', "We couldn't find that website. Check the spelling."));
      reject(new FetchError('unreachable', "We couldn't reach that website."));
    });
    req.on('close', () => clearTimeout(timer));
    req.end();
  });
}
