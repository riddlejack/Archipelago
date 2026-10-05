// The street, Florence: a lawn by the river on a February afternoon, drawn from the five street frames. What they
// show: grass in low sun with the river and the far bank's wall and palazzi behind (two men on the grass, 16 February);
// a brick river wall under a stone coping with ochre, terracotta and yellow houses across the water, shuttered, tiled
// (on the river wall); bare branches at the frames' edges: the trees are in winter, with no leaf (both). So the
// shadows on the grass are of bare trees: trunks, boughs and twigs, thrown from the computed sun (lawnShadows), the
// trees themselves out of the picture to the left and behind. Estimated: which way the view faces, the trees' places
// and sizes, the paved walk on the left (pale stone, as the wedding couple frame's paving), which the rail stands on.
import { type Ctx, type Layer, type MakeLayer, type Pt, type RGB, clamp, css, fillPoly, hash, lerp, line, mix, pen, pick, poly, rng, tone, wobble } from './_street-kit';

export const LAWN = { f: 1100, cx: 1000, hy: 590, eye: 1.5, viewAz: 335, near: 2.72, far: 11.2 } as const;
/** A point of the ground (x to the right, z ahead, metres) in the picture. */
export const G = (x: number, z: number): Pt => [LAWN.cx + (LAWN.f * x) / z, LAWN.hy + (LAWN.f * LAWN.eye) / z];
/** Where the lawn's left edge (the walk's kerb) is in the picture at a height in it. */
const kerbX = (y: number) => lerp(318, 356, clamp((y - 738) / (1200 - 738)));
const WALL_TOP = 690, LAWN_TOP = 738;

function building(ctx: Ctx, x0: number, x1: number, top: number, base: number, c: RGB, floors: number, seed: number, shutter: RGB, arches: boolean): void {
  const r = rng(seed);
  fillPoly(ctx, [[x0, top], [x1, top], [x1, base], [x0, base]], css(c));
  // the roof: tiles under a shadowed eave
  fillPoly(ctx, [[x0 - 6, top - 16], [x1 + 6, top - 16], [x1 + 8, top], [x0 - 8, top]], css([188, 122, 92]));
  for (let x = x0 - 4; x < x1 + 6; x += 6) line(ctx, [x, top - 15], [x - 1, top - 1], 0.8, css([150, 92, 70]));
  line(ctx, [x0 - 8, top], [x1 + 8, top], 2.4, css(tone(c, 0.6)));
  fillPoly(ctx, [[x0, top + 1], [x1, top + 1], [x1, top + 9], [x0, top + 9]], css(tone(c, 0.84)));
  const fh = (base - top - 16) / floors;
  const n = Math.max(2, Math.round((x1 - x0) / 46));
  for (let f = 0; f < floors; f++) {
    const ground = f === floors - 1;
    const y = top + 18 + f * fh;
    if (f > 0) line(ctx, [x0, y - 5], [x1, y - 5], 1.1, css(tone(c, 0.82)));
    for (let i = 0; i < n; i++) {
      const cx = x0 + ((i + 0.5) * (x1 - x0)) / n, ww = 9, wh = Math.min(fh - 14, ground ? 30 : 24);
      if (ground && arches) {
        ctx.beginPath(); ctx.moveTo(cx - 12, base); ctx.lineTo(cx - 12, base - wh); ctx.arc(cx, base - wh, 12, Math.PI, 0); ctx.lineTo(cx + 12, base); ctx.closePath();
        ctx.fillStyle = css([96, 74, 60]); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = css(tone(c, 0.7)); ctx.stroke();
        continue;
      }
      fillPoly(ctx, [[cx - ww - 2, y - 2], [cx + ww + 2, y - 2], [cx + ww + 2, y + wh + 2], [cx - ww - 2, y + wh + 2]], css(tone(c, 1.08)));
      fillPoly(ctx, [[cx - ww, y], [cx + ww, y], [cx + ww, y + wh], [cx - ww, y + wh]], css([92, 84, 78]));
      // shutters: closed, half open or folded back, no two rows alike
      const s = x0 < 300 ? 0 : r(); // under the rail's column every shutter is closed: pale, for the ink
      if (s < 0.4) { fillPoly(ctx, [[cx - ww, y], [cx + ww, y], [cx + ww, y + wh], [cx - ww, y + wh]], css(shutter)); for (let k = 2; k < wh; k += 3) line(ctx, [cx - ww + 1, y + k], [cx + ww - 1, y + k], 0.6, css(tone(shutter, 0.7))); line(ctx, [cx, y], [cx, y + wh], 0.8, css(tone(shutter, 0.55))); }
      else if (s < 0.75) { for (const d of [-1, 1]) { fillPoly(ctx, [[cx + d * ww, y], [cx + d * (ww + 8), y], [cx + d * (ww + 8), y + wh], [cx + d * ww, y + wh]], css(shutter)); for (let k = 2; k < wh; k += 3) line(ctx, [cx + d * (ww + 1), y + k], [cx + d * (ww + 7), y + k], 0.6, css(tone(shutter, 0.7))); } }
      else line(ctx, [cx, y], [cx, y + wh], 1, css([150, 140, 130]));
      line(ctx, [cx - ww - 3, y + wh + 2], [cx + ww + 3, y + wh + 2], 1.4, css(tone(c, 0.72)));
    }
  }
}

