// The exposure check (the island engine's world layer, site/src/islands/sky.ts): render an island from where he
// stood for its cover photograph (`def.descent`: position, eye, target, fov) and compare a patch of the frame with
// the same patch of his photograph. Headless only, at device pixels.
//
//   node tools/page-checks/exposure.mjs <url> <outDir> [name:x,y,w,h ...]
//
// The patch named by the island (`def.exposureCheck`: { photo, patch }) is the one the exposure is matched on; more
// patches may be named on the command line (x, y, w, h in pixels of the photograph's 2200-wide rendition), each
// reported after the match. Without `def.exposureCheck` the first named patch is matched, and the photograph is the
// one named by PHOTO=<id> (default: none, and the check stops).
//
// Photo pixels to the window: the frame's vertical field of view is the descent's; the photograph is taken to fill
// the window's height at that field of view, centred, at its own aspect (a 1.5 photograph in a 1.67 window leaves
// a band at each side), or, with PHOTO_VFOV=<degrees> (its own solved vertical field), the height that angle takes
// in the frame. Means are taken in linear light. The exposure that matches is found by undoing the tone
// curve on the frame's mean (the frame was drawn at the exposure in force) and finding the exposure at which that
// scene colour comes out with the photograph's luminance; the difference per channel after it is in sRGB 0..255.
//
// Prints one line per patch and writes <outDir>/exposure-frame.png (the frame), <outDir>/exposure-photo.png (his
// photograph at the frame's height) and <outDir>/exposure-side.png (the two side by side, the patches outlined).
// Environment: WIDTH, HEIGHT, DPR (defaults 2000, 1200, 2).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { launch, setViewport, sleep } from './cdp.mjs';

const [url, outDir, ...named] = process.argv.slice(2);
if (!url || !outDir) {
  console.error('usage: node tools/page-checks/exposure.mjs <url> <outDir> [name:x,y,w,h ...]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);

const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'exposure-' });
const { page } = chrome;
await page.send('Page.enable');
await page.send('Runtime.enable');
await setViewport(page, W, H, DPR);
await page.send('Page.navigate', { url });
const done = async (code) => {
  await chrome.close();
  process.exit(code);
};
let up = false;
for (let i = 0; i < 200 && !up; i++) {
  up = (await page.ev('typeof window.__island === "object" && window.__island !== null')) === true;
  if (!up) await sleep(100);
}
if (!up || (await page.ev('__island.ready.then(() => "ready", (e) => String(e))')) !== 'ready') {
  console.error('the island did not come up');
  await done(1);
}
await page.ev('__island.pause()');

// ---- the vantage and the patches
const spec = await page.ev(`(() => {
  const d = __island.handle.ctx.def;
  const v = d.descent;
  if (!v) return null;
  const y = v.eye !== undefined ? __island.handle.ctx.heightAt(v.position[0], v.position[2]) + v.eye : v.position[1];
  return { position: [v.position[0], y, v.position[2]], target: v.target, fov: v.fov ?? __island.handle.ctx.camera.fov, check: d.exposureCheck ?? null, tone: d.light?.tone ?? 'aces', exposure: __island.info().exposure, sky: !!(d.sky && d.sky !== 'night') || new URLSearchParams(location.search).has('sky') };
})()`);
if (!spec) {
  console.error('the island has no descent: no vantage to render from');
  await done(1);
}
// name:x,y,w,h, or name:x,y,w,h/x2,y2,w2,h2 when the frame's own framing differs from the photograph's (the same
// material is then read from a second rectangle of the frame, in the same photo-pixel units)
const patches = named.map((s) => {
  const [name, rects] = s.split(':');
  const [rect, frameRect] = rects.split('/');
  return { name, rect: rect.split(',').map(Number), frameRect: frameRect ? frameRect.split(',').map(Number) : null };
});
const photo = spec.check?.photo ?? process.env.PHOTO;
if (spec.check) patches.unshift({ name: 'exposureCheck', rect: spec.check.patch });
if (!photo || patches.length === 0) {
  console.error('no photograph or no patch to match (def.exposureCheck, or PHOTO=<id> and a named patch)');
  await done(1);
}

await page.ev(`__island.setCamera({ position: ${JSON.stringify(spec.position)}, target: ${JSON.stringify(spec.target)}, fov: ${spec.fov} })`);
await page.ev('new Promise((res) => { let n = 6; const f = () => (--n <= 0 ? res(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })');
await sleep(300);

