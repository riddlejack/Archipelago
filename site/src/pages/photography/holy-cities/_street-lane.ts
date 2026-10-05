// The street, Jerusalem: a lane of the Old City's market, drawn. One-point perspective down a lane 11 feet wide
// between walls 20 feet high, roofed with awnings that leave gaps; the sun comes through the gaps and lies where the
// computed sun puts it (laneLight). What is drawn is what the nine street frames show: squared rubble walls (the teal
// robe, the blue scarf), limestone paving with a drain down the middle and low steps (the market children, hands
// raised), shop fronts hung with cloth, a green shutter, a wire rack, a blue door (two men at a stall, the market
// children, the policeman), bare bulbs under enamel shades and a string of small lights (the market children, two men
// at a stall), a blue tarpaulin overhead (walking out of the gate), an arch at the lane's end (the policeman, the
// green cart). Estimated: the lane's size and bearing (_street.ts's header). Painted in four pieces (left wall, right
// wall, floor, roof) so that the lane can close in and open.
import { type Ctx, type Layer, type MakeLayer, type Pt, type RGB, clamp, css, fillPoly, hash, lerp, line, mix, pen, pick, poly, quadPt, rng, tone, wobble } from './_street-kit';

/** The lane, in metres: half its width, the height of the walls and the awnings, where it ends; and the eye. */
export const LANE = { w: 1.7, h: 6.2, far: 16, eyeX: 0.5, eyeY: 1.55, f: 1000, cx: 1000, hy: 672, split: 969 } as const;

/** A point of the lane (x across from its middle, y up, z along it, metres) in the picture. */
export const P = (x: number, y: number, z: number): Pt => [LANE.cx + (LANE.f * (x - LANE.eyeX)) / z, LANE.hy - (LANE.f * (y - LANE.eyeY)) / z];
const Lw = (z: number, y: number) => P(-LANE.w, y, z);
const Rw = (z: number, y: number) => P(LANE.w, y, z);
const Fl = (x: number, z: number) => P(x, 0, z);
const Rf = (x: number, z: number) => P(x, LANE.h, z);

/** The gaps between the awnings, as stretches along the lane (metres from the eye). */
export const GAPS: readonly [number, number][] = [[2.2, 2.9], [4.5, 5.1], [6.5, 7.3], [8.6, 9.4], [10.6, 11.3], [12.4, 13.6], [14.9, 15.5]];

// Stone in open shade, set paler than the frames' (so that dark ink can stand on the wall in the rail column).
const STONE_L: RGB[] = [[217, 211, 197], [222, 216, 204], [212, 205, 191], [225, 218, 202], [215, 207, 197], [220, 212, 195], [210, 204, 192]];
const JOINT_L: RGB = [170, 161, 148];
const STONE_R: RGB[] = [[186, 174, 156], [178, 166, 150], [194, 182, 162], [172, 160, 146], [188, 172, 152]];
const JOINT_R: RGB = [128, 116, 104];
const PAVE: RGB[] = [[206, 196, 178], [198, 188, 172], [214, 204, 186], [192, 182, 166], [210, 198, 176]];
const PAVE_JOINT: RGB = [150, 138, 122];

type WallPt = (z: number, y: number) => Pt;

/** A wall of squared rubble: courses of uneven height, blocks of uneven length, each a flat tone with its own marks. */
function masonry(ctx: Ctx, at: WallPt, z0: number, z1: number, y0: number, y1: number, tones: RGB[], joint: RGB, seed: number, rough: number, skip?: (z: number, y: number) => boolean): void {
  const r = rng(seed);
  fillPoly(ctx, [at(z0, y1), at(z1, y1), at(z1, y0), at(z0, y0)], css(joint));
  let y = y0;
  while (y < y1 - 0.02) {
    const ch = Math.min(y1 - y, rough > 0.5 ? 0.2 + r() * 0.24 : 0.3 + r() * 0.14);
    let z = z0 - r() * 0.6;
    while (z < z1) {
      const len = rough > 0.5 ? 0.28 + r() * 0.62 : 0.5 + r() * 0.6;
      const za = Math.max(z0, z), zb = Math.min(z1, z + len);
      z += len;
      if (zb - za < 0.05) continue;
      if (skip && skip((za + zb) / 2, y + ch / 2)) continue;
      const near = (za + zb) / 2;
      const g = 0.004 + rough * 0.006 * r(); // the joint's half width, metres
      const j = () => (r() - 0.5) * rough * 0.022;
      const q: [Pt, Pt, Pt, Pt] = [at(za + g + j(), y + ch - g + j()), at(zb - g + j(), y + ch - g + j()), at(zb - g + j(), y + g + j()), at(za + g + j(), y + g + j())];
      let c = pick(r, tones);
      // worn and handled low down; weathered darker under the wall's head
      const wear = y < 1.3 ? 0.965 + 0.03 * r() : y > y1 - 0.9 ? 0.97 : 1;
      c = tone(c, wear * (0.985 + 0.03 * r()));
      // a chipped corner or two: the rubble's blocks are not rectangles
      const pts: Pt[] = [];
      for (let k = 0; k < 4; k++) {
        const a = q[k], b = q[(k + 1) % 4];
        pts.push(a);
        if (rough > 0.5 && r() < 0.5) {
          const u = 0.3 + r() * 0.4, m: Pt = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
          const mid = quadPt(q, 0.5, 0.5), pull = 0.02 + 0.04 * r();
          pts.push([lerp(m[0], mid[0], pull), lerp(m[1], mid[1], pull)]);
        }
      }
      fillPoly(ctx, pts, css(c));
      // the stone's own marks, more of them the nearer it is: tooling, pits, a crack, a paler upper arris
      const size = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
      const marks = Math.min(22, Math.floor(size / 1300) + (r() < 0.5 ? 1 : 0));
      const dark = css(tone(c, 0.9)), light = css(tone(c, 1.045));
      for (let m = 0; m < marks; m++) {
        const u = 0.08 + r() * 0.84, v = 0.1 + r() * 0.8, kind = r();
        if (kind < 0.5) {
          // a tooled stroke, slanting
          const l = 0.03 + r() * 0.07;
          pen(ctx, [quadPt(q, u, v), quadPt(q, clamp(u + l * 0.5, 0, 1), clamp(v + l * 1.6, 0, 1))], Math.max(0.7, 110 / near / 60), dark, 0.2);
        } else if (kind < 0.8) {
          const a = quadPt(q, u, v);
          ctx.beginPath();
          ctx.ellipse(a[0], a[1], Math.max(0.8, 5 / near) * (0.6 + r()), Math.max(0.6, 3.4 / near) * (0.6 + r()), r() * 3, 0, 6.3);
          ctx.fillStyle = dark;
          ctx.fill();
        } else {
          const b = quadPt(q, clamp(u + (r() - 0.5) * 0.5, 0.04, 0.96), clamp(v + (r() - 0.5) * 0.7, 0.05, 0.95));
          pen(ctx, wobble(quadPt(q, u, v), b, 4, 3.2 / Math.sqrt(near), r), Math.max(0.7, 2.2 / Math.sqrt(near)), dark, 0.15);
        }
      }
      if (near < 9) pen(ctx, [quadPt(q, 0.03, 0.045), quadPt(q, 0.97, 0.045)], Math.max(0.8, 5 / near), light, 0.3);
      void hash;
    }
    y += ch;
  }
}

