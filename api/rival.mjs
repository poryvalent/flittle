// GET /api/rival?u=<store website>
// Reads a store's public catalogue and returns a small summary (see _lib/collect.mjs).
//
// Guards: only our own pages may call it (Sec-Fetch-Site / Origin / Referer), a honeypot field
// must stay empty, and each visitor gets a modest number of fresh lookups. The in-memory counter
// resets when the function instance is recycled; a durable limiter is the next step if traffic
// grows. Successful answers are cached at the edge for an hour, so a popular store costs nothing;
// failures are never cached.

import { collect } from './_lib/collect.mjs';
import { FetchError } from './_lib/safe-fetch.mjs';

const WINDOW_MS = 10 * 60 * 1000;
const LIMIT = 20;
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > WINDOW_MS) hits.delete(k);
  return list.length > LIMIT;
}

function sameSite(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin';
  const host = req.headers.host;
  for (const h of [req.headers.origin, req.headers.referer]) {
    if (!h) continue;
    try { return new URL(h).host === host; } catch { return false; }
  }
  return false;
}

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('cache-control', cache || 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { ok: false, code: 'method', message: 'Use GET.' });
  const url = new URL(req.url, 'http://local');
  if (!sameSite(req)) return send(res, 403, { ok: false, code: 'origin', message: 'This lookup only works from flittle.space.' });
  if (url.searchParams.get('hp')) return send(res, 400, { ok: false, code: 'input', message: 'Something went wrong. Try again.' });
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { ok: false, code: 'rate', message: 'That’s a lot of lookups in a few minutes. Try again in a little while, or message us.' });

  try {
    const result = await collect(url.searchParams.get('u'));
    // only good answers are cached: a failed read is retried fresh by the next visitor
    const cache = result.supported ? 'public, s-maxage=3600, stale-while-revalidate=86400' : null;
    return send(res, 200, result, cache);
  } catch (e) {
    if (e instanceof FetchError) {
      const status = e.code === 'input' || e.code === 'blocked' ? 400 : 502;
      return send(res, status, { ok: false, code: e.code, message: e.message });
    }
    console.error('rival lookup failed', e);
    return send(res, 500, { ok: false, code: 'server', message: 'Something broke on our side. Try again, or message us.' });
  }
}