// ---- the photograph, read by the page's own decoder at the frame's height
const k = process.env.PHOTO_VFOV ? Math.tan((Number(process.env.PHOTO_VFOV) * Math.PI) / 360) / Math.tan((spec.fov * Math.PI) / 360) : 1;
const ph = Math.round(H * DPR * k);
const got = await page.ev(`(async () => {
  const img = new Image();
  img.src = '/photos/${photo}/2200.webp';
  await img.decode();
  const h = ${ph};
  const w = Math.round(img.naturalWidth * h / img.naturalHeight);
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  // as base64 RGB
  let s = '';
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; }
  for (let i = 0; i < rgb.length; i += 0x8000) s += String.fromCharCode.apply(null, rgb.subarray(i, i + 0x8000));
  return { w, h, natW: img.naturalWidth, natH: img.naturalHeight, b64: btoa(s) };
})()`);
const P = { w: got.w, h: got.h, data: Buffer.from(got.b64, 'base64') };
const scale = got.h / got.natH; // photo (2200 rendition) pixels to device pixels

// ---- the frame, in tiles (the DevTools socket stalls on one large screenshot)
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
const fw = Math.round(W * DPR);
const fh = Math.round(H * DPR);
const F = Buffer.alloc(fw * fh * 3);
for (let ty = 0; ty < H; ty += 300) {
  for (let tx = 0; tx < W; tx += 500) {
    const clip = { x: tx, y: ty, width: Math.min(500, W - tx), height: Math.min(300, H - ty), scale: 1 };
    const r = await page.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: false });
    const tile = decodePng(Buffer.from(r.data, 'base64'));
    const ox = Math.round(tx * DPR), oy = Math.round(ty * DPR);
    for (let y = 0; y < tile.height && oy + y < fh; y++) {
      for (let x = 0; x < tile.width && ox + x < fw; x++) {
        const si = (y * tile.width + x) * tile.channels;
        const di = ((oy + y) * fw + ox + x) * 3;
        F[di] = tile.data[si]; F[di + 1] = tile.data[si + 1]; F[di + 2] = tile.data[si + 2];
      }
    }
  }
}

// ---- the curves (three's, as site/src/islands/renderer.ts writes them in numbers)
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function aces(rgb, e) {
  const s = e / 0.6;
  const [r, g, b] = rgb.map((v) => v * s);
  const fit = (x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081);
  const i0 = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const i1 = fit(0.076 * r + 0.90834 * g + 0.01566 * b);
  const i2 = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const cl = (x) => Math.min(1, Math.max(0, x));
  return [cl(1.60475 * i0 - 0.53108 * i1 - 0.07367 * i2), cl(-0.10208 * i0 + 1.10813 * i1 - 0.00605 * i2), cl(-0.00327 * i0 - 0.07276 * i1 + 1.07602 * i2)];
}
function neutral(rgb, e) {
  const c = rgb.map((v) => v * e);
  const x = Math.min(...c);
  const off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  for (let k = 0; k < 3; k++) c[k] -= off;
  const peak = Math.max(...c);
  const start = 0.76;
  if (peak < start) return c;
  const d = 1 - start;
  const np = 1 - (d * d) / (peak + d - start);
  const g = 1 - 1 / (0.15 * (peak - np) + 1);
  return c.map((v) => (v * np) / peak + (np - (v * np) / peak) * g);
}
const curve = spec.tone === 'neutral' ? neutral : aces;
/** Linear shown colour -> scene colour at exposure e, in closed form (renderer.ts, sceneFromShown). */
const inv3 = (m) => {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
};
const mul3 = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const IN_INV = inv3([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]]);
const OUT_INV = inv3([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]]);
function undo(shownLin, e) {
  const o = shownLin.map((v) => Math.min(0.995, v));
  if (spec.tone !== 'neutral') {
    const x = mul3(OUT_INV, o).map((y) => {
      const t = Math.min(1, Math.max(0, y));
      const a = 1 - 0.983729 * t, b = 0.0245786 - 0.432951 * t, c = -(0.000090537 + 0.238081 * t);
      return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
    });
    return mul3(IN_INV, x).map((v) => Math.max(0, (v * 0.6) / e));
  }
  const c = o.slice();
  const np = Math.max(...c);
  const start = 0.76, d = 1 - start;
  if (np >= start) {
    const n = Math.min(np, 0.9999);
    const peak = start - d + (d * d) / (1 - n);
    const g = 1 - 1 / (0.15 * (peak - n) + 1);
    for (let k = 0; k < 3; k++) c[k] = ((c[k] - n * g) * peak) / (n * (1 - g));
  }
  const least = Math.min(...c);
  const m = least < 0.04 ? Math.sqrt(Math.max(0, least) / 6.25) : least + 0.04;
  return c.map((v) => Math.max(0, (v - least + m) / e));
}
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