/** A rectangle of a wall as its four corners in the picture: top near, top far, foot far, foot near. */
const wq = (at: WallPt, z0: number, z1: number, y0: number, y1: number): [Pt, Pt, Pt, Pt] => [at(z0, y1), at(z1, y1), at(z1, y0), at(z0, y0)];

/** A hung cloth: bands of colour across it, a few with a row of lozenges, a fringe at its foot. */
function textile(ctx: Ctx, q: [Pt, Pt, Pt, Pt], cols: RGB[], r: () => number, fine: number): void {
  const base = pick(r, cols);
  fillPoly(ctx, q, css(base));
  const bands = 9 + Math.floor(r() * 10);
  let v = 0.03;
  for (let b = 0; b < bands && v < 0.96; b++) {
    const h = (0.02 + r() * 0.06), c = pick(r, cols);
    if (r() < 0.75) fillPoly(ctx, [quadPt(q, 0, v), quadPt(q, 1, v), quadPt(q, 1, Math.min(0.97, v + h)), quadPt(q, 0, Math.min(0.97, v + h))], css(c));
    if (r() < 0.5 && fine > 0.5) {
      const n = 3 + Math.floor(r() * 4), cc = css(tone(pick(r, cols), 1.1));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, du = 0.32 / n, dv = h * 0.42, m = v + h / 2;
        fillPoly(ctx, [quadPt(q, u, m - dv), quadPt(q, u + du, m), quadPt(q, u, m + dv), quadPt(q, u - du, m)], cc);
      }
    }
    if (fine > 0.3) pen(ctx, [quadPt(q, 0, v), quadPt(q, 1, v)], fine * 1.6, css(tone(base, 0.62)), 0.6);
    v += h + r() * 0.04;
  }
  // a fold's shade down it, and its edges
  fillPoly(ctx, [quadPt(q, 0.62, 0), quadPt(q, 0.74, 0), quadPt(q, 0.7, 1), quadPt(q, 0.6, 1)], 'rgba(40,24,20,0.13)');
  const ink = css(tone(base, 0.45));
  pen(ctx, [q[0], q[3]], fine * 2 + 0.6, ink, 0.5);
  pen(ctx, [q[1], q[2]], fine * 2 + 0.6, ink, 0.5);
  if (fine > 0.4) for (let i = 0; i <= 10; i++) { const a = quadPt(q, i / 10, 1), b = quadPt(q, i / 10 + (r() - 0.5) * 0.03, 1.035); line(ctx, a, b, fine * 1.2, ink); }
}

const CLOTH: RGB[] = [[150, 44, 40], [186, 138, 62], [38, 104, 112], [222, 206, 170], [44, 52, 108], [120, 36, 52], [204, 96, 48], [70, 110, 70]];

