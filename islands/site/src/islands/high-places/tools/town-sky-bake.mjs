// What the town sees all round it, for its light (town-light.ts): from a point in the middle of the village (the
// Evangelical church, 12 m over its ground), every direction on a grid of bearings and heights, and what lies that
// way: open sky, the valley's ground (its facing, its cover and the minute the sun first reaches it), or the lake.
//   node site/src/islands/high-places/tools/town-sky-bake.mjs   (from the repository's root, or anywhere)
// Reads the bowl-village cut (heights.bin, canopy.png, cover.png, light.png: 2 m over 3.8 x 2.4 km) and, past its
// edge, the far grid (far.bin, far-cover.bin: 50 m over 22 x 16 km). Writes bowl-village/town-sky.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '../../../../public/_islands/high-places/bowl-village');
const doc = JSON.parse(readFileSync(join(dir, 'heights.json'), 'utf8'));
const far = JSON.parse(readFileSync(join(dir, 'far.json'), 'utf8'));
const { width: w, height: h } = doc;
const [W, D] = doc.size_m;
const raw = new Uint16Array(readFileSync(join(dir, 'heights.bin')).buffer.slice(0));
const k = (doc.max_m - doc.min_m) / 65535;
const gray = async (f) => (await sharp(join(dir, f)).extractChannel(0).raw().toBuffer());
const [canopy, light] = await Promise.all([gray('canopy.png'), gray('light.png')]);
const coverRGB = await sharp(join(dir, 'cover.png')).removeAlpha().raw().toBuffer();
const farH = new Float32Array(readFileSync(join(dir, 'far.bin')).buffer.slice(0));
const farC = new Uint8Array(readFileSync(join(dir, 'far-cover.bin')));

// the slab's frame: +x north, +z east (up_bearing 270: row 0, the far edge, is west); a compass bearing b is (cos b, sin b)
const inSlab = (x, z) => Math.abs(x) < W / 2 - 2 && Math.abs(z) < D / 2 - 2;
const slabIdx = (x, z) => {
  const i = Math.round((x + W / 2) / (W / (w - 1))), j = Math.round((z + D / 2) / (D / (h - 1)));
  return j * w + i;
};
const groundSlab = (x, z) => {
  const fi = (x + W / 2) / (W / (w - 1)), fj = (z + D / 2) / (D / (h - 1));
  const i = Math.min(w - 2, Math.max(0, Math.floor(fi))), j = Math.min(h - 2, Math.max(0, Math.floor(fj)));
  const a = fi - i, b = fj - j, o = j * w + i;
  const g = (q) => doc.min_m + raw[q] * k;
  return g(o) * (1 - a) * (1 - b) + g(o + 1) * a * (1 - b) + g(o + w) * (1 - a) * b + g(o + w + 1) * a * b;
};
const farAt = (x, z) => {
  const fc = (x - far.x0) / far.cell, fr = (z - far.z0) / far.cell;
  const c = Math.min(far.cols - 2, Math.max(0, Math.floor(fc))), r = Math.min(far.rows - 2, Math.max(0, Math.floor(fr)));
  const a = fc - c, b = fr - r, o = r * far.cols + c;
  return farH[o] * (1 - a) * (1 - b) + farH[o + 1] * a * (1 - b) + farH[o + far.cols] * (1 - a) * b + farH[o + far.cols + 1] * a * b;
};
/** the ground (no trees) at a point */
const groundAt = (x, z) => (inSlab(x, z) ? groundSlab(x, z) : farAt(x, z));
/** the surface a ray meets: the ground and the trees on it */
const surfaceAt = (x, z) => (inSlab(x, z) ? groundSlab(x, z) + canopy[slabIdx(x, z)] * 0.25 : farAt(x, z) + 12 * (farC[farIdx(x, z) * 4 + 1] / 255));
const farIdx = (x, z) => Math.round((z - far.z0) / far.cell) * far.cols + Math.round((x - far.x0) / far.cell);
/** what the ground is at a point: its facing, the minute the sun reaches it (0..254 code, 255 never), and its cover as
 *  shares of forest, meadow and bare rock */
