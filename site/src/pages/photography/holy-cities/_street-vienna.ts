// The street, Vienna: bright ground under a storm sky, drawn from frame vienna-20250331-001 ("The nun at the
// Belvedere", 31 March 2025, 15:54). What the frame shows: a long white palace with green copper roofs (a taller
// middle with three glazed arches, lower wings, domed pavilions at the corners, figures along the balustrades), a
// pool in a stone kerb, a lawn with a line of flower beds in white and violet, clipped cones of yew, a pale gravel
// walk, and over all of it a slate-dark sky with rain hanging under the cloud. The picture is the frame's turned left
// to right, so that the pale gravel lies under the rail's column and the pool is on the right. The ground is painted
// once in cloud shadow; the sun's patches are added every frame (viennaSun), the sky and its cloud are drawn every
// frame (viennaSky). How much cloud and which way it moves: _street-cloud.json (modelled).
import { type Ctx, type Layer, type MakeLayer, type Pt, type RGB, clamp, css, fillPoly, hash, lerp, line, mix, pen, pick, poly, rng, smooth, tone, wobble } from './_street-kit';

export const VIENNA = { f: 1000, cx: 1000, hy: 540, eye: 1.6, ground: 552, viewAz: 10 } as const;
export const V = (x: number, z: number): Pt => [VIENNA.cx + (VIENNA.f * x) / z, VIENNA.hy + (VIENNA.f * VIENNA.eye) / z];
/** A place in the picture as a place on the ground (metres), or null above the ground's far edge. */
export const groundAt = (X: number, Y: number): [number, number] | null => {
  if (Y < VIENNA.ground + 8) return null;
  const z = (VIENNA.f * VIENNA.eye) / (Y - VIENNA.hy);
  return [((X - VIENNA.cx) * z) / VIENNA.f, z];
};

const WHITE: RGB = [232, 230, 224], WHITE_D: RGB = [206, 206, 204], ROOF: RGB = [132, 178, 160], ROOF_D: RGB = [98, 146, 132], WIN: RGB = [112, 74, 62];

