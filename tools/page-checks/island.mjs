// Frames and numbers from an island page (the island engine, site/src/islands), headless only, at device pixels.
// Built on cdp.mjs: headless Chrome with the GPU on, 2000x1200 CSS px at 2x unless told otherwise.
//
//   node tools/page-checks/island.mjs <url> <outDir> <step> [<step> ...]
//
// Steps run in the order given. The island is paused first, so nothing drifts between frames.
//   view:<az>,<el>[,<dist>]            set the orbit (degrees; metres, or leave out for the fitted distance) and
//                                      save the whole window as PNG at device pixels (4000x2400)
//   cam:<px>,<py>,<pz>,<tx>,<ty>,<tz>[,<fov>]
//                                      a free vantage: the camera at p looking at t (world metres), saved the same way
//   crop:<x>,<y>,<w>,<h>               a rectangle of the window as it stands (CSS px), saved 1:1 at device pixels
//                                      (a 500x300 rectangle is a 1000x600 image); follows a view or a cam
//   bench:<n>                          n frames back to back, each awaited to GPU completion: median and p95 ms
//   size:<w>,<h>                       resize the window (CSS px) and save a frame once it has settled
//   run:<ms>                           let the island run by itself for a while (resume, wait, pause), then save a frame
//   eval:<js>                          evaluate an expression in the page and print its value
//
// Prints __island.info() after loading and at the end, bench numbers, and every console error, warning and
// page exception. Exit code 1 if the island did not come up, 3 if the page logged an error or a warning.
//
//   node tools/page-checks/island.mjs http://127.0.0.1:4370/lab/island-australia/ /tmp/out \
//     view:0,30 crop:700,400,500,300 view:90,30 view:180,30 view:270,30 bench:120
//   node tools/page-checks/island.mjs 'http://127.0.0.1:4370/lab/island-australia/?webgl&tier=2' /tmp/out view:0,30 bench:120
//
// Environment: WIDTH, HEIGHT, DPR override the window (defaults 2000, 1200, 2). Before a bench, take the timing
// lock (mkdir tools/page-checks/.timing-lock) and note other headless Chromes: numbers taken beside them are provisional.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir, ...steps] = process.argv.slice(2);
if (!url || !outDir || steps.length === 0) {
  console.error('usage: node tools/page-checks/island.mjs <url> <outDir> view:<az>,<el>[,<dist>] [crop:<x>,<y>,<w>,<h>] [cam:...] [bench:<n>] ... (see the head of this file)');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
let W = Number(process.env.WIDTH ?? 2000);
let H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'island-' });
const { page } = chrome;
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') {
    problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text ?? 'page error'));
  } else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) {
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
  } else if (d.method === 'Runtime.consoleAPICalled' && /governor/.test(d.params.args?.[0]?.value ?? '')) {
    console.log((d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' '));
  } else if (d.method === 'Log.entryAdded' && (d.params.entry.level === 'error' || d.params.entry.level === 'warning')) {
    problems.push(`log.${d.params.entry.level}: ${d.params.entry.text.slice(0, 400)}`);
  }
});
await page.send('Page.enable');
await page.send('Runtime.enable');
await page.send('Log.enable');
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });

const finish = async (code) => {
  if (problems.length) console.log('page problems:\n  ' + [...new Set(problems)].slice(0, 12).join('\n  '));
  else console.log('page problems: none');
  await chrome.close();
  process.exit(code || (problems.length ? 3 : 0));
};