/** The right wall's shop fronts, bay by bay, each a different trade's front. */
function shops(ctx: Ctx, seed: number): void {
  const r = rng(seed);
  const bays: [number, number, string][] = [[2.5, 4.3, 'cloth'], [4.8, 6.1, 'shutter'], [6.5, 8.4, 'rack'], [8.9, 10.6, 'cloth'], [11.1, 12.7, 'door'], [13.2, 14.8, 'shutter']];
  for (const [z0, z1, kind] of bays) {
    const near = (z0 + z1) / 2, fine = clamp(3.4 / near, 0.25, 1.6);
    const top = 2.75;
    // the opening: the dark of the shop, a stone lintel over it, a worn sill
    fillPoly(ctx, wq(Rw, z0, z1, 0.12, top), css([62, 52, 46]));
    fillPoly(ctx, wq(Rw, z0 - 0.12, z1 + 0.12, top, top + 0.3), css([200, 188, 168]));
    pen(ctx, [Rw(z0 - 0.12, top), Rw(z1 + 0.12, top)], fine * 2.4, css([96, 84, 72]), 0.7);
    pen(ctx, [Rw(z0 - 0.12, top + 0.3), Rw(z1 + 0.12, top + 0.3)], fine * 1.4, css([120, 108, 94]), 0.7);
    fillPoly(ctx, wq(Rw, z0, z1, 0, 0.12), css([168, 156, 140]));
    if (kind === 'cloth') {
      // inside: shelves, and something lit at the back (the frames' shops are lit by a bulb)
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.3), lerp(z0, z1, 0.72), 0.9, 2.3), css([98, 78, 58]));
      for (let s = 0; s < 4; s++) pen(ctx, [Rw(lerp(z0, z1, 0.3), 1.1 + s * 0.34), Rw(lerp(z0, z1, 0.72), 1.1 + s * 0.34)], fine * 1.6, css([44, 36, 32]), 0.7);
      for (let s = 0; s < 14; s++) {
        const u = lerp(0.32, 0.7, r()), sh = Math.floor(r() * 4), a = Rw(lerp(z0, z1, u), 1.14 + sh * 0.34);
        ctx.beginPath();
        ctx.ellipse(a[0], a[1] - 6 * fine, 5 * fine, 7 * fine, 0, 0, 6.3);
        ctx.fillStyle = css(pick(r, [[214, 198, 160], [70, 120, 150], [170, 70, 50], [226, 216, 196]] as RGB[]));
        ctx.fill();
      }
      // cloths hung across the head of the opening and down its jambs, overlapping
      const n = Math.max(4, Math.round((z1 - z0) / 0.2));
      for (let i = 0; i < n; i++) {
        const a = z0 + ((z1 - z0) * (i + (r() - 0.5) * 0.3)) / n, wd = ((z1 - z0) / n) * (0.9 + r() * 0.5);
        const jamb = i < 2 || i > n - 3;
        const foot = jamb ? 0.35 + r() * 0.5 : 1.75 + r() * 0.5;
        textile(ctx, wq(Rw, a, a + wd, foot, top - 0.04 - r() * 0.08), CLOTH, r, fine);
      }
      // a table of goods at the foot
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.18), lerp(z0, z1, 0.86), 0.12, 0.78), css([104, 80, 58]));
      pen(ctx, [Rw(lerp(z0, z1, 0.18), 0.78), Rw(lerp(z0, z1, 0.86), 0.78)], fine * 2, css([54, 42, 34]), 0.7);
      for (let s = 0; s < 22; s++) {
        const a = Rw(lerp(z0, z1, 0.2 + 0.64 * r()), 0.8 + r() * 0.12);
        ctx.beginPath();
        ctx.ellipse(a[0], a[1], 9 * fine * (0.6 + r()), 5 * fine * (0.6 + r()), 0, 0, 6.3);
        ctx.fillStyle = css(pick(r, [[204, 60, 44], [226, 190, 90], [70, 130, 160], [232, 224, 206], [56, 110, 80]] as RGB[]));
        ctx.fill();
        ctx.lineWidth = 0.8 * fine;
        ctx.strokeStyle = 'rgba(40,28,22,0.55)';
        ctx.stroke();
      }
    } else if (kind === 'shutter') {
      // a roller shutter, down: green as the market children frame has one, its slats and a dent or two
      const g: RGB = hash(seed, z0) < 0.5 ? [74, 128, 92] : [112, 120, 124];
      fillPoly(ctx, wq(Rw, z0 + 0.06, z1 - 0.06, 0.14, top - 0.05), css(g));
      for (let y = 0.2; y < top - 0.08; y += 0.085) pen(ctx, [Rw(z0 + 0.06, y), Rw(z1 - 0.06, y)], fine * (0.9 + hash(y, z0) * 0.8), css(tone(g, 0.7)), 0.8);
      for (let i = 0; i < 5; i++) { const zz = lerp(z0 + 0.2, z1 - 0.2, r()), yy = 0.4 + r() * 1.8; pen(ctx, wobble(Rw(zz, yy), Rw(zz + 0.1, yy - 0.3 - r() * 0.3), 3, 2 * fine, r), fine * 1.5, css(tone(g, 1.18)), 0.2); }
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.44), lerp(z0, z1, 0.56), 0.16, 0.34), css([40, 44, 42]));
      pen(ctx, [Rw(z0 + 0.06, top - 0.05), Rw(z0 + 0.06, 0.14)], fine * 2, css(tone(g, 0.5)), 0.7);
    } else if (kind === 'rack') {
      // a wire rack of packets by the door (the policeman frame)
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.05), lerp(z0, z1, 0.5), 0.2, 2.2), css([226, 224, 216]));
      for (let row = 0; row < 7; row++) for (let col = 0; col < 5; col++) {
        const a = lerp(z0, z1, 0.07 + col * 0.085), y = 0.3 + row * 0.27;
        fillPoly(ctx, wq(Rw, a, a + (z1 - z0) * 0.07, y, y + 0.2), css(pick(r, [[214, 60, 50], [240, 196, 60], [60, 120, 190], [240, 130, 40], [90, 160, 90], [236, 232, 220]] as RGB[])));
      }
      for (let row = 0; row <= 7; row++) pen(ctx, [Rw(lerp(z0, z1, 0.05), 0.27 + row * 0.27), Rw(lerp(z0, z1, 0.5), 0.27 + row * 0.27)], fine * 1.2, css([70, 70, 74]), 0.8);
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.58), lerp(z0, z1, 0.94), 0.3, 2.4), css([120, 92, 60]));
      for (let s = 0; s < 5; s++) pen(ctx, [Rw(lerp(z0, z1, 0.58), 0.6 + s * 0.4), Rw(lerp(z0, z1, 0.94), 0.6 + s * 0.4)], fine * 1.4, css([50, 38, 30]), 0.7);
    } else {
      // a blue metal door, one leaf open (two men at a stall)
      const b: RGB = [58, 96, 150];
      fillPoly(ctx, wq(Rw, z0 + 0.05, lerp(z0, z1, 0.5), 0.14, top - 0.05), css(b));
      for (let i = 1; i < 4; i++) pen(ctx, [Rw(lerp(z0 + 0.05, lerp(z0, z1, 0.5), i / 4), top - 0.1), Rw(lerp(z0 + 0.05, lerp(z0, z1, 0.5), i / 4), 0.16)], fine * 1.3, css(tone(b, 0.66)), 0.8);
      fillPoly(ctx, wq(Rw, lerp(z0, z1, 0.86), z1 - 0.04, 0.14, top - 0.05), css(tone(b, 0.8)));
    }
    // the jambs' edges
    pen(ctx, [Rw(z0, top), Rw(z0, 0.02)], fine * 2.2, css([84, 72, 62]), 0.6);
    pen(ctx, [Rw(z1, top), Rw(z1, 0.02)], fine * 1.6, css([84, 72, 62]), 0.6);
  }
  // above the shops: shuttered windows with iron grilles, a pipe and sagging cables along the wall (the green cart)
  for (const [z, y, wd, ht] of [[2.3, 3.9, 0.9, 1.3], [4.9, 4.1, 0.8, 1.2], [7.4, 3.8, 0.9, 1.4], [10.2, 4.0, 0.8, 1.2], [13.0, 3.9, 0.8, 1.3]] as const) {
    const fine = clamp(3.4 / z, 0.3, 1.5);
    fillPoly(ctx, wq(Rw, z - 0.08, z + wd + 0.08, y - 0.08, y + ht + 0.08), css([204, 192, 172]));
    fillPoly(ctx, wq(Rw, z, z + wd, y, y + ht), css([70, 78, 80]));
    for (let i = 1; i < 5; i++) pen(ctx, [Rw(z + (wd * i) / 5, y + ht), Rw(z + (wd * i) / 5, y)], fine * 1.5, css([34, 36, 38]), 0.9);
    for (let i = 1; i < 3; i++) pen(ctx, [Rw(z, y + (ht * i) / 3), Rw(z + wd, y + (ht * i) / 3)], fine * 1.5, css([34, 36, 38]), 0.9);
    pen(ctx, [Rw(z - 0.1, y - 0.08), Rw(z + wd + 0.1, y - 0.08)], fine * 2, css([110, 98, 86]), 0.6);
  }
  const cable = (ya: number, sag: number, wgt: number, c: string) => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 60; i++) { const z = lerp(1.2, 15.8, i / 60), u = (z % 3.1) / 3.1; pts.push(Rw(z, ya - sag * 4 * u * (1 - u))); }
    ctx.beginPath(); poly(ctx, pts, false); ctx.lineWidth = wgt; ctx.strokeStyle = c; ctx.stroke();
  };
  cable(3.42, 0.14, 1.6, css([52, 48, 46]));
  cable(3.3, 0.22, 1.1, css([70, 64, 60]));
  cable(5.5, 0.1, 1.3, css([60, 56, 52]));
}