function block(ctx: Ctx, x0: number, x1: number, top: number, floors: number, bays: number, roofH: number, seed: number, grand = false): void {
  const base = VIENNA.ground;
  // the roof: a mansard of green copper, its seams, dormers, the ridge's ornaments
  fillPoly(ctx, [[x0 + 6, top], [x0 + 16, top - roofH], [x1 - 16, top - roofH], [x1 - 6, top]], css(ROOF));
  for (let x = x0 + 14; x < x1 - 10; x += 9) line(ctx, [x, top], [lerp(x, (x0 + x1) / 2, 0.04), top - roofH], 0.7, css(ROOF_D));
  line(ctx, [x0 + 16, top - roofH], [x1 - 16, top - roofH], 1.6, css(ROOF_D));
  for (let i = 0; i < bays; i += 2) { const cx = x0 + ((i + 0.5) * (x1 - x0)) / bays; fillPoly(ctx, [[cx - 5, top - 4], [cx + 5, top - 4], [cx + 5, top - 16], [cx, top - 21], [cx - 5, top - 16]], css(WHITE)); fillPoly(ctx, [[cx - 2.4, top - 6], [cx + 2.4, top - 6], [cx + 2.4, top - 14], [cx - 2.4, top - 14]], css([70, 76, 80])); }
  // the wall
  fillPoly(ctx, [[x0, top], [x1, top], [x1, base], [x0, base]], css(WHITE));
  // the balustrade and its figures and urns
  fillPoly(ctx, [[x0 - 2, top - 5], [x1 + 2, top - 5], [x1 + 2, top + 2], [x0 - 2, top + 2]], css([240, 238, 232]));
  line(ctx, [x0 - 2, top + 2], [x1 + 2, top + 2], 1.2, css([150, 150, 150]));
  const r = rng(seed);
  for (let i = 0; i <= bays; i += grand ? 1 : 2) { const cx = x0 + (i * (x1 - x0)) / bays, hgt = 8 + r() * 8; pen(ctx, [[cx, top - 5], [cx + (r() - 0.5) * 3, top - 5 - hgt]], 3.4, css([236, 234, 228]), 0.4); line(ctx, [cx + 1.6, top - 5], [cx + 1.6, top - 5 - hgt * 0.8], 0.6, css([160, 160, 160])); }
  const fh = (base - top - 6) / floors;
  for (let f = 0; f < floors; f++) {
    const y = top + 9 + f * fh, wh = fh * (f === floors - 1 ? 0.62 : 0.66);
    if (f > 0) { line(ctx, [x0, y - 5], [x1, y - 5], 1, css([176, 176, 176])); line(ctx, [x0, y - 3.4], [x1, y - 3.4], 0.6, css([200, 200, 198])); }
    for (let i = 0; i < bays; i++) {
      const cx = x0 + ((i + 0.5) * (x1 - x0)) / bays, ww = Math.min(6.4, (x1 - x0) / bays * 0.26);
      // pilasters between the bays
      if (i > 0) line(ctx, [x0 + (i * (x1 - x0)) / bays, y - 3], [x0 + (i * (x1 - x0)) / bays, y + fh - 8], 1.6, css(WHITE_D));
      if (grand && f === floors - 1) {
        ctx.beginPath(); ctx.moveTo(cx - ww * 2, base - 2); ctx.lineTo(cx - ww * 2, y + ww * 2); ctx.arc(cx, y + ww * 2, ww * 2, Math.PI, 0); ctx.lineTo(cx + ww * 2, base - 2); ctx.closePath();
        ctx.fillStyle = css([92, 100, 108]); ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = css([240, 238, 232]); ctx.stroke();
        for (let k = -1; k <= 1; k++) line(ctx, [cx + k * ww, y + 4], [cx + k * ww, base - 2], 0.7, css([210, 212, 214]));
        for (let k = 1; k < 4; k++) line(ctx, [cx - ww * 2, lerp(y + ww * 2, base, k / 4)], [cx + ww * 2, lerp(y + ww * 2, base, k / 4)], 0.7, css([210, 212, 214]));
        continue;
      }
      fillPoly(ctx, [[cx - ww, y], [cx + ww, y], [cx + ww, y + wh], [cx - ww, y + wh]], css(WIN));
      line(ctx, [cx, y], [cx, y + wh], 0.7, css([226, 222, 214]));
      line(ctx, [cx - ww, y + wh * 0.4], [cx + ww, y + wh * 0.4], 0.7, css([226, 222, 214]));
      // a hood over each window, alternately curved and pointed
      ctx.beginPath();
      if ((i + f) % 2) { ctx.moveTo(cx - ww - 2, y - 2); ctx.quadraticCurveTo(cx, y - 8, cx + ww + 2, y - 2); } else { ctx.moveTo(cx - ww - 2, y - 2); ctx.lineTo(cx, y - 7); ctx.lineTo(cx + ww + 2, y - 2); }
      ctx.lineWidth = 1.1; ctx.strokeStyle = css([160, 160, 160]); ctx.stroke();
      line(ctx, [cx - ww - 2, y + wh + 1.4], [cx + ww + 2, y + wh + 1.4], 1.1, css([170, 170, 168]));
    }
  }
  line(ctx, [x0, top], [x0, base], 1, css([170, 170, 170]));
  line(ctx, [x1, top], [x1, base], 1, css([170, 170, 170]));
}

