// The islands page's About panel and its match, checked (islands/page/about.ts, AboutPanels.astro; the engine's
// handle.match, the manual in site/src/islands/types.ts, DESCENT, THE MATCH). Headless only, at device pixels; built
// on cdp.mjs.
//
//   node tools/page-checks/about-match.mjs <island> <outDir> [--base <origin>] [--query <&more>] [--reduced] [--keys]
//
// On the islands page at ?island=<island>, the drift off and the island paused (its time held, so a frame drawn at
// the same pose is the same picture; the flight still flies): the first screen (first.jpg) and a 1:1 crop of the
// room's words with the control (control.png, at 1:1); the panel open (panel.jpg, and scrolled to its end,
// panel-end.jpg); Show the match pressed and the flight
// shot at its start, its middle and its end (flight-0, -0.5, -1); before that the first picture clicked, larger
// (zoom.jpg), and Escape (the picture goes, the panel stays); the photograph laid at half strength (overlay.jpg,
// with the panel's button and slider), then with the panel hidden the render alone at the end pose (render.jpg),
// the photograph alone (photo.jpg) and the two at half (half.jpg). The match: the grey mean absolute difference of
// the photograph against the render over the middle 80% (320 px wide), as they stand and at the best scale and shift
// (a search over 0.86 to 1.14 and 3 grey px as trip-match.mjs makes it), then a finer shift alone at 640 px wide
// (CSS px); a registered match has its best at scale 1 and shift 0. Then back (back.jpg: the panel again), closed,
// and the first screen again (after.jpg) against before.jpg (the same pose, paused): the eye's numbers, and the mean
// absolute difference per channel at device pixels, over the whole window and over what does not move by itself
// (a paused island's frame hooks still step, so wind and riders move while the flight is drawn: before-moved.jpg,
// two seconds of frames at the same pose, marks them); under 1 level is the mark.
// --reduced: prefers-reduced-motion, and the flight's progress sampled: it should go from 0 to 1 in one step.
// --keys: the control focused and Enter pressed, Tab, then Escape: where the focus is at each step.
// Prints one JSON line per check and writes about.json. Environment: WIDTH, HEIGHT, DPR (2000, 1200, 2).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, setViewport, sleep } from './cdp.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sharp = createRequire(join(ROOT, 'site', 'package.json'))('sharp');
const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return false;
  argv.splice(i, 1);
  return true;
};
const opt = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = argv[i + 1];
  argv.splice(i, 2);
  return v;
};
const base = opt('base', 'http://127.0.0.1:4904').replace(/\/$/, '');
const extra = opt('query', '');
const reduced = flag('reduced');
const keys = flag('keys');
// --measure <dir>: the match's numbers again from a run's render.jpg and photo.jpg, nothing launched
const measureDir = opt('measure', '');
if (measureDir) {
  const { readFileSync } = await import('node:fs');
  const W0 = Number(process.env.WIDTH ?? 2000);
  const H0 = Number(process.env.HEIGHT ?? 1200);
  console.log(JSON.stringify(await measureWith(readFileSync(join(measureDir, 'photo.jpg')), readFileSync(join(measureDir, 'render.jpg')), W0, H0)));
  process.exit(0);
}
const [id, outDir] = argv;
if (!id || !outDir) {
  console.error('usage: node tools/page-checks/about-match.mjs <island> <outDir> [--base] [--query] [--reduced] [--keys] (see the head)');
  process.exit(2);
}
const W = Number(process.env.WIDTH ?? 2000);
const H = Number(process.env.HEIGHT ?? 1200);
const DPR = Number(process.env.DPR ?? 2);
mkdirSync(outDir, { recursive: true });
const chrome = await launch({ width: W, height: H, dpr: DPR, prefix: 'aboutmatch-' });
const page = chrome.page;
await setViewport(page, W, H, DPR);
await page.send('Page.enable');
await page.send('Runtime.enable');
const problems = [];
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') problems.push('exception: ' + (d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails?.text));
  else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning'))
    problems.push(`console.${d.params.type}: ` + (d.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
});
if (reduced) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const ev = async (expr) => {
  const r = await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`${expr.slice(0, 80)}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result?.value;
};
const png = async (clip) => Buffer.from((await page.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) })).data, 'base64');
const jpg = async () => Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data, 'base64');
/** Saved as JPEG (quality 85) unless it is the crop at 1:1 (control.png); the PNG is what is measured. */
const save = async (name, buf) => {
  if (name.endsWith('.png') && name !== 'control.png') await sharp(buf).jpeg({ quality: 85 }).toFile(join(outDir, name.replace(/\.png$/, '.jpg')));
  else writeFileSync(join(outDir, name), buf);
  return buf;
};
const raf = (n = 2) => ev(`new Promise((r) => { let k = ${n}; const f = () => (--k <= 0 ? r(0) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const out = { id, window: [W, H, DPR], reduced, keys };
const report = (k, v) => {
  out[k] = v;
  console.log(JSON.stringify({ [k]: v }));
};
const done = async (code = 0) => {
  out.problems = [...new Set(problems)];
  console.log(out.problems.length ? 'problems:\n  ' + out.problems.join('\n  ') : 'problems: none');
  writeFileSync(join(outDir, 'about.json'), JSON.stringify(out, null, 1) + '\n');
  await chrome.close();
  process.exit(code);
};

// ---- the island up, still
await page.send('Page.navigate', { url: `${base}/lab/islands/?island=${id}${extra}` });
let s = null;
for (let i = 0; i < 1200; i++) {
  await sleep(50);
  s = await ev('(() => { const h = window.__island && __island.handle; if (h) h.ctx.rig.drift = false; return window.__islandsPage ? __islandsPage.state() : null; })()').catch(() => null);
  if (s && s.up && !s.running && (s.mounted || (await ev('!!document.documentElement.dataset.fallback')))) break;
}
// a picture stands in for the island (a phone, fallback.ts): the panel and its pictures only
const live = !!s?.mounted;
if (!s?.up) {
  console.error(`about-match ${id}: the island did not come up (${JSON.stringify(s)})`);
  await done(1);
}
await sleep(2500);
await save('first.png', await png());
const head = await ev(`(() => { const b = document.querySelector('[data-room-words="${id}"] .room__head'); const r = b && b.getBoundingClientRect(); const c = document.querySelector('[data-about-open="${id}"]'); const q = c && c.getBoundingClientRect(); return r && q ? { head: [r.x, r.y, r.width, r.height], control: [q.x, q.y, q.width, q.height], font: getComputedStyle(c).fontSize } : null; })()`);
report('control', head);
if (!head) await done(1);
const pad = 24;
await save('control.png', await png({ x: Math.max(0, head.head[0] - pad), y: Math.max(0, head.head[1] - pad), width: Math.min(W, Math.max(head.head[2], head.control[0] + head.control[2] - head.head[0]) + 2 * pad), height: head.head[3] + 2 * pad }));

if (keys) {
  const key = async (k, code, vk) => {
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(k === 'Enter' ? { text: '\r' } : {}) });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
    await sleep(350);
  };
  const where = () => ev(`(() => { const a = document.activeElement; return { tag: a && a.tagName, text: a && (a.textContent || '').trim().slice(0, 40), inPanel: !!(a && a.closest('[data-about-layer]')), about: __about.state().state, entering: __islandsPage.state().entering }; })()`);
  await ev(`document.querySelector('[data-about-open="${id}"]').focus()`);
  const steps = { focused: await where() };
  await key('Enter', 'Enter', 13);
  steps.enter = await where();
  await key('Tab', 'Tab', 9);
  steps.tab = await where();
  await key('Tab', 'Tab', 9);
  steps.tab2 = await where();
  await key('Escape', 'Escape', 27);
  steps.escape = await where();
  report('keys', steps);
  await done(0);
}

// ---- before, the panel, the match
if (!live) {
  await ev(`__about.open(${JSON.stringify(id)})`);
  await sleep(450);
  await save('panel.png', await png());
  report('panel', await ev('(() => { const p = document.querySelector("[data-about-for]:not([hidden])"); const b = p && p.querySelector("[data-about-body]"); const row = p && p.querySelector("[data-about-match-row]"); return { state: __about.state(), matchRow: row ? !row.hidden : null, scroll: b ? [b.clientHeight, b.scrollHeight] : null, strip: (() => { const r = document.querySelector("[data-strip]").getBoundingClientRect(); return [r.y, r.height]; })(), layerOnTop: document.elementFromPoint(innerWidth / 2, innerHeight - 40)?.closest("[data-about-layer]") !== null }; })()'));
  await ev('(() => { const b = document.querySelector("[data-about-for]:not([hidden]) [data-about-body]"); b.scrollTop = b.scrollHeight; })()');
  await sleep(300);
  await save('panel-end.png', await png());
  await ev('__about.close()');
  await sleep(450);
  report('closed', await ev('({ about: __about.state(), voidOpacity: getComputedStyle(document.querySelector("[data-void]")).opacity, voidInert: document.querySelector("[data-void]").inert })'));
  await done(0);
}
await ev('__island.pause()');
await ev('__island.handle.ctx.requestFrame()');
await raf(3);
await sleep(200);
const before = await save('before.png', await png());
const poseBefore = await ev('__island.pose()');
// what moves by itself at this pose while the island is paused (its frame hooks still step: wind, riders): two
// seconds of frames drawn at the same pose, so the after can be judged where nothing moves by itself
await ev('new Promise((r) => { const end = performance.now() + 2000; const f = () => { __island.handle.ctx.requestFrame(); if (performance.now() < end) requestAnimationFrame(f); else r(0); }; f(); })');
await raf(3);
const moved = await save('before-moved.png', await png());
await ev(`__about.open(${JSON.stringify(id)})`);
await sleep(450);
await save('panel.png', await png());
await ev('(() => { const b = document.querySelector("[data-about-for]:not([hidden]) [data-about-body]"); b.scrollTop = b.scrollHeight; })()');
await sleep(300);
await save('panel-end.png', await png());
await ev('(() => { const b = document.querySelector("[data-about-for]:not([hidden]) [data-about-body]"); b.scrollTop = 0; })()');
await sleep(200);
report('panel', await ev('(() => { const p = document.querySelector("[data-about-for]:not([hidden])"); const b = p && p.querySelector("[data-about-body]"); const go = p && p.querySelector("[data-about-match]"); return { state: __about.state(), button: go && !go.closest("[hidden]") ? go.textContent.trim() : null, scroll: b ? [b.clientHeight, b.scrollHeight] : null, voidOpacity: getComputedStyle(document.querySelector("[data-void]")).opacity, voidInert: document.querySelector("[data-void]").inert, focusInPanel: !!document.activeElement.closest("[data-about-layer]") }; })()'));
// a picture larger: a real click on the first one, then Escape (the panel stays open)
const pic = await ev('(() => { const i = document.querySelector("[data-about-for]:not([hidden]) [data-about-zoom] img"); if (!i) return null; const b = i.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()');
if (pic) {
  const click = async (x, y) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
  };
  await click(pic[0], pic[1]);
  await sleep(400);
  await save('zoom.png', await png());
  const z = await ev('(() => { const v = document.querySelector("[data-about-viewer]"); const i = v && v.querySelector("img"); const b = i && i.getBoundingClientRect(); return { shown: !!v && !v.hidden, img: b ? [Math.round(b.width), Math.round(b.height)] : null, natural: i ? [i.naturalWidth, i.naturalHeight] : null, focus: document.activeElement && document.activeElement.textContent.trim() }; })()');
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(300);
  z.afterEscape = await ev('({ viewer: !document.querySelector("[data-about-viewer]").hidden, panel: __about.state().state, focusOnPicture: !!document.activeElement.closest("[data-about-zoom]") })');
  report('zoom', z);
}
if (!out.panel.button) {
  console.log('no match button on this island (a picture stands in, or no descent)');
  await ev('__about.close()');
  await done(0);
}
const progress = () => ev('__island.handle.ctx.descent');
await ev('void (window.__aboutFlight = __about.match())');
const seen = [];
const t0 = Date.now();
const shotAt = {};
while (Date.now() - t0 < 20000) {
  const p = await progress();
  seen.push([Date.now() - t0, Math.round(p * 1000) / 1000]);
  if (shotAt[0] === undefined && p > 0) {
    shotAt[0] = Math.round(p * 1000) / 1000;
    await save('flight-0.jpg', await jpg());
  }
  if (shotAt[0.5] === undefined && p >= 0.5) {
    shotAt[0.5] = Math.round(p * 1000) / 1000;
    await save('flight-0.5.jpg', await jpg());
  }
  if (p >= 1) break;
  await sleep(reduced ? 5 : 20);
}
await ev('window.__aboutFlight');
shotAt[1] = Math.round((await progress()) * 1000) / 1000;
await save('flight-1.jpg', await jpg());
const steps = seen.filter(([, p]) => p > 0 && p < 1).length;
report('flight', { ms: seen.length ? seen[seen.length - 1][0] : null, samplesBetween: steps, shotsAtProgress: shotAt, first: seen.slice(0, 3), state: await ev('__about.state()') });
await sleep(900); // the photograph's fade in
await save('overlay.png', await png());
const laid = await ev('__about.state().laid');
report('laid', laid);
if (laid) {
  await ev('document.querySelector("[data-about-layer]").style.visibility = "hidden"');
  await ev('__about.blend(0)');
  await raf(3);
  const render = await save('render.png', await png());
  await ev('__about.blend(1)');
  await raf(3);
  const photo = await save('photo.png', await png());
  await ev('__about.blend(0.5)');
  await raf(3);
  await save('half.png', await png());
  await ev('document.querySelector("[data-about-layer]").style.visibility = ""');
  report('match', await measureWith(photo, render, W, H));
}
await ev('__about.back()');
await sleep(450);
await save('back.png', await png());
report('back', await ev('__about.state()'));
await ev('__about.close()');
await sleep(450);
await raf(3);
const after = await save('after.png', await png());
const mask = await stillMask(before, moved);
report('afterVsBefore', { pose: same(poseBefore, await ev('__island.pose()')), all: await diff(before, after), still: await diff(before, after, mask) });
// and after the same two seconds of frames at that pose (what streams in by the eye's place catching up)
await ev('new Promise((r) => { const end = performance.now() + 2000; const f = () => { __island.handle.ctx.requestFrame(); if (performance.now() < end) requestAnimationFrame(f); else r(0); }; f(); })');
await raf(3);
const settled = await save('after-settled.png', await png());
report('settledVsBefore', { all: await diff(before, settled), still: await diff(before, settled, mask) });
report('closed', await ev('({ about: __about.state(), voidOpacity: getComputedStyle(document.querySelector("[data-void]")).opacity, voidInert: document.querySelector("[data-void]").inert, rig: __island.pose() && { locked: __island.handle.ctx.rig.locked } })'));
await ev('__island.resume()');
await done(0);

// ---- the measures
/** The eye before and after: the largest difference in metres and in degrees. */
function same(a, b) {
  if (!a || !b) return null;
  const m = Math.max(...a.eye.map((v, i) => Math.abs(v - b.eye[i])));
  const d = Math.max(Math.abs(a.heading - b.heading), Math.abs(a.pitch - b.pitch), Math.abs(a.fov - b.fov));
  return { metres: Number(m.toExponential(2)), degrees: Number(d.toExponential(2)) };
}
/** The pixels that did not move by themselves (within 2 levels on every channel between a and b, and 2 px round). */
async function stillMask(a, b) {
  const { data: A, info } = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const B = await sharp(b).removeAlpha().raw().toBuffer();
  const w = info.width;
  const h = info.height;
  const moving = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (Math.abs(A[3 * i] - B[3 * i]) > 2 || Math.abs(A[3 * i + 1] - B[3 * i + 1]) > 2 || Math.abs(A[3 * i + 2] - B[3 * i + 2]) > 2) moving[i] = 1;
  const keep = new Uint8Array(w * h).fill(1);
  const R = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!moving[y * w + x]) continue;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const X = x + dx;
      const Y = y + dy;
      if (X >= 0 && Y >= 0 && X < w && Y < h) keep[Y * w + X] = 0;
    }
  }
  return keep;
}
async function diff(a, b, mask) {
  const A = await sharp(a).removeAlpha().raw().toBuffer();
  const B = await sharp(b).removeAlpha().raw().toBuffer();
  let sum = 0;
  let n = 0;
  let worst = 0;
  let over8 = 0;
  for (let i = 0; i < A.length; i++) {
    if (mask && !mask[Math.floor(i / 3)]) continue;
    const d = Math.abs(A[i] - B[i]);
    sum += d;
    n++;
    if (d > worst) worst = d;
    if (d > 8) over8++;
  }
  return { meanLevels: Math.round((sum / Math.max(1, n)) * 1000) / 1000, worst, over8Share: Math.round((over8 / Math.max(1, n)) * 1e5) / 1e5, ...(mask ? { share: Math.round((n / A.length) * 1000) / 1000 } : {}) };
}
async function measureWith(photo, render, W, H) {
  const grey = async (buf, gw) => sharp(buf).resize(gw, Math.round((gw * H) / W), { fit: 'fill' }).greyscale().raw().toBuffer();
  const mad = (a, b, gw, gh, sc = 1, dx = 0, dy = 0) => {
    let sum = 0;
    let n = 0;
    const cx = gw / 2;
    const cy = gh / 2;
    for (let y = Math.round(gh * 0.1); y < gh * 0.9; y++) {
      for (let x = Math.round(gw * 0.1); x < gw * 0.9; x++) {
        const u = cx + (x - cx - dx) / sc;
        const v = cy + (y - cy - dy) / sc;
        const x0 = Math.floor(u);
        const y0 = Math.floor(v);
        if (x0 < 0 || y0 < 0 || x0 >= gw - 1 || y0 >= gh - 1) continue;
        const fx = u - x0;
        const fy = v - y0;
        const i = y0 * gw + x0;
        const val = (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + gw] * (1 - fx) + b[i + gw + 1] * fx) * fy;
        sum += Math.abs(a[y * gw + x] - val);
        n++;
      }
    }
    return sum / n;
  };
  // as trip-match.mjs: 320 px wide, scale 0.86 to 1.14, shift 3 grey px
  const GW = 320;
  const GH = Math.round((GW * H) / W);
  const a = await grey(photo, GW);
  const b = await grey(render, GW);
  let best = { s: 1, dx: 0, dy: 0, m: mad(a, b, GW, GH) };
  const asIs = best.m;
  for (let sc = 0.86; sc <= 1.1401; sc += 0.005) {
    for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
      const m = mad(a, b, GW, GH, sc, dx, dy);
      if (m < best.m - 1e-9) best = { s: Math.round(sc * 1000) / 1000, dx, dy, m };
    }
  }
  // finer: the shift alone at 640 px wide (3.1 CSS px a step), at scale 1
  const FW = 640;
  const FH = Math.round((FW * H) / W);
  const fa = await grey(photo, FW);
  const fb = await grey(render, FW);
  let fine = { dx: 0, dy: 0, m: mad(fa, fb, FW, FH) };
  for (let dx = -8; dx <= 8; dx++) for (let dy = -8; dy <= 8; dy++) {
    const m = mad(fa, fb, FW, FH, 1, dx, dy);
    if (m < fine.m - 1e-9) fine = { dx, dy, m };
  }
  // the same measure with the render shifted 20 CSS px: how much the number moves when the match is off by that
  const off = mad(a, b, GW, GH, 1, Math.round((20 * GW) / W), 0);
  const px = W / GW;
  const fpx = W / FW;
  // the edges: the gradient's size (a Sobel) of each, and their normalised correlation over the middle 80%, as they
  // stand and at the best scale (0.95 to 1.05) and shift (6 px at 320 wide, then refined at 640 wide). It reads where
  // the two have their edges, not their light, so a photograph at dusk and a render by day can still be compared: a
  // registered match peaks at scale 1 and shift 0 (one step at 640 wide is 3.1 CSS px)
  const edges = (g, gw, gh) => {
    const e = new Float32Array(gw * gh);
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x;
      const gx = g[i - gw + 1] + 2 * g[i + 1] + g[i + gw + 1] - g[i - gw - 1] - 2 * g[i - 1] - g[i + gw - 1];
      const gy = g[i + gw - 1] + 2 * g[i + gw] + g[i + gw + 1] - g[i - gw - 1] - 2 * g[i - gw] - g[i - gw + 1];
      e[i] = Math.hypot(gx, gy);
    }
    return e;
  };
  const ncc = (a, b, gw, gh, sc = 1, dx = 0, dy = 0) => {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    const cx = gw / 2;
    const cy = gh / 2;
    for (let y = Math.round(gh * 0.1); y < gh * 0.9; y++) {
      for (let x = Math.round(gw * 0.1); x < gw * 0.9; x++) {
        const u = cx + (x - cx - dx) / sc;
        const v = cy + (y - cy - dy) / sc;
        const x0 = Math.floor(u);
        const y0 = Math.floor(v);
        if (x0 < 0 || y0 < 0 || x0 >= gw - 1 || y0 >= gh - 1) continue;
        const fx = u - x0;
        const fy = v - y0;
        const i = y0 * gw + x0;
        const q = (b[i] * (1 - fx) + b[i + 1] * fx) * (1 - fy) + (b[i + gw] * (1 - fx) + b[i + gw + 1] * fx) * fy;
        const p = a[y * gw + x];
        sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; n++;
      }
    }
    const cov = sab / n - (sa / n) * (sb / n);
    const va = saa / n - (sa / n) ** 2;
    const vb = sbb / n - (sb / n) ** 2;
    return cov / Math.sqrt(Math.max(1e-9, va * vb));
  };
  const ea = edges(a, GW, GH);
  const eb = edges(b, GW, GH);
  let eBest = { s: 1, dx: 0, dy: 0, r: ncc(ea, eb, GW, GH) };
  const eAsIs = eBest.r;
  for (let sc = 0.95; sc <= 1.0501; sc += 0.01) for (let dx = -6; dx <= 6; dx++) for (let dy = -6; dy <= 6; dy++) {
    const r = ncc(ea, eb, GW, GH, sc, dx, dy);
    if (r > eBest.r + 1e-9) eBest = { s: sc, dx, dy, r };
  }
  const fea = edges(fa, FW, FH);
  const feb = edges(fb, FW, FH);
  const fAsIs = ncc(fea, feb, FW, FH);
  let eFine = { s: eBest.s, dx: eBest.dx * 2, dy: eBest.dy * 2, r: -2 };
  const seed = { ...eFine };
  for (let sc = seed.s - 0.01; sc <= seed.s + 0.01001; sc += 0.0025) for (let dx = seed.dx - 3; dx <= seed.dx + 3; dx++) for (let dy = seed.dy - 3; dy <= seed.dy + 3; dy++) {
    const r = ncc(fea, feb, FW, FH, sc, dx, dy);
    if (r > eFine.r + 1e-9) eFine = { s: sc, dx, dy, r };
  }
  const r3 = (x) => Math.round(x * 1000) / 1000;
  return {
    edges: { asIs: r3(fAsIs), best: { scale: r3(eFine.s), dx: Math.round(eFine.dx * fpx * 10) / 10, dy: Math.round(eFine.dy * fpx * 10) / 10, r: r3(eFine.r) }, coarseAsIs: r3(eAsIs) },
    asIs: Math.round(asIs * 10) / 10,
    best: { scale: best.s, dx: Math.round(best.dx * px), dy: Math.round(best.dy * px), mad: Math.round(best.m * 10) / 10 },
    fine: { dx: Math.round(fine.dx * fpx * 10) / 10, dy: Math.round(fine.dy * fpx * 10) / 10, mad: Math.round(fine.m * 10) / 10 },
    shifted20px: Math.round(off * 10) / 10,
  };
}