export interface LaneLayers { L: Layer; R: Layer; floor: Layer; roof: Layer }

/** Paints the lane's four pieces. */
export function paintLane(mk: MakeLayer): LaneLayers {
  const { far, h, w, split } = LANE;
  const farTop = P(0, h, far)[1], farFoot = P(0, 0, far)[1];

  // --- the left wall and the left half of the wall across the lane's end
  const left = mk(0, 0, split, 1200);
  {
    const ctx = left.ctx;
    const door = (z: number, y: number) => (z > 8.6 && z < 10.3 && y < 2.9) || (z > 12.0 && z < 14.2 && y < 2.7);
    masonry(ctx, Lw, 1.9, far, 0, h, STONE_L, JOINT_L, 11, 1, door);
    // a doorway with a blue iron door, and a small shop hung with cloth, far down the wall
    fillPoly(ctx, wq(Lw, 8.7, 10.2, 0, 2.8), css([94, 86, 80]));
    fillPoly(ctx, wq(Lw, 8.8, 10.1, 0.1, 2.6), css([66, 104, 152]));
    for (let i = 1; i < 4; i++) pen(ctx, [Lw(8.8 + i * 0.325, 2.6), Lw(8.8 + i * 0.325, 0.1)], 1.1, css([40, 66, 104]), 0.8);
    pen(ctx, [Lw(8.7, 2.8), Lw(10.2, 2.8)], 1.6, css([110, 98, 84]), 0.7);
    fillPoly(ctx, wq(Lw, 12.1, 14.1, 0.1, 2.6), css([74, 62, 54]));
    const r = rng(5);
    for (let i = 0; i < 6; i++) textile(ctx, wq(Lw, 12.1 + i * 0.33, 12.1 + i * 0.33 + 0.36, 0.6 + r() * 0.8, 2.56), CLOTH, r, 0.3);
    // rain's stain down from the wall's head, in line: a few long strokes, not a wash
    for (let i = 0; i < 9; i++) {
      const z = 2.4 + i * 1.45 + hash(i, 3) * 0.6, len = 1 + hash(i, 4) * 1.6;
      pen(ctx, wobble(Lw(z, h - 0.1), Lw(z + 0.05, h - len), 5, 5 / z, rng(i + 40)), Math.max(1, 10 / z), css([196, 184, 164]), 0.1);
    }
    // the foot of the wall: a dark line where it meets the paving, and the wall's head
    pen(ctx, [Lw(1.9, 0), Lw(far, 0)], 3, css([150, 136, 118]), 0.5);
    // deeper into the lane the shade is deeper and cooler (the wall under the rail's column stays pale)
    depthShade(ctx, 380, 900, 0.3);
    farWall(ctx, -1);
    // its arris against the lane's end
    pen(ctx, [Lw(far, h), Lw(far, 0)], 1.6, css([150, 136, 118]), 0.6);
  }

  // --- the right wall, its shops, and the right half of the end wall
  const right = mk(split, 0, 2000 - split, 1200);
  {
    const ctx = right.ctx;
    masonry(ctx, Rw, 1.05, far, 0, h, STONE_R, JOINT_R, 23, 0.35);
    shops(ctx, 7);
    pen(ctx, [Rw(1.05, 0), Rw(far, 0)], 3, css([104, 92, 80]), 0.5);
    depthShade(ctx, 2000, 1060, 0.26);
    farWall(ctx, 1);
    pen(ctx, [Rw(far, h), Rw(far, 0)], 1.6, css([110, 98, 86]), 0.6);
  }

  // --- the floor: limestone slabs in rows across the lane, a drain down the middle, two low steps
  const floor = mk(0, farFoot - 2, 2000, 1200 - farFoot + 2);
  {
    const ctx = floor.ctx;
    const r = rng(31);
    const wf = w + 4.6; // the paving runs on under the walls, which stand on it
    fillPoly(ctx, [Fl(-wf, far), Fl(wf, far), Fl(wf, 2.6), Fl(-wf, 2.6)], css(PAVE_JOINT));
    const steps = [7.6, 12.2];
    let z = 2.6;
    while (z < far) {
      const d = Math.min(far - z, (0.42 + r() * 0.42) * (z > 10 ? 1.25 : 1));
      const step = steps.find((s) => s >= z && s < z + d);
      for (const side of [-1, 1]) {
        let x = 0.14;
        while (x < wf) {
          const wd = Math.min(wf - x, 0.36 + r() * 0.6);
          const g = 0.012;
          const xa = side * (x + g), xb = side * (x + wd - g);
          const q: [Pt, Pt, Pt, Pt] = [Fl(xa, z + d - g), Fl(xb, z + d - g), Fl(xb, z + g), Fl(xa, z + g)];
          // polished paler where feet go, nearer the middle
          const c = tone(pick(r, PAVE), (x < 0.9 ? 1.03 : 0.985) * (0.975 + 0.05 * r()));
          fillPoly(ctx, q, css(c));
          const n = Math.min(7, Math.floor(260 / (z * z)) + (r() < 0.4 ? 1 : 0));
          for (let m = 0; m < n; m++) {
            const u = 0.08 + r() * 0.84, v = 0.12 + r() * 0.76;
            if (r() < 0.6) pen(ctx, [quadPt(q, u, v), quadPt(q, clamp(u + 0.1 + r() * 0.2, 0, 1), v + (r() - 0.5) * 0.08)], Math.max(0.7, 4.4 / z), css(tone(c, 1.05)), 0.1);
            else pen(ctx, wobble(quadPt(q, u, v), quadPt(q, clamp(u + (r() - 0.5) * 0.4, 0.03, 0.97), clamp(v + (r() - 0.5) * 0.6, 0.05, 0.95)), 3, 5 / z, r), Math.max(0.7, 3.4 / z), css(tone(c, 0.86)), 0.15);
          }
          x += wd;
        }
      }
      if (step !== undefined) {
        // the step's riser, seen from below it: a darker band and a pale, worn nosing
        fillPoly(ctx, [Fl(-wf, step + 0.16), Fl(wf, step + 0.16), Fl(wf, step), Fl(-wf, step)], css([156, 144, 128]));
        pen(ctx, [Fl(-wf, step + 0.16), Fl(wf, step + 0.16)], Math.max(1.2, 14 / step), css([226, 218, 202]), 0.7);
        pen(ctx, [Fl(-wf, step), Fl(wf, step)], Math.max(1, 9 / step), css([112, 100, 88]), 0.7);
      }
      z += d;
    }
    // the paving's far edge, where it ends above the water when the lane opens: a kerb
    pen(ctx, [Fl(-wf, far - 0.02), Fl(wf, far - 0.02)], 2.4, css([120, 108, 94]), 0.9);
    // the drain: a channel of darker, damp stone with a line each side (the market children)
    fillPoly(ctx, [Fl(-0.13, far), Fl(0.13, far), Fl(0.13, 2.6), Fl(-0.13, 2.6)], css([164, 152, 136]));
    pen(ctx, [Fl(-0.13, far), Fl(-0.13, 2.6)], 5, css([112, 100, 88]), 0.25);
    pen(ctx, [Fl(0.13, far), Fl(0.13, 2.6)], 5, css([120, 108, 94]), 0.25);
    pen(ctx, [Fl(0.02, far), Fl(0.02, 2.6)], 7, css([196, 186, 170]), 0.1);
    for (let i = 0; i < 16; i++) { const zz = 2.8 + i * 0.83; pen(ctx, [Fl(-0.13, zz), Fl(0.13, zz)], Math.max(0.8, 6 / zz), css([126, 114, 100]), 0.6); }
  }

  // --- the roof: awnings between the gaps, seen from underneath, and the ropes they hang by
  const yTop = 0, yFoot = farTop + 6;
  const roof = mk(0, yTop, 2000, yFoot - yTop);
  {
    const ctx = roof.ctx;
    const kinds: [RGB, string][] = [[[214, 198, 164], 'stripe'], [[74, 122, 176], 'tarp'], [[214, 198, 164], 'stripe'], [[150, 100, 76], 'iron'], [[136, 142, 132], 'tarp'], [[176, 164, 146], 'stone']];
    for (let i = 1; i < GAPS.length; i++) {
      const a = GAPS[i][1], b = i + 1 < GAPS.length ? GAPS[i + 1][0] : far;
      const [c, kind] = kinds[(i - 1) % kinds.length];
      const q: [Pt, Pt, Pt, Pt] = [Rf(-w, a), Rf(w, a), Rf(w, b), Rf(-w, b)];
      fillPoly(ctx, q, css(tone(c, 0.82)));
      const fine = clamp(9 / a, 0.5, 1.6);
      if (kind === 'stripe') for (let k = 0; k < 9; k++) fillPoly(ctx, [quadPt(q, k / 9, 0), quadPt(q, (k + 0.45) / 9, 0), quadPt(q, (k + 0.45) / 9, 1), quadPt(q, k / 9, 1)], css([150, 62, 50]));
      else if (kind === 'iron') for (let k = 1; k < 26; k++) pen(ctx, [quadPt(q, k / 26, 0), quadPt(q, k / 26, 1)], fine * 1.3, css(tone(c, k % 2 ? 0.62 : 0.98)), 0.9);
      else if (kind === 'tarp') {
        // the cloth's sag between its ropes: paler along the ridges, creases running with the fall
        for (let k = 0; k < 5; k++) fillPoly(ctx, [quadPt(q, k / 5 + 0.04, 0), quadPt(q, k / 5 + 0.1, 0), quadPt(q, k / 5 + 0.13, 1), quadPt(q, k / 5 + 0.05, 1)], css(tone(c, 0.98)));
        const r = rng(60 + i);
        for (let k = 0; k < 16; k++) pen(ctx, wobble(quadPt(q, r(), 0.02), quadPt(q, r(), 0.98), 3, 3, r), fine * 1.2, css(tone(c, 0.6)), 0.1);
      } else {
        for (let k = 1; k < 6; k++) pen(ctx, [quadPt(q, k / 6, 0), quadPt(q, k / 6, 1)], fine * 1.2, css(tone(c, 0.7)), 0.8);
      }
      pen(ctx, [q[0], q[1]], fine * 3, css(tone(c, 0.5)), 0.6);
      pen(ctx, [q[3], q[2]], fine * 2, css(tone(c, 0.55)), 0.6);
    }
    // poles across the gaps
    for (const [a, b] of GAPS) if (a > 6) for (const z of [a, b]) pen(ctx, [Rf(-w, z), Rf(w, z)], clamp(22 / z, 1, 4), css([84, 70, 58]), 0.8);
  }
  return { L: left.layer, R: right.layer, floor: floor.layer, roof: roof.layer };
}