function pavilion(ctx: Ctx, cx: number, top: number): void {
  const base = VIENNA.ground, wd = 74;
  // a dome of green copper on an eight-sided pavilion
  ctx.beginPath(); ctx.moveTo(cx - wd, top); ctx.bezierCurveTo(cx - wd, top - 62, cx - 26, top - 84, cx, top - 90); ctx.bezierCurveTo(cx + 26, top - 84, cx + wd, top - 62, cx + wd, top); ctx.closePath();
  ctx.fillStyle = css(ROOF); ctx.fill();
  for (const k of [-0.62, -0.25, 0.25, 0.62]) { ctx.beginPath(); ctx.moveTo(cx + wd * k, top); ctx.quadraticCurveTo(cx + wd * k * 0.9, top - 60, cx, top - 90); ctx.lineWidth = 1; ctx.strokeStyle = css(ROOF_D); ctx.stroke(); }
  fillPoly(ctx, [[cx - wd * 0.25, top], [cx + wd * 0.25, top], [cx + 4, top - 88], [cx - 4, top - 88]], css(tone(ROOF, 1.07)));
  pen(ctx, [[cx, top - 88], [cx, top - 112]], 3, css(ROOF_D), 0.3);
  fillPoly(ctx, [[cx - wd, top], [cx + wd, top], [cx + wd, base], [cx - wd, base]], css(WHITE));
  fillPoly(ctx, [[cx + wd * 0.42, top], [cx + wd, top], [cx + wd, base], [cx + wd * 0.42, base]], css(WHITE_D));
  for (const k of [-0.7, -0.14, 0.7]) for (let f = 0; f < 2; f++) { const x = cx + wd * k, y = top + 14 + f * 52; fillPoly(ctx, [[x - 6, y], [x + 6, y], [x + 6, y + 30], [x - 6, y + 30]], css(WIN)); line(ctx, [x, y], [x, y + 30], 0.7, css([226, 222, 214])); }
  line(ctx, [cx - wd, top], [cx + wd, top], 1.6, css([150, 150, 150]));
  line(ctx, [cx - wd * 0.42, top], [cx - wd * 0.42, base], 0.8, css([180, 180, 180]));
  line(ctx, [cx + wd * 0.42, top], [cx + wd * 0.42, base], 0.8, css([170, 170, 170]));
}

