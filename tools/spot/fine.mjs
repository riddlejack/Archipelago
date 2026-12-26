// The finest open heights, for stand.mjs: Mapterhorn's tiles (mapterhorn.com, laser surveys where a country gives them away, else satellites'), 512 by 512 heights each. They
// come as WebP pictures, which Node cannot read, so Chrome unpacks them, once: what was read is kept in the computer's folder for passing things.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const STORE = 'https://s3.us-west-2.amazonaws.com/us-west-2.opendata.source.coop/mapterhorn/mapterhorn/', KEPT = join(tmpdir(), 'photocopy-heights');

/** A map of tiles in one file (PMTiles 3), read piece by piece. */
function map(url) {
  const piece = async (at, size) => { for (let k = 0; ; k++) try { const r = await fetch(url, { headers: { Range: `bytes=${at}-${at + size - 1}`, 'user-agent': 'photocopy-map' }, signal: AbortSignal.timeout(15000) }); if (r.status === 404 || r.status === 403) return null; if (!r.ok) throw new Error(`${r.status}`); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (k > 1) throw e; } };
  const front = piece(0, 16384), dirs = new Map();
  const list = (b) => { let p = 0; const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; }, n = v(), l = []; for (let i = 0, id = 0; i < n; i++) l.push({ id: (id += v()) }); for (const e of l) e.run = v(); for (const e of l) e.size = v(); l.forEach((e, i) => { const o = v(); e.at = o === 0 && i ? l[i - 1].at + l[i - 1].size : o - 1; }); return l; };
  return async (z, x, y) => {
    const h = await front; if (!h) return null;
    const q = (o) => Number(h.readBigUInt64LE(o)); if (z < h[100] || z > h[101]) return null;
    let id = (4 ** z - 1) / 3; for (let s = 2 ** (z - 1), a = x, b = y; s >= 1; s /= 2) { const u = (a & s) > 0 ? 1 : 0, w = (b & s) > 0 ? 1 : 0; id += s * s * ((3 * u) ^ w); if (!w) { if (u) { a = s - 1 - (a & (s - 1)); b = s - 1 - (b & (s - 1)); } [a, b] = [b, a]; } a &= s - 1; b &= s - 1; }
    let at = q(8), size = q(16);
    for (let deep = 0; deep < 4; deep++) {
      if (!dirs.has(at)) dirs.set(at, (async (at, size) => { const raw = at + size <= h.length ? h.subarray(at, at + size) : await piece(at, size); return list(h[97] === 2 ? gunzipSync(raw) : raw); })(at, size));
      const e = (await dirs.get(at)).findLast((e) => e.id <= id); if (!e) return null;
      if (!e.run) { at = q(40) + e.at; size = e.size; continue; }
      return id < e.id + e.run ? piece(q(56) + e.at, e.size) : null;
    }
    return null;
  };
}
const maps = new Map(), file = (z, x, y) => (z <= 12 ? 'planet' : `6-${x >> (z - 6)}-${y >> (z - 6)}`), mapOf = (n) => { if (!maps.has(n)) maps.set(n, map(`${STORE}${n}.pmtiles`)); return maps.get(n); };

/** Tiles [z, x, y] as metres above the sea, by `z/x/y`; those there are none of are left out. */
export async function fine(tiles, chrome) {
  const out = new Map(), packed = new Map(); mkdirSync(KEPT, { recursive: true });
  await Promise.all(tiles.map(async ([z, x, y]) => {
    const key = `${z}/${x}/${y}`, at = join(KEPT, `${z}-${x}-${y}`);
    if (existsSync(at)) { const b = readFileSync(at); if (b.length === 512 * 512 * 4) out.set(key, new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); return; }
    const b = await mapOf(file(z, x, y))(z, x, y).catch(() => undefined); if (b) packed.set(key, b); else if (b === null) writeFileSync(at, '');
  }));
  if (!packed.size || !chrome) return out;
  const tmp = mkdtempSync(join(tmpdir(), 'fine-')), keys = [...packed.keys()];
  await new Promise((done) => {
    let left = keys.length, child = null;
    const end = () => { clearTimeout(late); server.close(); server.closeAllConnections(); child?.kill(); done(); }, late = setTimeout(end, 15000);
    const server = createServer((q, r) => {
      const n = +q.url.slice(2);
      if (q.method === 'POST') { const l = []; q.on('data', (c) => l.push(c)); q.on('end', () => {
        r.end(); const d = Buffer.concat(l), h = new Float32Array(512 * 512); if (d.length === h.length * 4) { for (let i = 0; i < h.length; i++) { const v = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768; h[i] = v > -12000 ? v : NaN; } out.set(keys[n], h); writeFileSync(join(KEPT, keys[n].replaceAll('/', '-')), Buffer.from(h.buffer)); }
        if (!--left) end();
      }); } else if (q.url.startsWith('/t')) { r.setHeader('content-type', 'image/webp'); r.end(packed.get(keys[n])); } else { r.setHeader('content-type', 'text/html'); r.end(`<script>for(let i=0;i<${keys.length};i++)(async()=>{let d=new Uint8Array(0);try{const m=await createImageBitmap(await(await fetch('/t'+i)).blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'}),c=new OffscreenCanvas(m.width,m.height).getContext('2d',{willReadFrequently:true});c.drawImage(m,0,0);d=c.getImageData(0,0,m.width,m.height).data}catch{}await fetch('/p'+i,{method:'POST',body:d})})()</script>`); }
    }).listen(0, '127.0.0.1', () => {
      child = spawn(chrome, ['--headless=new', '--no-first-run', '--disable-extensions', '--no-proxy-server', `--user-data-dir=${join(tmp, 'browser')}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), '--remote-debugging-port=0', `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' }); child.on('error', end);
    });
  });
  setTimeout(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }), 300);
  return out;
}