/** Paints the lawn, the walk, the river wall, the river and the far bank in full sun; the shadows come every frame. */
export function paintLawn(mk: MakeLayer): Layer {
  const { layer, ctx } = mk(0, 0, 2000, 1200);
  const r = rng(404);
  // --- the sky: a hazy February afternoon, pale to the left where the rail stands
  const sky = ctx.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, css([176, 204, 228]));
  sky.addColorStop(0.6, css([206, 220, 228]));
  sky.addColorStop(1, css([232, 228, 212]));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 2000, 600);
  const pale = ctx.createLinearGradient(0, 0, 620, 0);
  pale.addColorStop(0, 'rgba(226,232,234,0.9)');
  pale.addColorStop(1, 'rgba(226,232,234,0)');
  ctx.fillStyle = pale;
  ctx.fillRect(0, 0, 620, 600);
  // far hills over the roofs, in haze
  ctx.beginPath(); ctx.moveTo(0, 330);
  for (let x = 0; x <= 2000; x += 40) ctx.lineTo(x, 318 + 24 * Math.sin(x * 0.0031 + 1) + 10 * Math.sin(x * 0.011));
  ctx.lineTo(2000, 560); ctx.lineTo(0, 560); ctx.closePath(); ctx.fillStyle = css([204, 212, 208]); ctx.fill();

  // --- the far bank's houses: ochre, terracotta, cream and yellow, every one of its own height and width
  const base = 566;
  const houses: [number, number, number, RGB, number, RGB, boolean][] = [
    [-20, 190, 300, [238, 226, 198], 4, [198, 206, 188], false], [190, 372, 338, [240, 222, 180], 3, [200, 204, 184], false],
    [372, 600, 286, [226, 190, 126], 4, [96, 118, 96], false], [600, 770, 352, [214, 140, 104], 3, [86, 104, 86], false],
    [770, 1050, 262, [234, 214, 172], 5, [120, 104, 84], true], [1050, 1230, 330, [220, 152, 110], 3, [90, 110, 92], false],
    [1230, 1540, 300, [206, 124, 92], 4, [84, 100, 84], false], [1540, 1700, 372, [232, 204, 132], 2, [110, 96, 78], true],
    [1700, 2030, 276, [226, 196, 140], 4, [92, 112, 94], false],
  ];
  for (const [x0, x1, top, c, fl, sh, ar] of houses) building(ctx, x0, x1, top, base, c, fl, x0 + 9, sh, ar);
  // --- the far bank's wall, the river in sun, the houses' colours lying in it as broken strokes
  fillPoly(ctx, [[0, base], [2000, base], [2000, 612], [0, 612]], css([212, 200, 178]));
  for (let y = base + 9; y < 612; y += 10) line(ctx, [0, y], [2000, y], 0.7, css([184, 172, 150]));
  for (let x = 0; x < 2000; x += 31 + (hash(x, 1) * 20 | 0)) line(ctx, [x, base], [x + 2, 612], 0.6, css([186, 174, 152]));
  line(ctx, [0, base], [2000, base], 2, css([150, 138, 118]));
  const river = ctx.createLinearGradient(0, 612, 0, WALL_TOP);
  river.addColorStop(0, css([206, 204, 172]));
  river.addColorStop(1, css([222, 216, 180]));
  ctx.fillStyle = river;
  ctx.fillRect(0, 610, 2000, WALL_TOP - 606);
  for (const [x0, x1, , c] of houses) for (let k = 0; k < 14; k++) {
    const x = lerp(x0, x1, r()), y = 618 + r() * 46;
    line(ctx, [x, y], [x + 16 + r() * 40, y], 1.6 + r() * 1.6, css(mix(c, [216, 210, 176], 0.45 + 0.4 * (y - 618) / 46), 0.8));
  }
  for (let k = 0; k < 90; k++) { const x = r() * 2000, y = 616 + r() * 70; line(ctx, [x, y], [x + 20 + r() * 60, y], 1 + r(), css([244, 240, 214], 0.75)); }

  // --- the river wall: brick under a stone coping, from the lawn's far edge to the right
  fillPoly(ctx, [[300, WALL_TOP], [2000, WALL_TOP], [2000, LAWN_TOP + 4], [300, LAWN_TOP + 4]], css([176, 106, 82]));
  for (let y = WALL_TOP + 12; y < LAWN_TOP + 4; y += 6.2) {
    let x = 300 - r() * 16;
    while (x < 2000) { const len = 15 + r() * 3; ctx.fillStyle = css(tone([184, 112, 86], 0.86 + 0.26 * r())); ctx.fillRect(x + 0.5, y + 0.5, len - 1, 5.2); x += len; }
  }
  fillPoly(ctx, [[292, WALL_TOP - 4], [2000, WALL_TOP - 4], [2000, WALL_TOP + 11], [292, WALL_TOP + 11]], css([226, 216, 198]));
  line(ctx, [292, WALL_TOP + 11], [2000, WALL_TOP + 11], 1.6, css([122, 96, 80]));
  line(ctx, [292, WALL_TOP - 4], [2000, WALL_TOP - 4], 1, css([170, 160, 142]));
  for (let x = 330; x < 2000; x += 96 + hash(x, 2) * 50) line(ctx, [x, WALL_TOP - 4], [x, WALL_TOP + 11], 0.7, css([176, 166, 148]));
  // on the left the wall ends at a stone pier, and the walk goes on to the water stair
  fillPoly(ctx, [[0, WALL_TOP - 2], [300, WALL_TOP - 2], [300, LAWN_TOP + 4], [0, LAWN_TOP + 4]], css([222, 212, 194]));
  fillPoly(ctx, [[272, WALL_TOP - 22], [322, WALL_TOP - 22], [322, LAWN_TOP + 4], [272, LAWN_TOP + 4]], css([230, 220, 202]));
  fillPoly(ctx, [[266, WALL_TOP - 28], [328, WALL_TOP - 28], [328, WALL_TOP - 20], [266, WALL_TOP - 20]], css([238, 230, 214]));
  ctx.beginPath(); poly(ctx, [[272, WALL_TOP - 20], [322, WALL_TOP - 20], [322, LAWN_TOP + 4], [272, LAWN_TOP + 4]]); ctx.lineWidth = 1; ctx.strokeStyle = css([166, 154, 136]); ctx.stroke();
  for (let y = WALL_TOP + 10; y < LAWN_TOP; y += 12) line(ctx, [0, y], [272, y], 0.7, css([192, 180, 160]));

  // --- the walk: pale stone flags in rows, on the left
  fillPoly(ctx, [[0, LAWN_TOP + 4], [kerbX(LAWN_TOP), LAWN_TOP + 4], [kerbX(1200), 1200], [0, 1200]], css([200, 190, 172]));
  let z = LAWN.near;
  while (z < LAWN.far) {
    const d = 0.5 + r() * 0.3, y0 = G(0, z)[1], y1 = G(0, z + d)[1];
    let x = -40;
    const wFlag = (LAWN.f * (0.6 + r() * 0.5)) / z;
    while (x < kerbX(y0)) {
      const xe = Math.min(x + wFlag * (0.8 + r() * 0.5), kerbX((y0 + y1) / 2) - 3);
      if (xe - x > 6) {
        const c = tone(pick(r, [[232, 224, 208], [226, 216, 198], [236, 228, 214], [222, 214, 200]] as RGB[]), 0.98 + 0.04 * r());
        fillPoly(ctx, [[x + 1.5, y1 + 1.2], [xe - 1.5, y1 + 1.2], [xe - 1.5 + (xe - 1000) * 0.0, y0 - 1.2], [x + 1.5, y0 - 1.2]], css(c));
        const n = Math.floor((xe - x) * (y0 - y1) / 2400);
        for (let m = 0; m < n; m++) { const a: Pt = [lerp(x, xe, 0.1 + r() * 0.8), lerp(y1, y0, 0.15 + r() * 0.7)]; pen(ctx, wobble(a, [a[0] + (r() - 0.5) * 50, a[1] + (r() - 0.5) * 14], 3, 2, r), 1 + r(), css(tone(c, r() < 0.5 ? 0.92 : 1.04)), 0.1); }
      }
      if (xe <= x + 1) break;
      x = xe + 1.5;
    }
    z += d;
  }
  // the kerb between walk and grass
  ctx.beginPath(); poly(ctx, [[kerbX(LAWN_TOP) - 5, LAWN_TOP + 4], [kerbX(LAWN_TOP) + 2, LAWN_TOP + 4], [kerbX(1200) + 10, 1200], [kerbX(1200) - 12, 1200]]); ctx.fillStyle = css([236, 228, 212]); ctx.fill();
  line(ctx, [kerbX(LAWN_TOP) + 2, LAWN_TOP + 4], [kerbX(1200) + 10, 1200], 1.6, css([150, 156, 112]));
  line(ctx, [kerbX(LAWN_TOP) - 5, LAWN_TOP + 4], [kerbX(1200) - 12, 1200], 1, css([176, 166, 148]));

  // --- the lawn: winter grass in low sun, drawn blade by blade, longer and brighter toward the eye
  ctx.save();
  ctx.beginPath(); poly(ctx, [[kerbX(LAWN_TOP) + 2, LAWN_TOP + 4], [2000, LAWN_TOP + 4], [2000, 1200], [kerbX(1200) + 10, 1200]]); ctx.clip();
  const lawn = ctx.createLinearGradient(0, LAWN_TOP, 0, 1200);
  lawn.addColorStop(0, css([172, 190, 96]));
  lawn.addColorStop(0.4, css([150, 180, 80]));
  lawn.addColorStop(1, css([128, 166, 66]));
  ctx.fillStyle = lawn;
  ctx.fillRect(300, LAWN_TOP, 1700, 470);
  // the ground's swell: broad bands of paler and deeper green lying across it
  for (let i = 0; i < 26; i++) {
    const y = LAWN_TOP + 10 + Math.pow(r(), 1.4) * 440, x = 300 + r() * 1700, wd = 200 + r() * 700, th = 4 + (y - LAWN_TOP) * 0.07 * (0.5 + r());
    ctx.beginPath(); ctx.ellipse(x, y, wd, th, 0, 0, 6.3); ctx.fillStyle = css(r() < 0.5 ? [186, 204, 106] : [124, 160, 64], 0.5); ctx.fill();
  }
  const blades: RGB[] = [[196, 214, 112], [112, 150, 58], [214, 224, 130], [96, 136, 52], [160, 190, 86], [230, 232, 150]];
  for (let i = 0; i < 5200; i++) {
    const v = Math.pow(r(), 0.75), y = LAWN_TOP + 6 + v * 470, x = 300 + r() * 1720;
    const zz = (LAWN.f * LAWN.eye) / (y - LAWN.hy), len = (60 + 60 * r()) / zz * 1.6, leanX = (r() - 0.35) * len * 0.7;
    pen(ctx, [[x, y], [x + leanX * 0.4, y - len * 0.6], [x + leanX, y - len]], Math.max(0.8, 6 / zz), css(pick(r, blades)), 0.05);
  }
  // a few winter-brown patches and worn earth, in line
  for (let i = 0; i < 40; i++) { const y = LAWN_TOP + 20 + r() * 430, x = 380 + r() * 1600; pen(ctx, wobble([x, y], [x + 30 + r() * 80, y + (r() - 0.5) * 6], 4, 2, r), 1.6 + r() * 2, css([150, 140, 84], 0.7), 0.1); }
  ctx.restore();
  // the wall's foot in the grass
  line(ctx, [kerbX(LAWN_TOP), LAWN_TOP + 4], [2000, LAWN_TOP + 4], 2.2, css([96, 110, 60]));

  // --- one bare tree standing at the right, by the wall: trunk, boughs, twigs against the houses and the sky
  const tr = rng(88);
  const limb = (a: Pt, ang: number, len: number, wd: number, depth: number) => {
    const bend = (tr() - 0.5) * 0.5;
    const b: Pt = [a[0] + Math.sin(ang + bend) * len, a[1] - Math.cos(ang + bend) * len];
    const m: Pt = [lerp(a[0], b[0], 0.5) + Math.cos(ang) * len * 0.08 * (tr() - 0.5), lerp(a[1], b[1], 0.5)];
    pen(ctx, [a, m, b], wd, css(depth < 2 ? [74, 60, 50] : [92, 76, 64]), depth === 0 ? 0.9 : 0.5);
    if (depth > 5 || len < 9) return;
    const n = depth < 1 ? 3 : tr() < 0.35 ? 3 : 2;
    for (let k = 0; k < n; k++) limb(b, ang + (k - (n - 1) / 2) * (0.55 + tr() * 0.3) + (tr() - 0.5) * 0.3, len * (0.66 + tr() * 0.14), Math.max(1, wd * 0.62), depth + 1);
  };
  limb([1872, LAWN_TOP + 10], -0.06, 190, 26, 0);
  return layer;
}