/** Paints the palace and the ground in cloud shadow. The sky above the roofs is left clear. */
export function paintVienna(mk: MakeLayer): Layer {
  const { layer, ctx } = mk(0, 240, 2000, 960);
  const r = rng(1683);
  const G0 = VIENNA.ground;
  // --- the palace, from its left pavilion to past the picture's right edge
  block(ctx, 520, 900, 452, 2, 11, 34, 1);
  block(ctx, 900, 1090, 420, 3, 6, 40, 2);
  block(ctx, 1410, 1600, 420, 3, 6, 40, 3);
  block(ctx, 1600, 1980, 452, 2, 11, 34, 4);
  // the middle: three tall glazed arches under a curved gable, and a higher roof in three peaks
  fillPoly(ctx, [[1100, 396], [1128, 346], [1200, 338], [1250, 316], [1300, 338], [1372, 346], [1400, 396]], css(ROOF));
  for (let x = 1112; x < 1400; x += 10) line(ctx, [x, 396], [lerp(x, 1250, 0.3), 340], 0.7, css(ROOF_D));
  line(ctx, [1128, 346], [1200, 338], 1.4, css(ROOF_D)); line(ctx, [1300, 338], [1372, 346], 1.4, css(ROOF_D));
  pen(ctx, [[1250, 316], [1250, 284]], 2.4, css([90, 96, 100]), 0.4);
  fillPoly(ctx, [[1254, 288], [1274, 293], [1254, 299]], css([196, 60, 54]));
  block(ctx, 1090, 1410, 398, 3, 9, 0, 5, true);
  ctx.beginPath(); ctx.moveTo(1186, 400); ctx.quadraticCurveTo(1250, 356, 1314, 400); ctx.closePath(); ctx.fillStyle = css([240, 238, 232]); ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = css([150, 150, 150]); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(1250, 388, 13, 9, 0, 0, 6.3); ctx.fillStyle = css([214, 190, 120]); ctx.fill(); ctx.lineWidth = 1; ctx.stroke();
  pavilion(ctx, 448, 444);
  pavilion(ctx, 2050, 444);
  // the terrace's steps and the low wall the palace stands on
  fillPoly(ctx, [[0, G0 - 5], [2000, G0 - 5], [2000, G0 + 6], [0, G0 + 6]], css([222, 220, 212]));
  line(ctx, [0, G0 + 6], [2000, G0 + 6], 1.2, css([150, 150, 146]));
  for (let x = 0; x < 380; x += 9) line(ctx, [x, G0 - 22], [x, G0 - 6], 1.6, css([226, 224, 216]));
  fillPoly(ctx, [[0, G0 - 26], [380, G0 - 26], [380, G0 - 21], [0, G0 - 21]], css([236, 234, 226]));

  // --- the ground in cloud shadow: gravel, then the lawn, the pool in its kerb
  const xl = -1.55, xr = 2.25, xp = 2.7, zf = 60;
  fillPoly(ctx, [[0, G0 + 6], [2000, G0 + 6], [2000, 1200], [0, 1200]], css([214, 208, 196]));
  // gravel: raked lines running away, and stones as small strokes, coarser toward the eye
  for (let i = 0; i < 2600; i++) {
    const y = G0 + 8 + Math.pow(r(), 0.8) * (1200 - G0), x = r() * 2000, z = (VIENNA.f * VIENNA.eye) / (y - VIENNA.hy);
    const s = clamp(5 / z, 0.5, 3.2);
    ctx.beginPath(); ctx.ellipse(x, y, s * (0.8 + r()), s * 0.5, 0, 0, 6.3); ctx.fillStyle = css(tone([214, 208, 196], r() < 0.5 ? 0.9 : 1.06)); ctx.fill();
  }
  for (let k = 0; k < 26; k++) { const x = xl - 0.3 - k * 0.42; pen(ctx, [V(x, 2.3), V(x, 50)], 1.2, css(k % 3 ? [200, 194, 182] : [226, 221, 210], 0.85), 0.2); }
  // rain has just passed: puddles on the gravel holding the sky, each with its dark near edge and a pale glint
  for (const [x, z, a, b] of [[-3.4, 4.2, 1.3, 0.5], [-6.5, 6.5, 2.2, 0.7], [-2.6, 9, 1.1, 0.5], [-9, 11, 2.6, 0.9], [-4.8, 15, 1.6, 0.7], [-13, 19, 3, 1.1], [-7, 26, 2.2, 1]] as const) {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) { const t = (i / 28) * 6.283, rr = 1 + 0.18 * Math.sin(t * 3 + x) + 0.1 * Math.sin(t * 5 + z); const p = V(x + Math.cos(t) * a * rr, z + Math.sin(t) * b * rr); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.closePath();
    ctx.fillStyle = css([190, 198, 206]);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = css([166, 162, 152]);
    ctx.stroke();
    const c = V(x, z), s = VIENNA.f / z;
    for (let i = 0; i < 4; i++) line(ctx, [c[0] - a * s * (0.5 - i * 0.12), c[1] + (i - 1.5) * b * s * 0.012 * 30 / Math.max(3, z)], [c[0] + a * s * (0.3 + hash(i, z) * 0.3), c[1] + (i - 1.5) * b * s * 0.012 * 30 / Math.max(3, z)], 1, css([232, 236, 240]));
  }
  // the lawn
  ctx.save();
  ctx.beginPath(); poly(ctx, [V(xl, zf), V(xr, zf), V(xr, 2.3), V(xl, 2.3)]); ctx.clip();
  const lawn = ctx.createLinearGradient(0, G0, 0, 1200);
  lawn.addColorStop(0, css([98, 144, 68]));
  lawn.addColorStop(1, css([72, 126, 54]));
  ctx.fillStyle = lawn;
  ctx.fillRect(0, G0, 2000, 700);
  // mown bands across it, and the grass in short strokes
  // the mower's stripes, running away from the eye
  for (let k = 0; k < 10; k++) { const a = lerp(xl, xr, k / 10), b = lerp(xl, xr, (k + 1) / 10); if (k % 2) fillPoly(ctx, [V(a, zf), V(b, zf), V(b, 2.3), V(a, 2.3)], css([94, 143, 66])); pen(ctx, [V(a, 2.3), V(a, zf)], 1, css([66, 114, 50], 0.6), 0.3); }
  for (let i = 0; i < 3600; i++) {
    const y = G0 + 10 + Math.pow(r(), 0.7) * (1200 - G0), x = 300 + r() * 1700, z = (VIENNA.f * VIENNA.eye) / (y - VIENNA.hy), len = 34 / z * (0.6 + r());
    pen(ctx, [[x, y], [x + (r() - 0.5) * len * 0.7, y - len]], Math.max(0.7, 4 / z), css(pick(r, [[128, 176, 84], [78, 128, 54], [108, 162, 70], [140, 184, 96]] as RGB[])), 0.1);
  }
  // a worn patch of bare earth (the frame has one)
  const e = V(0.2, 6.2);
  ctx.beginPath(); ctx.ellipse(e[0], e[1], 86, 15, -0.05, 0, 6.3); ctx.fillStyle = css([120, 104, 82]); ctx.fill();
  for (let i = 0; i < 30; i++) pen(ctx, wobble([e[0] - 80 + r() * 150, e[1] + (r() - 0.5) * 22], [e[0] - 80 + r() * 160, e[1] + (r() - 0.5) * 22], 3, 2, r), 1.4, css(tone([120, 104, 82], 0.7 + 0.5 * r())), 0.1);
  ctx.restore();
  // the flower beds: a broken line of white and violet along the lawn's right side
  for (let z = 3.4; z < 40; z += 2.6 + z * 0.1) {
    const a = V(1.25, z), b = V(1.8, z), c = V(1.8, z + 1.6 + z * 0.06), d = V(1.25, z + 1.6 + z * 0.06);
    fillPoly(ctx, [a, b, c, d], css([70, 96, 56]));
    const n = Math.floor(900 / (z * z)) + 14;
    for (let i = 0; i < n; i++) {
      const u = r(), v = r(), p: Pt = [lerp(lerp(a[0], b[0], u), lerp(d[0], c[0], u), v), lerp(a[1], d[1], v) - r() * 30 / z];
      ctx.beginPath(); ctx.arc(p[0], p[1], clamp(9 / z, 0.9, 5), 0, 6.3); ctx.fillStyle = css(pick(r, [[244, 242, 236], [150, 96, 170], [236, 232, 240], [122, 84, 150], [246, 226, 120]] as RGB[])); ctx.fill();
    }
  }
  // the lawn's edges, cut sharp
  pen(ctx, [V(xl, 2.3), V(xl, zf)], 2.4, css([70, 108, 50]), 0.3);
  pen(ctx, [V(xr, 2.3), V(xr, zf)], 2.4, css([70, 108, 50]), 0.3);
  // the pool: grey-green water in a stone kerb, the palace's white lying in it in broken strokes
  fillPoly(ctx, [V(xp, zf), [2000, V(xp, zf)[1]], [2000, 1200], V(xp, 2.3)], css([132, 146, 138]));
  for (let i = 0; i < 160; i++) { const y = G0 + 14 + Math.pow(r(), 1.3) * 330, x0 = VIENNA.cx + (VIENNA.f * xp * (y - VIENNA.hy)) / (VIENNA.f * VIENNA.eye) + 16, x = lerp(x0, 2000, r()); if (x < 2000) line(ctx, [x, y], [x + 18 + r() * 50, y], 1.2 + r() * 1.4, css(r() < 0.6 ? [206, 210, 204] : [100, 116, 112], 0.7)); }
  fillPoly(ctx, [V(xp - 0.36, zf), V(xp, zf), V(xp, 2.3), V(xp - 0.36, 2.3)], css([226, 222, 212]));
  pen(ctx, [V(xp, 2.3), V(xp, zf)], 2, css([120, 122, 118]), 0.3);
  pen(ctx, [V(xp - 0.36, 2.3), V(xp - 0.36, zf)], 1.4, css([168, 166, 158]), 0.3);
  for (let z = 2.6; z < 50; z += 1.4 + z * 0.04) line(ctx, V(xp - 0.36, z), V(xp, z), Math.max(0.6, 3 / z), css([176, 174, 166]));
  // clipped cones of yew before the palace, and a few small figures on the forecourt, as the frame has them
  for (const [x, z, hgt] of [[-9, 50, 4.4], [6.5, 46, 4], [-3.4, 54, 3.2], [15, 52, 4.2], [24, 56, 3.6]] as const) {
    const b = V(x, z), s = VIENNA.f / z;
    fillPoly(ctx, [[b[0] - 1.1 * s, b[1]], [b[0] + 1.1 * s, b[1]], [b[0], b[1] - hgt * s]], css([52, 84, 58]));
    fillPoly(ctx, [[b[0], b[1]], [b[0] + 1.1 * s, b[1]], [b[0], b[1] - hgt * s]], css([40, 68, 48]));
  }
  for (let i = 0; i < 9; i++) { const b = V(-12 + i * 4.3 + hash(i, 3) * 2, 44 + hash(i, 4) * 12), s = VIENNA.f / 50; pen(ctx, [[b[0], b[1]], [b[0], b[1] - 1.7 * s]], 0.5 * s, css(pick(r, [[40, 44, 60], [90, 50, 44], [50, 60, 80], [30, 30, 34]] as RGB[])), 0.6); }
  void mix; void smooth;
  return layer;
}