/** Shade deepening along a wall toward the lane's end: a multiply that grows from x0 (none) to x1. */
function depthShade(ctx: Ctx, x0: number, x1: number, k: number): void {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, 'rgba(58,62,84,0)');
  g.addColorStop(1, `rgba(58,62,84,${k})`);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = g;
  ctx.fillRect(Math.min(x0, x1) - 2, 0, Math.abs(x1 - x0) + 4, 1200);
  ctx.restore();
}

/** Half of the wall across the lane's end (side -1 left, 1 right): ashlar, a round arch through it, left open. */
function farWall(ctx: Ctx, side: -1 | 1): void {
  const { far, h, w } = LANE;
  const E = (x: number, y: number) => P(x, y, far);
  const half = 1.2, spring = 2.55;
  // the wall's stone, the arch cut out of it
  ctx.save();
  ctx.beginPath();
  const edge = side < 0 ? -w : w;
  const arch: Pt[] = [];
  for (let i = 0; i <= 24; i++) { const a = (Math.PI / 2) * (i / 24); arch.push(E(side * half * Math.cos(a), spring + half * Math.sin(a))); }
  poly(ctx, [E(edge, h), E(0, h), ...arch.reverse(), E(side * half, 0), E(edge, 0)]);
  ctx.clip();
  const r = rng(side < 0 ? 71 : 72);
  ctx.fillStyle = css([150, 138, 122]);
  ctx.fillRect(0, 0, 2000, 1200);
  let y = 0;
  while (y < h) {
    const ch = 0.32 + r() * 0.16;
    let x = -w - r() * 0.5;
    while (x < w) {
      const len = 0.5 + r() * 0.7;
      const a = E(x + 0.012, y + ch - 0.012), b = E(x + len - 0.012, y + 0.012);
      ctx.fillStyle = css(tone(pick(r, side < 0 ? STONE_L : STONE_R), side < 0 ? 0.9 : 0.97));
      ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      x += len;
    }
    y += ch;
  }
  ctx.restore();
  // the arch's ring of voussoirs, and the shade of its soffit
  for (let i = 0; i < 9; i++) {
    const a0 = (Math.PI / 2) * (i / 9), a1 = (Math.PI / 2) * ((i + 1) / 9);
    const q: Pt[] = [E(side * half * Math.cos(a0), spring + half * Math.sin(a0)), E(side * (half + 0.36) * Math.cos(a0), spring + (half + 0.36) * Math.sin(a0)), E(side * (half + 0.36) * Math.cos(a1), spring + (half + 0.36) * Math.sin(a1)), E(side * half * Math.cos(a1), spring + half * Math.sin(a1))];
    fillPoly(ctx, q, css(tone(side < 0 ? [208, 196, 176] : [192, 180, 160], 0.94 + 0.1 * hash(i, side))));
    ctx.beginPath(); poly(ctx, q); ctx.lineWidth = 0.9; ctx.strokeStyle = css([112, 100, 88]); ctx.stroke();
  }
  ctx.beginPath();
  poly(ctx, [E(side * half, 0), ...arch.reverse().map((p) => p)], false);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = css([86, 74, 64]);
  ctx.stroke();
  void mix;
}