let up = false;
for (let i = 0; i < 200 && !up; i++) {
  up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
  if (!up) await sleep(100);
}
if (!up) {
  console.error('no window.__island after 20 s: the page did not mount an island');
  await finish(1);
}
const ready = await page.ev('Promise.race([__island.ready.then(() => "ready", (e) => "failed: " + (e && e.message || e)), new Promise((r) => setTimeout(() => r("not ready after 30 s"), 30000))])');
if (ready !== 'ready') {
  console.error('island', typeof ready === 'string' ? ready : JSON.stringify(ready));
  await finish(1);
}
/** A few animation frames, then the canvas's fade-in if it is still running, then one more frame for the compositor. */
const settle = async (frames = 4) => {
  await page.ev(`new Promise((res) => { let n = ${frames}; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
  for (let i = 0; i < 40; i++) {
    if ((await page.ev('getComputedStyle(document.querySelector("canvas")).opacity')) === '1') break;
    await sleep(50);
  }
  await sleep(120);
};
await page.ev('__island.pause()');
await settle();
console.log('info:', JSON.stringify(await page.ev('__island.info()')));

// PNG, just enough of it: the DevTools socket stalls on a screenshot much over 3 MB, so a frame is taken as tiles
// of at most 500x300 CSS px and joined here into one image, pixel for pixel. (A tile of textured ground at device
// pixels compresses to about 2 bytes a pixel: 1000x600 CSS px of it at 2x is 4 to 5 MB and never arrives.)
/** A PNG (8-bit RGB or RGBA, not interlaced) as { width, height, channels, data } with rows unfiltered. */
function decodePng(buf) {
  let o = 8;
  let width = 0, height = 0, channels = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const type = buf.toString('latin1', o + 4, o + 8);
    const body = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      if (body[8] !== 8 || (body[9] !== 2 && body[9] !== 6) || body[12] !== 0) throw new Error(`png: depth ${body[8]}, colour type ${body[9]}, interlace ${body[12]} not handled`);
      channels = body[9] === 2 ? 3 : 4;
    } else if (type === 'IDAT') idat.push(body);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? data[dst + x - channels] : 0;
      const b = y > 0 ? data[dst + x - stride] : 0;
      const c = x >= channels && y > 0 ? data[dst + x - stride - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      data[dst + x] = v & 255;
    }
  }
  return { width, height, channels, data };
}
/** RGB rows (3 bytes a pixel) as a PNG file. */
function encodePng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}

let shots = 0;
let label = 'frame';
/** Save a rectangle of the window (CSS px; the whole window by default) as PNG at device pixels. */
const save = async (name, rect) => {
  const R = rect ?? { x: 0, y: 0, width: W, height: H };
  const pw = Math.round(R.width * DPR);
  const ph = Math.round(R.height * DPR);
  const out = Buffer.alloc(pw * ph * 3);
  const TW = 500, TH = 300;
  for (let ty = 0; ty < R.height; ty += TH) {
    for (let tx = 0; tx < R.width; tx += TW) {
      const clip = { x: R.x + tx, y: R.y + ty, width: Math.min(TW, R.width - tx), height: Math.min(TH, R.height - ty), scale: 1 };
      const r = await Promise.race([page.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: false }), sleep(20000).then(() => ({}))]);
      if (!r.data) { problems.push(`no screenshot for ${name} at ${tx},${ty}`); return; }
      const tile = decodePng(Buffer.from(r.data, 'base64'));
      const ox = Math.round(tx * DPR), oy = Math.round(ty * DPR);
      for (let y = 0; y < tile.height && oy + y < ph; y++) {
        for (let x = 0; x < tile.width && ox + x < pw; x++) {
          const si = (y * tile.width + x) * tile.channels;
          const di = ((oy + y) * pw + ox + x) * 3;
          out[di] = tile.data[si]; out[di + 1] = tile.data[si + 1]; out[di + 2] = tile.data[si + 2];
        }
      }
    }
  }
  const file = join(outDir, `${String(++shots).padStart(2, '0')}-${name}.png`);
  writeFileSync(file, encodePng(pw, ph, out));
  console.log('saved', file, `${pw}x${ph}`);
};
const num = (s) => s.split(',').map(Number);

for (const step of steps) {
  const k = step.indexOf(':');
  const kind = k < 0 ? step : step.slice(0, k);
  const arg = k < 0 ? '' : step.slice(k + 1);
  if (kind === 'view') {
    const [az, el, dist] = num(arg);
    await page.ev(`__island.setView({ az: ${az}, el: ${el}${Number.isFinite(dist) ? `, dist: ${dist}` : ''} })`);
    await settle();
    label = `view-${az}-${el}${Number.isFinite(dist) ? `-${dist}` : ''}`;
    await save(label);
  } else if (kind === 'cam') {
    const [px, py, pz, tx, ty, tz, fov] = num(arg);
    await page.ev(`__island.setCamera({ position: [${px}, ${py}, ${pz}], target: [${tx}, ${ty}, ${tz}]${Number.isFinite(fov) ? `, fov: ${fov}` : ''} })`);
    await settle();
    label = `cam-${Math.round(px)}-${Math.round(py)}-${Math.round(pz)}`;
    await save(label);
  } else if (kind === 'crop') {
    const [x, y, w, h] = num(arg);
    await save(`${label}-crop-${x}-${y}-${w}x${h}`, { x, y, width: w, height: h });
  } else if (kind === 'bench') {
    const r = await page.ev(`__island.bench(${Number(arg) || 120})`);
    console.log('bench:', JSON.stringify(r), JSON.stringify(await page.ev('(({ backend, tier, canvas, drawCalls, triangles, shadowMap, antialias }) => ({ backend, tier, canvas, drawCalls, triangles, shadowMap, antialias }))(__island.info())')));
  } else if (kind === 'size') {
    [W, H] = num(arg);
    await setViewport(page, W, H, DPR);
    await settle(6);
    label = `size-${W}x${H}`;
    await save(label);
    console.log('after resize:', JSON.stringify(await page.ev('(({ canvas, css, view }) => ({ canvas, css, view }))(__island.info())')));
  } else if (kind === 'run') {
    await page.ev('__island.resume()');
    await sleep(Number(arg) || 1000);
    await page.ev('__island.pause()');
    await settle();
    label = `run-${arg}`;
    await save(label);
  } else if (kind === 'eval') {
    console.log('eval:', JSON.stringify(await page.ev(arg)));
  } else {
    console.error(`unknown step ${step}`);
  }
}
console.log('info:', JSON.stringify(await page.ev('__island.info()')));
await finish(0);