/** The sun's patches on the ground: `spots` are discs on the ground (x, z, radius, metres); added as light, once. */
export function viennaSun(ctx: Ctx, spots: readonly [number, number, number][], k: number): void {
  if (k <= 0.01) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, VIENNA.ground + 6, 2000, 1200 - VIENNA.ground);
  ctx.clip();
  ctx.beginPath();
  for (const [x, z, rad] of spots) {
    let started = false;
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      // a cloud gap's edge is not a circle: lobed, the same lobes travelling with it
      const rr = rad * (1 + 0.16 * Math.sin(a * 3 + x * 0.3) + 0.1 * Math.sin(a * 5 + z * 0.2));
      const zz = Math.max(1.3, z + Math.sin(a) * rr), p = V(x + Math.cos(a) * rr * 1.5, zz);
      if (started) ctx.lineTo(p[0], p[1]); else { ctx.moveTo(p[0], p[1]); started = true; }
    }
    ctx.closePath();
  }
  // the pale gravel takes a little of it, the grass a great deal: as the frame's lit lawn against its grey path
  ctx.globalCompositeOperation = 'color-dodge';
  ctx.fillStyle = css([24 * k, 21 * k, 9 * k]);
  ctx.fill('nonzero');
  ctx.clip('nonzero');
  ctx.beginPath();
  poly(ctx, [V(-1.55, 60), V(2.25, 60), V(2.25, 1.2), V(-1.55, 1.2)]);
  ctx.fillStyle = css([62 * k, 58 * k, 36 * k]);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