// --- the light ------------------------------------------------------------------------------------------------------

export interface Slat { on: 'L' | 'R' | 'floor'; pts: Pt[]; gap: number }

/**
 * Where the sun lies in the lane for its azimuth and height (degrees): each gap between the awnings throws a patch,
 * carried down the sun's direction to the first of the west wall, the east wall or the floor it meets. The lane runs
 * north (away from the eye); azimuth is clockwise from north.
 */
export function laneLight(azimuth: number, altitude: number): Slat[] {
  const { w, h, far } = LANE;
  const out: Slat[] = [];
  if (altitude < 3) return out;
  const a = (azimuth * Math.PI) / 180, e = (altitude * Math.PI) / 180;
  const sE = Math.sin(a) * Math.cos(e), sN = Math.cos(a) * Math.cos(e), sU = Math.sin(e);
  const tF = h / sU;
  const zc = (z: number) => Math.min(far - 0.05, Math.max(1.9, z));
  GAPS.forEach(([za, zb], gap) => {
    const east = Math.abs(sE) < 1e-4 ? 1e-4 : sE;
    // the stretch of the gap's width whose light reaches the floor, and the stretch that meets a wall first
    const shift = east * tF; // how far west the light has gone by the floor
    if (east > 0) {
      const xs = Math.min(w, -w + shift); // gap points west of xs meet the west (left) wall
      if (xs > -w) {
        const t = (xs + w) / east, y = h - sU * t, dz = -sN * t;
        out.push({ on: 'L', gap, pts: [Lw(zc(za), h), Lw(zc(zb), h), Lw(zc(zb + dz), y), Lw(zc(za + dz), y)] });
      }
      if (xs < w) out.push({ on: 'floor', gap, pts: [Fl(-w, zc(za - sN * tF)), Fl(-w, zc(zb - sN * tF)), Fl(w - shift, zc(zb - sN * tF)), Fl(w - shift, zc(za - sN * tF))] });
    } else {
      const xs = Math.max(-w, w + shift); // gap points east of xs meet the east (right) wall
      if (xs < w) {
        const t = (xs - w) / east, y = h - sU * t, dz = -sN * t;
        out.push({ on: 'R', gap, pts: [Rw(zc(za), h), Rw(zc(zb), h), Rw(zc(zb + dz), y), Rw(zc(za + dz), y)] });
      }
      if (xs > -w) out.push({ on: 'floor', gap, pts: [Fl(w, zc(za - sN * tF)), Fl(w, zc(zb - sN * tF)), Fl(-w - shift, zc(zb - sN * tF)), Fl(-w - shift, zc(za - sN * tF))] });
    }
  });
  return out;
}

