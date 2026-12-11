// Local stand-in for Vercel: serves the site as static files and routes /api/<name> to
// api/<name>.mjs, the same way the deployed functions are routed. No dependencies.
//   node tools/dev-server.mjs [port]

import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.pcd': 'application/octet-stream', '.mp4': 'video/mp4', '.txt': 'text/plain' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  try {
    const api = url.pathname.match(/^\/api\/([a-z0-9-]+)\/?$/);
    if (api) {
      const mod = await import(pathToFileURL(path.join(root, 'api', api[1] + '.mjs')).href + '?t=' + Date.now());
      return await mod.default(req, res);
    }
    // /demo/<id> is the private board app, as vercel.json rewrites it on the site
    const board = /^\/demo\/[a-z0-9][a-z0-9-]{0,39}\/?$/.test(url.pathname);
    let file = board ? path.join(root, 'dashboard', 'board', 'index.html') : path.join(root, decodeURIComponent(url.pathname));
    // boards/ holds private client boards and their passwords: never served, as on the deployed site
    if (!file.startsWith(root) || /[\\/]\.|node_modules|^boards(?:[\\/]|$)/.test(path.relative(root, file))) { res.writeHead(404); return res.end(); }
    const stat = await fs.stat(file).catch(() => null);
    if (stat && stat.isDirectory()) {
      if (!url.pathname.endsWith('/')) { res.writeHead(301, { location: url.pathname + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    const { size } = await fs.stat(file);
    const headers = { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    let start = 0, end = size - 1, status = 200;
    // Media seeking should behave like the deployed static host, without reading
    // an entire film into memory for each request.
    if (req.headers.range) {
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (range && (range[1] || range[2])) {
        start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      } else start = size;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || start > end) {
        res.writeHead(416, { ...headers, 'content-range': `bytes */${size}` });
        return res.end();
      }
      status = 206;
      headers['content-range'] = `bytes ${start}-${end}/${size}`;
    }
    headers['content-length'] = Math.max(0, end - start + 1);
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || !size) return res.end();
    const stream = createReadStream(file, { start, end });
    stream.on('error', error => res.destroy(error));
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ERR_MODULE_NOT_FOUND') { res.writeHead(404); return res.end('Not found'); }
    console.error(e); res.writeHead(500); res.end('Server error');
  }
}).listen(port, () => console.log(`Flittle dev server on http://localhost:${port}`));