interface Bank { y: number; amp: number; tone: RGB; speed: number; seed: number }
// The cloud in banks, the heaviest at the top: each bank's under-edge is a long uneven line that travels.
const BANKS: Bank[] = [
  { y: 392, amp: 20, tone: [150, 158, 170], speed: 0.5, seed: 1.3 },
  { y: 318, amp: 30, tone: [112, 122, 142], speed: 0.65, seed: 4.1 },
  { y: 236, amp: 36, tone: [80, 90, 112], speed: 0.8, seed: 2.2 },
  { y: 150, amp: 40, tone: [60, 68, 90], speed: 1, seed: 7.7 },
  { y: 62, amp: 30, tone: [46, 52, 72], speed: 1.2, seed: 5.5 },
];
const bankEdge = (b: Bank, x: number, shift: number) => {
  const a = (x - shift * b.speed) * 0.0042 + b.seed;
  return b.y + b.amp * (0.55 * Math.sin(a) + 0.35 * Math.sin(a * 2.3 + 1.1) + 0.5 * Math.abs(Math.sin(a * 0.7 + 2)) + 0.16 * Math.sin(a * 6.1 + b.seed) + 0.07 * Math.sin(a * 15.3)) + (x < 700 ? (700 - x) * 0.05 : 0);
};