/** A point in a gap's beam: u across the lane, v along the gap, s from the awnings (0) down the light to where it lands (1). */
export function beamPoint(gap: number, u: number, v: number, s: number, azimuth: number, altitude: number): Pt | null {
  const { w, h, far } = LANE;
  const a = (azimuth * Math.PI) / 180, e = (altitude * Math.PI) / 180;
  const sE = Math.sin(a) * Math.cos(e), sN = Math.cos(a) * Math.cos(e), sU = Math.sin(e);
  const x0 = lerp(-w, w, u), z0 = lerp(GAPS[gap][0], GAPS[gap][1], v);
  let t = h / sU;
  if (sE > 1e-4) t = Math.min(t, (x0 + w) / sE);
  else if (sE < -1e-4) t = Math.min(t, (x0 - w) / sE);
  t *= s;
  const z = z0 - sN * t;
  if (z < 2 || z > far) return null;
  return P(x0 - sE * t, h - sU * t, z);
}

// --- the lamps and the cloth: drawn every frame -----------------------------------------------------------------------

export interface Lamp { x: number; y: number; z: number; drop: number; kind: 'disc' | 'lantern' | 'bare' }
/** Bulbs hung on wires across the lane: enamel-shaded, bare, and two glazed lanterns, no two at one height. */
export const LAMPS: readonly Lamp[] = [
  { x: 0.35, y: 5.3, z: 4.3, drop: 1.75, kind: 'disc' },
  { x: 1.05, y: 4.7, z: 7.8, drop: 1.0, kind: 'lantern' },
  { x: -0.2, y: 5.2, z: 9.0, drop: 1.5, kind: 'bare' },
  { x: 0.75, y: 4.9, z: 10.1, drop: 1.1, kind: 'disc' },
  { x: -0.55, y: 4.6, z: 12.2, drop: 0.8, kind: 'lantern' },
  { x: 0.3, y: 5.0, z: 14.1, drop: 1.3, kind: 'bare' },
];
/** Where a lamp's bulb hangs in the picture at rest, and its scale (picture units per metre). */
export const lampAt = (l: Lamp): { top: Pt; bulb: Pt; s: number } => ({ top: P(l.x, l.y, l.z), bulb: P(l.x, l.y - l.drop, l.z), s: LANE.f / l.z });