const groundInfo = (x, z) => {
  const s = inSlab(x, z) ? 4 : far.cell;
  const gx = (groundAt(x + s, z) - groundAt(x - s, z)) / (2 * s), gz = (groundAt(x, z + s) - groundAt(x, z - s)) / (2 * s);
  const n = [-gx, 1, -gz], l = Math.hypot(...n);
  let minute, forest, meadow, bare;
  if (inSlab(x, z)) {
    const q = slabIdx(x, z);
    minute = light[q];
    const tree = canopy[q] * 0.25 > 3 ? 1 : 0, rock = coverRGB[q * 3] / 255;
    forest = tree; bare = (1 - tree) * rock; meadow = Math.max(0, 1 - forest - bare);
  } else {
    const q = farIdx(x, z) * 4;
    minute = farC[q];
    const f = farC[q + 1] / 255, m = farC[q + 2] / 255, b = farC[q + 3] / 255, t = Math.max(1e-3, f + m + b);
    forest = f / t; meadow = m / t; bare = b / t;
  }
  return { n: n.map((v) => v / l), minute, forest, meadow, bare };
};

const church = doc.places.church;
const eye = [church.x, groundAt(church.x, church.z) + 12, church.z];
const AZ = 48, EL = 45, EL_STEP = 4; // bearings every 7.5 degrees; heights every 4 degrees from -88 to +88
const STRIDE = 8;
const out = new Uint8Array(AZ * EL * STRIDE);
const toB = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
for (let a = 0; a < AZ; a++) {
  const b = ((a + 0.5) / AZ) * 2 * Math.PI;
  const dx = Math.cos(b), dz = Math.sin(b);
  for (let e = 0; e < EL; e++) {
    const el = (-88 + e * EL_STEP) * (Math.PI / 180);
    const dy = Math.sin(el), dh = Math.cos(el);
    const o = (a * EL + e) * STRIDE;
    // march from the eye: 2 m steps to 2 km, then 25 m to 20 km; the first point under the surface is the hit
    let hit = null;
    for (let t = 6, step = 2; t < 20000; t += step) {
      if (t > 2000) step = 25;
      const x = eye[0] + dx * dh * t, z = eye[2] + dz * dh * t, y = eye[1] + dy * t;
      if (y > 3200) break;
      const sy = surfaceAt(x, z);
      if (y <= Math.max(sy, 0)) { hit = { x, z, water: sy <= 0.05 && groundAt(x, z) <= 0.05 }; break; }
    }
    if (!hit) { out[o] = 0; continue; } // open sky
    if (hit.water) { out[o] = 2; continue; } // the lake
    const g = groundInfo(hit.x, hit.z);
    out[o] = 1;
    out[o + 1] = g.minute;
    out[o + 2] = Math.round((g.n[0] * 0.5 + 0.5) * 255);
    out[o + 3] = Math.round((g.n[1] * 0.5 + 0.5) * 255);
    out[o + 4] = Math.round((g.n[2] * 0.5 + 0.5) * 255);
    out[o + 5] = toB(g.forest);
    out[o + 6] = toB(g.meadow);
    out[o + 7] = toB(g.bare);
  }
}
const json = {
  $comment: 'site/src/islands/high-places/tools/town-sky-bake.mjs: what the village sees all round it, for town-light.ts; do not edit by hand.',
  eye: eye.map((v) => +v.toFixed(2)),
  az: AZ, el: EL, el_from_deg: -88, el_step_deg: EL_STEP,
  stride: STRIDE,
  layout: 'bearing-major (bearing (a + 0.5) * 360 / az degrees from north, clockwise; on the slab x = cos, z = sin), then height from el_from_deg up by el_step_deg; per direction: kind (0 sky, 1 ground, 2 lake), the sun\'s arrival on the ground (light.png code: minute * 254 / 150 after 06:00, 255 never), its facing (xyz * 0.5 + 0.5), its shares of forest, meadow and bare rock',
  data: Buffer.from(out).toString('base64'),
};
writeFileSync(join(dir, 'town-sky.json'), JSON.stringify(json));
// a summary: the horizon's height by bearing, and the share of the ground seen that is in sun at 07:03
const hz = [];
for (let a = 0; a < AZ; a++) {
  let top = -90;
  for (let e = 0; e < EL; e++) if (out[(a * EL + e) * STRIDE] === 1) top = -88 + e * EL_STEP;
  hz.push(`${Math.round(((a + 0.5) / AZ) * 360)}:${top}`);
}
console.log('eye', eye.map((v) => v.toFixed(1)).join(', '));
console.log('horizon (bearing:top ground bin)', hz.join(' '));
