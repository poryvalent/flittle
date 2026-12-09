// GET /api/board?b=<id>
// Hands the page a private board's sealed file. There is no secret here and no password check:
// the file is encrypted (see _lib/vault.mjs) and only opens in the browser of someone who has the
// board's password. This function exists so the page talks to its own site only, and so a new
// read reaches every viewer within a minute without a new deployment.
//
// Where the file comes from: on a development machine, boards/<id>/board.enc beside the code
// (boards/ is never committed). Deployed, the sealed files the reader publishes as assets of the
// "board-data" release of this repository.

import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const SOURCE = 'https://github.com/poryvalent/flittle/releases/download/board-data/';

function send(res, status, body, extra = {}) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-robots-tag', 'noindex, nofollow');
  // browsers always ask again; the edge answers from its copy and refreshes it once a minute
  res.setHeader('cache-control', status === 200 || status === 304 ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=600' : 'no-store');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
  res.end(body);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '{"error":"method"}', { allow: 'GET, HEAD' });
  const id = new URL(req.url, 'http://localhost').searchParams.get('b') || '';
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return send(res, 400, '{"error":"board"}');

  let body = await fs.readFile(path.join(process.cwd(), 'boards', id, 'board.enc'), 'utf8').catch(() => null);
  if (body == null) {
    try {
      const r = await fetch(`${SOURCE}${id}.enc`, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/octet-stream' } });
      if (r.status === 404) return send(res, 404, '{"error":"not-found"}');
      if (!r.ok) return send(res, 502, '{"error":"upstream"}');
      body = await r.text();
    } catch { return send(res, 502, '{"error":"upstream"}'); }
  }
  // only ever pass on something that looks like a sealed board
  if (body.length > 4e6 || !/^\{"v":1,"kdf":"PBKDF2-SHA256",/.test(body)) return send(res, 502, '{"error":"upstream"}');

  const etag = `"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 20)}"`;
  if (req.headers['if-none-match'] === etag) return send(res, 304, '', { etag });
  send(res, 200, req.method === 'HEAD' ? '' : body, { etag });
}