// ---- the patches
const offX = (fw - P.w) / 2; // the photograph centred in the window
const offY = (fh - P.h) / 2;
function mean(buf, bw, x0, y0, w, h) {
  const acc = [0, 0, 0];
  let n = 0;
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(fh, Math.round(y0 + h)); y++) {
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(bw, Math.round(x0 + w)); x++) {
      const i = (y * bw + x) * 3;
      for (let k = 0; k < 3; k++) acc[k] += toLin(buf[i + k] / 255);
      n++;
    }
  }
  return acc.map((v) => v / Math.max(1, n));
}
const s255 = (lin) => lin.map((v) => Math.round(255 * toSrgb(Math.min(1, Math.max(0, v)))));
let matched = spec.exposure;
const rows = [];
patches.forEach((p, i) => {
  const [x, y, w, h] = p.rect.map((v) => v * scale);
  const [fx, fy, fw2, fh2] = (p.frameRect ?? p.rect).map((v) => v * scale);
  const photoLin = mean(P.data, P.w, x, y, w, h);
  const frameLin = mean(F, fw, fx + offX, fy + offY, fw2, fh2);
  const sceneC = undo(frameLin, spec.exposure);
  if (i === 0) {
    // the exposure at which the frame's patch comes out with the photograph's luminance (bisection; the curve rises)
    let lo = 0.05;
    let hi = 20;
    for (let it = 0; it < 60; it++) {
      const m = Math.sqrt(lo * hi);
      if (lum(curve(sceneC, m)) < lum(photoLin)) lo = m;
      else hi = m;
    }
    matched = Math.sqrt(lo * hi);
  }
  const at = s255(curve(sceneC, matched));
  const before = s255(frameLin);
  const his = s255(photoLin);
  rows.push({ name: p.name, rect: p.rect, frameRect: p.frameRect ?? p.rect, his, frame: before, after: at, diff: at.map((v, k) => v - his[k]) });
});
if (spec.sky) {
  // Under the world layer the dome is anchored to his photograph as shown and the sun is scaled to the dome, so all
  // light goes as 1 / exposure and the exposure cancels on screen: the factor is the patch's albedo gain instead
  // (in linear light), with the light left as it is.
  console.log(`a sky is set: the exposure cancels on screen (dome and sun scale with it). His ${patches[0].name} asks for its albedo x${(matched / spec.exposure).toFixed(3)} in linear light; the columns "at" below show the frame with that gain`);
} else console.log(`exposure in force ${spec.exposure}; the exposure that matches his ${patches[0].name}: ${matched.toFixed(3)} (x${(matched / spec.exposure).toFixed(3)})`);
const signed = (d) => d.map((v) => (v > 0 ? '+' : '') + v).join(', ');
for (const r of rows) console.log(`  ${r.name.padEnd(14)} his ${r.his.join(',').padEnd(12)} frame ${r.frame.join(',').padEnd(12)} (${signed(r.frame.map((v, k) => v - r.his[k]))})  at ${matched.toFixed(2)}: ${r.after.join(',').padEnd(12)} (${signed(r.diff)})`);

// ---- the images: the frame, the photograph, and the two side by side (each cut to the photograph's footprint)
writeFileSync(join(outDir, 'exposure-frame.png'), encodePng(fw, fh, F));
writeFileSync(join(outDir, 'exposure-photo.png'), encodePng(P.w, P.h, P.data));
const cut = Math.max(0, Math.round(offX));
const cutY = Math.max(0, Math.round(offY));
const cw = Math.min(P.w, fw);
const sh = Math.min(P.h, fh);
const side = Buffer.alloc(cw * 2 * fh * 3);
for (let y = 0; y < sh; y++) {
  for (let x = 0; x < cw; x++) {
    const a = ((y + cutY) * fw + x + cut) * 3;
    const b = (y * P.w + x) * 3;
    const o = (y * cw * 2 + x) * 3;
    const o2 = (y * cw * 2 + cw + x) * 3;
    F.copy(side, o, a, a + 3);
    P.data.copy(side, o2, b, b + 3);
  }
}
for (const r of rows) {
  for (const base of [0, cw]) {
    const [x, y, w, h] = (base === 0 ? r.frameRect : r.rect).map((v) => Math.round(v * scale));
    for (let k = 0; k < w; k++) for (const yy of [y, y + h]) { const o = (Math.min(fh - 1, yy) * cw * 2 + base + Math.min(cw - 1, x + k)) * 3; side[o] = 255; side[o + 1] = 0; side[o + 2] = 0; }
    for (let k = 0; k < h; k++) for (const xx of [x, x + w]) { const o = (Math.min(fh - 1, y + k) * cw * 2 + base + Math.min(cw - 1, xx)) * 3; side[o] = 255; side[o + 1] = 0; side[o + 2] = 0; }
  }
}
writeFileSync(join(outDir, 'exposure-side.png'), encodePng(cw * 2, fh, side));
console.log('wrote', join(outDir, 'exposure-side.png'));
await done(0);