export function drawLamps(ctx: Ctx, angles: readonly number[], lit: number, ox = 0, oy = 0): void {
  const { w } = LANE;
  LAMPS.forEach((l, i) => {
    const { top, s } = lampAt(l);
    const th = angles[i] ?? 0;
    // the wire from wall to wall, sagging to the lamp's hook
    const a = P(-w, l.y + 0.25, l.z), b = P(w, l.y + 0.3, l.z);
    ctx.beginPath();
    ctx.moveTo(a[0] + ox, a[1] + oy);
    ctx.quadraticCurveTo(top[0] + ox, top[1] + oy + 0.05 * s, top[0] + ox, top[1] + oy);
    ctx.quadraticCurveTo(top[0] + ox, top[1] + oy + 0.05 * s, b[0] + ox, b[1] + oy);
    ctx.lineWidth = Math.max(0.8, s * 0.008);
    ctx.strokeStyle = 'rgb(58,50,46)';
    ctx.stroke();
    const len = l.drop * s;
    ctx.save();
    ctx.translate(top[0] + ox, top[1] + oy);
    ctx.rotate(th);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, len);
    ctx.lineWidth = Math.max(0.9, s * 0.01);
    ctx.strokeStyle = 'rgb(46,40,38)';
    ctx.stroke();
    ctx.translate(0, len);
    const u = s * 0.01; // a centimetre
    if (l.kind === 'disc') {
      // an enamel shade: dark green above, white under its rim; the bulb below it
      ctx.beginPath(); ctx.moveTo(-3 * u, -9 * u); ctx.lineTo(3 * u, -9 * u); ctx.lineTo(4 * u, -3 * u); ctx.lineTo(-4 * u, -3 * u); ctx.closePath(); ctx.fillStyle = 'rgb(52,46,42)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-4 * u, -3 * u); ctx.quadraticCurveTo(-8 * u, 1 * u, -18 * u, 4 * u); ctx.lineTo(18 * u, 4 * u); ctx.quadraticCurveTo(8 * u, 1 * u, 4 * u, -3 * u); ctx.closePath(); ctx.fillStyle = 'rgb(54,92,78)'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 4 * u, 18 * u, 3.4 * u, 0, 0, 6.3); ctx.fillStyle = lit > 0.5 ? 'rgb(250,244,226)' : 'rgb(226,222,210)'; ctx.fill(); ctx.lineWidth = Math.max(0.7, 0.5 * u); ctx.strokeStyle = 'rgb(40,58,50)'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 9 * u, 4.4 * u, 5.6 * u, 0, 0, 6.3); ctx.fillStyle = lit > 0.5 ? 'rgb(255,247,214)' : 'rgb(236,232,220)'; ctx.fill(); ctx.strokeStyle = 'rgb(150,128,84)'; ctx.stroke();
    } else if (l.kind === 'lantern') {
      // a glazed lantern: a cap, six panes between glazing bars, a foot
      ctx.beginPath(); ctx.moveTo(0, -4 * u); ctx.lineTo(9 * u, 3 * u); ctx.lineTo(-9 * u, 3 * u); ctx.closePath(); ctx.fillStyle = 'rgb(88,66,40)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-8 * u, 3 * u); ctx.lineTo(8 * u, 3 * u); ctx.lineTo(5.5 * u, 24 * u); ctx.lineTo(-5.5 * u, 24 * u); ctx.closePath(); ctx.fillStyle = lit > 0.5 ? 'rgb(250,226,160)' : 'rgb(214,206,180)'; ctx.fill();
      ctx.lineWidth = Math.max(0.8, 0.9 * u); ctx.strokeStyle = 'rgb(70,52,32)'; ctx.stroke();
      for (const k of [-0.36, 0.36]) { ctx.beginPath(); ctx.moveTo(8 * u * k, 3 * u); ctx.lineTo(5.5 * u * k, 24 * u); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-6.6 * u, 14 * u); ctx.lineTo(6.6 * u, 14 * u); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-6 * u, 24 * u); ctx.lineTo(6 * u, 24 * u); ctx.lineTo(3 * u, 28 * u); ctx.lineTo(-3 * u, 28 * u); ctx.closePath(); ctx.fillStyle = 'rgb(88,66,40)'; ctx.fill();
    } else {
      ctx.beginPath(); ctx.rect(-2.4 * u, -1 * u, 4.8 * u, 6 * u); ctx.fillStyle = 'rgb(44,40,38)'; ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 10 * u, 5 * u, 6.4 * u, 0, 0, 6.3); ctx.fillStyle = lit > 0.5 ? 'rgb(255,248,220)' : 'rgb(238,234,222)'; ctx.fill(); ctx.lineWidth = Math.max(0.7, 0.5 * u); ctx.strokeStyle = 'rgb(150,128,84)'; ctx.stroke();
    }
    if (lit > 0.02) {
      const cy = l.kind === 'lantern' ? 13 * u : 9 * u, R = 46 * u;
      const g = ctx.createRadialGradient(0, cy, 0, 0, cy, R);
      g.addColorStop(0, `rgba(255,226,150,${(0.5 * lit).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(-R, cy - R, R * 2, R * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  });
}

/** The string of small lights across the lane (two men at a stall has one), swaying a little as one. */
export function drawString(ctx: Ctx, sway: number, lit: number, ox = 0, oy = 0): void {
  const a = P(-LANE.w, 4.3, 7.6), b = P(LANE.w, 4.0, 7.6), s = LANE.f / 7.6;
  const at = (u: number): Pt => [lerp(a[0], b[0], u) + ox + sway * 14 * Math.sin(Math.PI * u), lerp(a[1], b[1], u) + oy + 0.42 * s * 4 * u * (1 - u)];
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const p = at(i / 40); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = 'rgb(50,44,40)';
  ctx.stroke();
  for (let i = 1; i < 22; i++) {
    const p = at(i / 22 + (hash(i, 9) - 0.5) * 0.012), drop = 5 + hash(i, 2) * 5;
    line(ctx, p, [p[0] + sway * 2, p[1] + drop], 1, 'rgb(50,44,40)');
    ctx.beginPath();
    ctx.ellipse(p[0] + sway * 2, p[1] + drop + 3.4, 2.8, 3.8, 0, 0, 6.3);
    ctx.fillStyle = lit > 0.5 ? css(pick(rng(i), [[255, 244, 200], [255, 232, 170], [250, 250, 236]] as RGB[])) : 'rgb(232,228,214)';
    ctx.fill();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = 'rgb(140,116,70)';
    ctx.stroke();
  }
}

/** The blue tarpaulin's hanging edge at the head of the lane (walking out of the gate), stirring. */
export function drawCloth(ctx: Ctx, t: number, stir: number, ox = 0, oy = 0): void {
  const z = GAPS[2][1], s = LANE.f / z;
  const a = Rf(-LANE.w, z), b = Rf(LANE.w, z);
  const N = 36;
  const top: Pt[] = [], foot: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = lerp(a[0], b[0], u) + ox, y = lerp(a[1], b[1], u) + oy;
    const hang = (0.62 + 0.2 * Math.sin(u * 9.4 + 1) + 0.1 * Math.sin(u * 23)) * s;
    const wave = (Math.sin(u * 13 - t * 1.3) * 0.035 + Math.sin(u * 5.1 + t * 0.8) * 0.05) * s * (0.5 + stir);
    top.push([x, y - 4]);
    foot.push([x + wave * 0.5, y + hang + wave]);
  }
  ctx.beginPath();
  poly(ctx, [...top, ...foot.slice().reverse()]);
  ctx.fillStyle = 'rgb(62,112,170)';
  ctx.fill();
  // its folds: a darker flank to each, a line where the cloth turns
  for (let i = 1; i < N; i += 3) {
    const k = i + 1 + (i % 2);
    if (k > N) break;
    ctx.beginPath();
    poly(ctx, [top[i], top[Math.min(N, i + 1)], foot[Math.min(N, k)], foot[i]]);
    ctx.fillStyle = 'rgba(28,58,104,0.5)';
    ctx.fill();
    pen(ctx, [top[i], foot[i]], 1.6, 'rgb(30,58,100)', 0.2);
  }
  ctx.beginPath();
  poly(ctx, foot, false);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgb(26,50,90)';
  ctx.stroke();
  // the eyelets' rope
  ctx.beginPath();
  poly(ctx, top, false);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgb(210,200,180)';
  ctx.stroke();
}
