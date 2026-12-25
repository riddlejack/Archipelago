// A robot visitor. It opens a world with no graphics card and no network, stands where each photo was taken, and checks
// that the photo lies on the world exactly: pixel for pixel, point for point, and still stuck to the ground a few steps away.
//   node tests/visit.mjs valley.html worlds/valley/expected.json [--out stills/] [--photo 1] [--part front|side] [--gpu]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2), gpu = args.includes('--gpu');
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const only = args.includes('--photo') ? Number(args[args.indexOf('--photo') + 1]) - 1 : null;
// a slow machine takes minutes over each half: straight on, where the photo was taken; and from a few steps aside
const part = args.includes('--part') ? args[args.indexOf('--part') + 1] : null, front = part !== 'side', side = part !== 'front';
const [file, wantFile] = args.filter((a, i) => !a.startsWith('--') && !['--out', '--photo', '--part'].includes(args[i - 1]));
const want = JSON.parse(readFileSync(wantFile, 'utf8'));
let pw;
for (const at of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) {
  for (const name of ['playwright', 'playwright-core']) if (!pw) try { pw = createRequire(at)(name); } catch { /* the next one */ }
}
const soft = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const vulkan = ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader'];
const began = Date.now();
const trouble = [], bad = [];
if (out) mkdirSync(out, { recursive: true });