/**
 * The storm sky, painted before the palace and the ground are laid over it: banks of cloud in flat slate tones, the
 * heaviest overhead, each one's under-edge a long uneven line moving slowly across; pale on the left where the light
 * comes in; rain hanging under the middle banks in fine slanting lines, as the frame has it.
 */
export function viennaSky(ctx: Ctx, t: number, drift: number): void {
  const shift = t * drift;
  ctx.fillStyle = css([196, 202, 208]);
  ctx.fillRect(0, 0, 2000, 600);
  BANKS.forEach((b, bi) => {
    const g = ctx.createLinearGradient(340, 0, 1500, 0);
    g.addColorStop(0, css(mix(b.tone, [228, 230, 230], 0.96)));
    g.addColorStop(0.22, css(mix(b.tone, [228, 230, 230], 0.72)));
    g.addColorStop(0.55, css(mix(b.tone, [228, 230, 230], 0.3)));
    g.addColorStop(1, css(b.tone));
    ctx.beginPath();
    ctx.moveTo(-10, -10);
    ctx.lineTo(-10, bankEdge(b, -10, shift));
    for (let x = 0; x <= 2010; x += 12) ctx.lineTo(x, bankEdge(b, x, shift));
    ctx.lineTo(2010, -10);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    // the bank's belly: one line of changing weight under it, and a paler tear here and there in its face
    const line2 = ctx.createLinearGradient(330, 0, 1050, 0);
    line2.addColorStop(0, css(mix(b.tone, [228, 230, 230], 0.8)));
    line2.addColorStop(1, css(tone(b.tone, 0.8)));
    ctx.beginPath();
    for (let x = 0; x <= 2010; x += 12) { const y = bankEdge(b, x, shift) - 1; if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = line2;
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const span = 2600, x = ((hash(i, bi + 20) * span - shift * b.speed) % span + span) % span - 300, y = b.y - 30 - hash(i, bi + 30) * 46, len = 120 + hash(i, bi + 40) * 260;
      if (x < 760) continue;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y - 8 - hash(i, bi) * 10, x + len, y + 3);
      ctx.quadraticCurveTo(x + len * 0.5, y + 2, x, y);
      ctx.fillStyle = css(tone(b.tone, 1.16));
      ctx.fill();
    }
    // rain under the middle banks, right of the light
    if (bi === 1 || bi === 2) {
      for (let i = 0; i < 90; i++) {
        const span = 1500, x = 780 + ((hash(i, bi + 3) * span - shift * b.speed * 0.9) % span + span) % span;
        if (x > 2010) continue;
        const y0 = bankEdge(b, x, shift) - 4, len = 90 + hash(i, bi + 5) * 170, k = smooth(780, 1000, x);
        const rg = ctx.createLinearGradient(0, y0, 0, y0 + len);
        rg.addColorStop(0, css(tone(b.tone, 0.86), 0.75 * k));
        rg.addColorStop(1, css(tone(b.tone, 0.86), 0));
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x - len * 0.2, y0 + len);
        ctx.lineWidth = 1 + hash(i, bi + 9) * 1.1;
        ctx.strokeStyle = rg;
        ctx.stroke();
      }
    }
  });
}