// --- the trees whose shadows lie on the grass ---------------------------------------------------------------------------

interface Seg { a: [number, number, number]; b: [number, number, number]; ra: number; rb: number; depth: number; phase: number }
let SEGS: Seg[] | null = null;
function trees(): Seg[] {
  if (SEGS) return SEGS;
  const out: Seg[] = [];
  const places: [number, number, number][] = [[-19, 0.5, 11], [-13, 3.4, 10], [-8, -4, 12], [-4.2, -7, 11], [-2, -6, 12], [3.2, -8.5, 11], [6.5, -3.5, 12], [0.5, -12, 13]];
  places.forEach(([x, z, hgt], ti) => {
    const r = rng(900 + ti);
    const grow = (a: [number, number, number], dir: [number, number, number], len: number, rad: number, depth: number) => {
      const b: [number, number, number] = [a[0] + dir[0] * len, a[1] + dir[1] * len, a[2] + dir[2] * len];
      out.push({ a, b, ra: rad, rb: rad * 0.72, depth, phase: r() * 6.3 });
      if (depth >= 5 || len < 0.5) return;
      const n = depth === 0 ? 3 : r() < 0.3 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const yaw = r() * 6.3, tilt = 0.45 + r() * 0.5;
        const d: [number, number, number] = [dir[0] + Math.cos(yaw) * tilt, dir[1] * (0.7 + r() * 0.4), dir[2] + Math.sin(yaw) * tilt];
        const m = Math.hypot(d[0], d[1], d[2]);
        grow(b, [d[0] / m, Math.max(0.12, d[1] / m), d[2] / m], len * (0.62 + r() * 0.16), rad * 0.72 * 0.72, depth + 1);
      }
    };
    grow([x, 0, z], [0, 1, 0], hgt * 0.36, 0.15, 0);
  });
  SEGS = out;
  return out;
}

