// The model's side of the tripod fit (fit.py): frames of the High places lab page from a given camera, and the
// world points under chosen pixels (the engine's depth read, else the ground or the lake under the pixel).
// Headless only, at device pixels, on tools/page-checks/cdp.mjs.
//
//   node pipeline/high_places_vantage/capture.mjs <url> <out.png> <camera> [<points.json> <out.json>]
//
// <camera>: 'tripod' is the round-one solve (places.tripod()); 'descent:<p>' holds the island's own descent at progress p (__island.descentAt); else a JSON
// { position, target, fov, roll? } set as a free vantage (__island.setCamera). The window is WIDTH x HEIGHT CSS px
// at DPR (default 1100 x 692 at 2: his photograph's 2200 rendition, pixel for pixel, for a free camera whose fov is
// his vertical one). <points.json>: { name: [x, y] } in device pixels; each is read back as the world point there.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { launch, setViewport, sleep } from '../../tools/page-checks/cdp.mjs';

const [url, outPng, camArg, ptsFile, outJson] = process.argv.slice(2);
const W = Number(process.env.WIDTH ?? 1100), H = Number(process.env.HEIGHT ?? 692), DPR = Number(process.env.DPR ?? 2);
mkdirSync(dirname(outPng), { recursive: true });
const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'hp4d-' });
const { page } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? ''));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning'))
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });
const done = async (code) => {
  console.log('problems:', problems.length ? [...new Set(problems)].slice(0, 8).join(' | ') : 'none');
  await chrome.close();
  process.exit(code);
};
let up = false;
for (let i = 0; i < 300 && !up; i++) { up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true; if (!up) await sleep(100); }
if (!up) { console.error('no island'); await done(1); }
const t0 = Date.now();
const ready = await page.ev('Promise.race([__island.ready.then(() => "ready"), new Promise((r) => setTimeout(() => r("late"), 40000))])');
console.log('ready', ready, Date.now() - t0, 'ms after the island object');
await page.ev('__island.pause()');
const settle = async (n = 6) => {
  await page.ev(`new Promise((res) => { let k = ${n}; const f = () => (--k <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
  for (let i = 0; i < 40; i++) { if ((await page.ev('getComputedStyle(document.querySelector("canvas")).opacity')) === '1') break; await sleep(50); }
  await sleep(300);
};
if (camArg.startsWith('descent:')) await page.ev(`__island.descentAt(${Number(camArg.slice(8))})`);
else {
  const c = camArg === 'tripod' ? await page.ev('__highPlaces.places.tripod()') : JSON.parse(camArg);
  console.log('set', JSON.stringify(c));
  await page.ev(`__island.handle.ctx.rig.setFree(${JSON.stringify(c.position)}, ${JSON.stringify(c.target)}, ${c.fov}, ${c.roll ?? 0}); __island.handle.ctx.requestFrame()`);
}
await settle();
console.log('camera', JSON.stringify(await page.ev(`(() => { const c = __island.handle.ctx.camera; return { position: c.position.toArray(), quaternion: c.quaternion.toArray(), fov: c.fov, aspect: c.aspect, view: c.view, projection: c.projectionMatrix.elements }; })()`)));

function decodePng(buf) {
  let o = 8, width = 0, height = 0, channels = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8), body = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[9] === 2 ? 3 : 4; }
    else if (type === 'IDAT') idat.push(body);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels, data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? data[dst + x - channels] : 0, b = y > 0 ? data[dst + x - stride] : 0, c = x >= channels && y > 0 ? data[dst + x - stride - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      data[dst + x] = v & 255;
    }
  }
  return { width, height, channels, data };
}
function encodePng(width, height, rgb) {
  const stride = width * 3, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type, body) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1'); const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0); return Buffer.concat([head, body, tail]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}
const pw = W * DPR, ph = H * DPR, out = Buffer.alloc(pw * ph * 3), TW = 500, TH = 300;
for (let ty = 0; ty < H; ty += TH) for (let tx = 0; tx < W; tx += TW) {
  const clip = { x: tx, y: ty, width: Math.min(TW, W - tx), height: Math.min(TH, H - ty), scale: 1 };
  const r = await Promise.race([page.send('Page.captureScreenshot', { format: 'png', clip }), sleep(20000).then(() => ({}))]);
  if (!r.data) { problems.push('no tile'); continue; }
  const t = decodePng(Buffer.from(r.data, 'base64')), ox = tx * DPR, oy = ty * DPR;
  for (let y = 0; y < t.height && oy + y < ph; y++) for (let x = 0; x < t.width && ox + x < pw; x++) {
    const si = (y * t.width + x) * t.channels, di = ((oy + y) * pw + ox + x) * 3;
    out[di] = t.data[si]; out[di + 1] = t.data[si + 1]; out[di + 2] = t.data[si + 2];
  }
}
writeFileSync(outPng, encodePng(pw, ph, out));
console.log('saved', outPng, `${pw}x${ph}`);
if (ptsFile) {
  const pts = JSON.parse(readFileSync(ptsFile, 'utf8'));
  const res = {};
  for (const [name, [x, y]] of Object.entries(pts)) {
    const r = await page.ev(`(async () => { const rig = __island.handle.ctx.rig; const cx = ${x / DPR}, cy = ${y / DPR};
      const d = await rig.drawnAt(cx, cy); const g = rig.pickAt(cx, cy);
      return { drawn: d ? d.toArray() : null, ground: g ? g.toArray() : null }; })()`);
    res[name] = r;
    console.log(name, JSON.stringify(r));
  }
  if (outJson) writeFileSync(outJson, JSON.stringify(res, null, 1));
}
await done(0);
