// A static server shaped like the deploy over a real link (tools/ship/_headers): one shared bandwidth (Mbit/s) for all
// connections, a round trip before each response's first byte, ETag revalidation (304), /_astro/ immutable, and
// gzip for the types Cloudflare compresses (text, json, svg, the islands' .bin as protobuf), cached in memory.
// Byte ranges (206) on what it does not zip, as Pages and R2 answer them: a <video> asks for `bytes=0-` and then
// further ranges, and a server that answers 200 to those makes Chrome's media stack fetch the film again from its
// start (November 5). A response whose client has gone stops sending (it no longer takes the link from the rest).
// node tserve.mjs <dir> <port> [mbit=0 (none)] [rttMs=0]      LOG=1: one line per response on stderr
import { createServer } from 'node:http';
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const [dir, port, mbit = '0', rtt = '0'] = process.argv.slice(2);
const RATE = (Number(mbit) * 1e6) / 8;
const RTT = Number(rtt);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.avif': 'image/avif',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ktx2': 'image/ktx2', '.txt': 'text/plain',
  '.xml': 'application/xml', '.ico': 'image/x-icon',
};
const ZIP = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.wasm']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextFree = 0;
const CHUNK = 16384;
const gz = new Map();
// every compressible file zipped before the first request, so no load pays the server's own zip time
(function pre(d, rel) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = join(d, e.name), r = rel + '/' + e.name;
    if (e.isDirectory()) { pre(f, r); continue; }
    const ext = extname(f).toLowerCase();
    if (!(ZIP.has(ext) || (ext === '.bin' && r.startsWith('/_islands/')))) continue;
    const st = statSync(f);
    gz.set(f + `"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`, gzipSync(readFileSync(f), { level: 6 }));
  }
})(dir, '');
async function send(res, body) {
  for (let o = 0; o < body.length; o += CHUNK) {
    if (res.destroyed || res.writableEnded) return false;
    const buf = body.subarray(o, o + CHUNK);
    if (RATE > 0) {
      const now = performance.now();
      const start = Math.max(now, nextFree);
      nextFree = start + (buf.length / RATE) * 1000;
      const wait = nextFree - now;
      if (wait > 1) await sleep(wait);
    }
    if (!res.write(buf)) await new Promise((r) => res.once('drain', r));
  }
  res.end();
  return true;
}
const T0 = performance.now();
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    let p = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
    let f = join(dir, p);
    let st = null;
    try { st = statSync(f); } catch {}
    if (st && st.isDirectory()) { f = join(f, 'index.html'); st = null; try { st = statSync(f); } catch {} }
    if (RTT) await sleep(RTT);
    if (!st) { res.writeHead(404); res.end('not found'); return; }
    const ext = extname(f).toLowerCase();
    const tag = `"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
    const h = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', ETag: tag,
      'Cache-Control': p.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, h); res.end(); return; }
    let body = readFileSync(f);
    const zip = (ZIP.has(ext) || (ext === '.bin' && p.startsWith('/_islands/'))) && /gzip/.test(req.headers['accept-encoding'] ?? '');
    if (zip) {
      const k = f + tag;
      if (!gz.has(k)) gz.set(k, gzipSync(body, { level: 6 }));
      body = gz.get(k);
      h['Content-Encoding'] = 'gzip';
      h.Vary = 'Accept-Encoding';
    }
    let status = 200;
    if (!zip) {
      h['Accept-Ranges'] = 'bytes';
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      if (m && (m[1] || m[2])) {
        const n = body.length;
        let a = m[1] ? Number(m[1]) : Math.max(0, n - Number(m[2]));
        let b = m[1] && m[2] ? Math.min(Number(m[2]), n - 1) : n - 1;
        if (a >= n || a > b) { res.writeHead(416, { 'Content-Range': `bytes */${n}` }); res.end(); return; }
        body = body.subarray(a, b + 1);
        h['Content-Range'] = `bytes ${a}-${b}/${n}`;
        status = 206;
      }
    }
    h['Content-Length'] = body.length;
    res.writeHead(status, h);
    if (req.method === 'HEAD') { res.end(); return; }
    const t = performance.now();
    const whole = await send(res, body);
    if (process.env.LOG) console.error(`${((t - T0) / 1000).toFixed(2)} ${status} ${p} ${req.headers.range ?? ''} ${(body.length / 1e6).toFixed(2)} MB ${((performance.now() - t) / 1000).toFixed(2)} s${whole ? '' : ' (client gone)'}`);
  } catch (e) {
    try { res.writeHead(500); res.end(String(e)); } catch {}
  }
}).listen(Number(port), '127.0.0.1', () => console.log(`serving ${dir} on ${port} at ${mbit || 'unthrottled'} Mbit/s, rtt ${rtt} ms`));