/**
 * The bare trees' shadows on the grass for the sun's azimuth and height: every limb carried along the light to the
 * ground, as one flat shape. `t` moves the boughs a little in air; the pointer (picture units, or far off) pushes the
 * shadows aside round it. Drawn by multiplying, inside the lawn only (the walk under the rail is left clear).
 */
export function lawnShadows(ctx: Ctx, azimuth: number, altitude: number, t: number, px: number, py: number, k: number): void {
  if (k <= 0.01 || altitude < 4) return;
  const beta = ((azimuth - LAWN.viewAz + 180) * Math.PI) / 180, L = 1 / Math.tan((altitude * Math.PI) / 180);
  const dx = Math.sin(beta) * L, dz = Math.cos(beta) * L;
  const cast = (p: [number, number, number], sway: number): Pt | null => {
    const z = p[2] + dz * p[1] + sway * 0.4, x = p[0] + dx * p[1] + sway;
    if (z < 1.6) return null;
    const q = G(x, z);
    // the pointer: shadows near it are pushed away, most at its place, none 300 units off
    const ox = q[0] - px, oy = (q[1] - py) * 1.8, d = Math.hypot(ox, oy);
    if (d < 300) { const push = (1 - d / 300) ** 2 * 46; q[0] += (ox / (d || 1)) * push; q[1] += (oy / (d || 1)) * push * 0.4; }
    return q;
  };
  ctx.save();
  ctx.beginPath();
  poly(ctx, [[kerbX(LAWN_TOP) + 2, LAWN_TOP + 5], [2000, LAWN_TOP + 5], [2000, 1200], [kerbX(1200) + 10, 1200]]);
  ctx.clip();
  ctx.beginPath();
  for (const s of trees()) {
    const sw = Math.sin(t * (0.5 + 0.12 * s.depth) + s.phase) * 0.012 * s.depth * s.depth + Math.sin(t * 0.23 + s.phase * 0.3) * 0.02 * s.depth;
    const sa = Math.sin(t * (0.5 + 0.12 * Math.max(0, s.depth - 1)) + s.phase) * 0.012 * Math.max(0, s.depth - 1) ** 2;
    const a = cast(s.a, s.depth ? sa : 0), b = cast(s.b, sw);
    if (!a || !b) continue;
    if (Math.max(a[0], b[0]) < 250 || Math.min(a[0], b[0]) > 2050 || Math.max(a[1], b[1]) < LAWN_TOP - 20) continue;
    const za = (LAWN.f * LAWN.eye) / Math.max(4, a[1] - LAWN.hy), zb = (LAWN.f * LAWN.eye) / Math.max(4, b[1] - LAWN.hy);
    const wa = Math.max(1.1, (s.ra * LAWN.f) / za), wb = Math.max(0.9, (s.rb * LAWN.f) / zb);
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const m = Math.hypot(nx, ny) || 1;
    nx /= m; ny /= m;
    // a limb's shadow is flattened on the ground: its thickness is seen foreshortened
    const fa = 0.42 + 0.58 * Math.abs(nx), fb = fa;
    ctx.moveTo(a[0] + nx * wa * fa, a[1] + ny * wa * fa);
    ctx.lineTo(b[0] + nx * wb * fb, b[1] + ny * wb * fb);
    ctx.lineTo(b[0] - nx * wb * fb, b[1] - ny * wb * fb);
    ctx.lineTo(a[0] - nx * wa * fa, a[1] - ny * wa * fa);
    ctx.closePath();
  }
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = css(mix([255, 255, 255], [118, 146, 140], k));
  ctx.fill('nonzero');
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}