// Each photo has a browser of its own, all at the same time. Where one browser already keeps every core busy, give each a machine: --photo 1, --photo 2, and to each half of it: --part front, --part side.
const visit = async (i, w, said) => {
  const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: gpu ? [...soft, ...vulkan] : soft });
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, offline: true });
  const page = await context.newPage();
  page.on('console', (m) => { if (['error'].includes(m.type()) || /THREE\.(?!Clock)/.test(m.text())) trouble.push(m.text().slice(0, 600)); });
  page.on('pageerror', (e) => trouble.push(e.stack?.slice(0, 600) ?? String(e)));
  page.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) trouble.push(`it called ${r.url()}`); });
  const check = (what, value, limit, unit = '') => {
    const ok = value <= limit;
    said.push(`${ok ? 'ok  ' : 'BAD '} ${what}: ${value.toFixed(3)}${unit} (at most ${limit}${unit})`);
    if (!ok) bad.push(what);
  };

  await page.goto(`file://${resolve(file)}?hold${gpu ? '' : '&webgl'}`);
  await page.waitForFunction(() => window.photocopy?.ready || document.getElementById('status')?.textContent, null, { timeout: 120000 }).catch(() => {});
  if (!(await page.evaluate(() => window.photocopy?.ready))) {
    bad.push('open');
    said.push(`BAD  the world did not open: ${await page.evaluate(() => document.getElementById('status')?.textContent)}`);
    return browser.close();
  }
  said.push(`ok   open and ready in ${((Date.now() - began) / 1000).toFixed(1)} s`);

  const r = await page.evaluate(async ({ i, w, front, side }) => {
    const a = window.photocopy, d = a.doc.photos[i], view = document.getElementById('view');
    // three.js draws the scene for its later passes once per browser frame: two draws in one frame would mix old depth with new colour
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const grab = async (n = 2) => {
      for (let k = 0; k < n; k++) { await frame(); a.draw(); }
      const c = new OffscreenCanvas(view.width, view.height), g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(view, 0, 0);
      return g.getImageData(0, 0, c.width, c.height);
    };
    const still = () => view.toDataURL('image/jpeg', 0.92);
    const median = (v) => v.slice().sort((x, y) => x - y)[Math.floor(v.length / 2)] ?? 1e9;
    const share = (v, f) => v.slice().sort((x, y) => x - y)[Math.floor(v.length * f)] ?? 1e9;
    a.resize(d.width, d.height);
    await a.stand(d);
    const p = a.photo, res = { stills: {} };
    p.lamp.value.set(-1, 0);
    p.ahead.value = p.behind.value = 1;
    p.match.value = 0;

    // where the viewer's own camera puts the points the solver's camera put on these pixels
    const [sx, sy] = d.pose.shift ?? [0, 0], W = d.width, H = d.height;
    const spot = (x, y, z) => {
      const v = a.camera.matrixWorldInverse.elements, q = a.camera.projectionMatrix.elements;
      const X = v[0] * x + v[4] * y + v[8] * z + v[12], Y = v[1] * x + v[5] * y + v[9] * z + v[13], Z = v[2] * x + v[6] * y + v[10] * z + v[14];
      return [((q[0] * X + q[8] * Z) / -Z + 1) / 2 * W, (1 - (q[5] * Y + q[9] * Z) / -Z) / 2 * H, -Z];
    };
    // the window looks along the lens; a cropped photo lies off its middle by this much, unless the camera carries the shift itself
    const c0 = spot(...w.points[0].slice(0, 3)), off = [0, 1].map((k) => Math.round((w.points[0][3 + k] - c0[k]) / ([W, H][k] * ([sx, sy][k] || 1)))).map((n, k) => ([sx, sy][k] ? n : 0) * [sx, sy][k] * [W, H][k]);
    res.points = Math.max(...w.points.map((q) => { const s = spot(q[0], q[1], q[2]); return Math.hypot(s[0] + off[0] - q[3], s[1] + off[1] - q[4]); }));

    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage((await p.load(d)).image, 0, 0);
    const real = g.getImageData(0, 0, W, H);
    const at = (im, x, y, k) => im.data[(y * W + x) * 4 + k];
    const lum = (im, x, y) => at(im, x, y, 0) * 0.3 + at(im, x, y, 1) * 0.6 + at(im, x, y, 2) * 0.1;
    if (front) {
      // the photo as shown against the photo as it is
      p.fade.value = 1;
      const shown = await grab();
      res.stills.photo = still();
      const ox = Math.round(off[0]), oy = Math.round(off[1]), diffs = [];
      let xx = 0, xy = 0, yy = 0, xt = 0, yt = 0;
      for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
        const u = x + ox, v = y + oy;
        if (u < 2 || v < 2 || u >= W - 2 || v >= H - 2) continue;
        if ((x * 7 + y * 13) % 11 === 0) for (let k = 0; k < 3; k++) diffs.push(Math.abs(at(shown, x, y, k) - at(real, u, v, k)));
        const gx = (lum(real, u + 1, v) - lum(real, u - 1, v)) / 2, gy = (lum(real, u, v + 1) - lum(real, u, v - 1)) / 2, t = lum(shown, x, y) - lum(real, u, v);
        xx += gx * gx; xy += gx * gy; yy += gy * gy; xt += gx * t; yt += gy * t;
      }
      const det = xx * yy - xy * xy;
      // what is left after whole pixels, less the fraction of a pixel the crop itself is off by
      res.slip = Math.hypot((yy * xt - xy * yt) / det - (off[0] - ox), (xx * yt - xy * xt) / det - (off[1] - oy));
      res.colour = share(diffs, 0.99);

      // the world by itself: its far skyline against the one the solver works from
      p.fade.value = 0;
      const world = await grab();
      res.stills.world = still();
      const miss = [];
      for (const [c, r] of w.skyline) {
        const x = Math.round(c - 0.5 - off[0]), y0 = r - 0.5 - off[1];
        if (x < 1 || x >= W - 1 || y0 < 12 || y0 > H - 12) continue;
        let best = 0, where = 99;
        for (let y = Math.round(y0) - 10; y <= y0 + 10; y++) {
          const s = Math.abs(lum(world, x, y + 1) - lum(world, x, y - 1)) * Math.exp(-(((y - y0) / 9) ** 2));
          if (s > best) { best = s; where = y; }
        }
        miss.push(Math.abs(where - y0));
      }
      res.columns = miss.length;
      res.skyline = median(miss);
    }
    if (!side) return res;

    // a few steps aside, the photo must still lie on the same ground
    p.fade.value = 1;
    const { yaw, position } = d.pose, s = 2.5, t = (yaw * Math.PI) / 180;
    a.pose({ ...d.pose, position: [position[0] + Math.cos(t) * s, position[1] + 0.8, position[2] + Math.sin(t) * s] });
    const aside = await grab(5); // the picture is built up over a few frames, and one has just jumped (twelve give the same answers, and a frame takes a slow machine ten seconds)
    res.stills.aside = still();
    // where something stood before a point the photo leaves its rim to the world, which is lit as the place was and not as the photo is:
    // so a point may show the photo of itself, or the world, or some of both, but never the photo of anything else
    p.fade.value = p.up.value = 0;
    const plain = await grab(5);
    p.up.value = 1;
    const stuck = [], loose = [], whole = [];
    const mean = (im, x, y, k) => { let m = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) m += at(im, x + i, y + j, k); return m / 9; };
    for (const q of w.points) {
      const e = spot(q[0], q[1], q[2]), x = Math.floor(e[0]), y = Math.floor(e[1]), u = Math.floor(q[3]), v = Math.floor(q[4]);
      if (e[2] < 1 || x < 3 || y < 3 || x > W - 4 || y > H - 4) continue;
      if (Math.min(u / W, v / H, 1 - u / W, 1 - v / H) < 0.18) continue; // (the edge of the photo wears away on purpose, this far in)
      const is = [0, 1, 2].map((k) => mean(aside, x, y, k)), own = [0, 1, 2].map((k) => mean(real, u, v, k)), bare = [0, 1, 2].map((k) => mean(plain, x, y, k));
      const way = own.map((c, k) => c - bare[k]), t = Math.min(1, Math.max(0, way.reduce((m, c, k) => m + c * (is[k] - bare[k]), 0) / (way.reduce((m, c) => m + c * c, 0) || 1)));
      stuck.push(Math.max(...is.map((c, k) => Math.abs(c - bare[k] - way[k] * t))));
      if (Math.hypot(...way) > 12) whole.push(1 - t);
      loose.push(Math.hypot(x - (u - off[0]), y - (v - off[1])));
    }
    res.stuck = share(stuck, 0.8);
    res.worn = whole.length ? median(whole) : 0;
    res.moved = median(loose);
    res.checked = stuck.length;
    return res;
  }, { i, w, front, side });
  said.push(`photo ${i + 1}: ${w.points.length} points${front ? `, ${r.columns} skyline columns` : ''}${side ? `, ${r.checked} points from the side (they moved ${r.moved.toFixed(0)} px)` : ''}`);
  check('  the viewer\'s camera and the solver\'s agree to', r.points, 0.15, ' px');
  if (front) {
    check('  the photo sits on itself to', r.slip, 0.05, ' px');
    check('  its colours are its own to', r.colour, 3, ' of 255');
    if (r.columns) check('  the world\'s skyline is under the photo\'s to', r.skyline, 2, ' px');
  }
  if (side) {
    check('  from the side it is still on the same ground to', r.stuck, 10, ' of 255');
    check('  and covers what it saw but for', r.worn * 100, 15, ' %');
    if (r.checked < 50) bad.push('too few points to say');
  }
  if (out) for (const [k, v] of Object.entries(r.stills)) writeFileSync(`${out}/photo-${i + 1}-${k}.jpg`, Buffer.from(v.split(',')[1], 'base64'));
  await browser.close();
};

const said = want.map(() => []);
await Promise.all(want.map((w, i) => (only === null || only === i ? visit(i, w, said[i]) : null)));
for (const line of said.flat()) console.log(line);
for (const t of trouble) console.log('BAD ', t);
console.log(`${bad.length + trouble.length ? 'NOT RIGHT' : 'all right'}, ${((Date.now() - began) / 1000).toFixed(0)} s`);
process.exit(bad.length + trouble.length ? 1 : 0);
