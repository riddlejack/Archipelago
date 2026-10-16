// Shaders for Rome's world (_rome-shaft.ts): one elevation of Bernini's colonnade in rendered travertine, from the
// overcast sky over the attic down to the Tiber's wall, seen by the room's one camera (_elevator.ts).
//
//   DETAIL  baked once: a tileable 1024 px square of travertine's surface (r: grain, g: the pits, strung along the
//           bedding in rows, b: mottling, a: stray pores), with mipmaps. Every drum and block reads it at its own
//           offset, twice at two sizes, under clouding and beds computed per pixel, so no patch of it can be found
//           twice.
//   WORLD   one pass at the canvas's own pixels. Each pixel casts the camera's ray (a level pinhole FOCAL_PX long,
//           WALL_M off the wall plane, at the height the page's scroll gives) into the colonnade's own geometry,
//           all in metres from _rome-data.ts:
//             - the near row's columns as solids of revolution (base, shaft with its entasis, capital) and boxes
//               (plinth, abacus). A shaft's nearest line lies in the wall plane, so it rides the page exactly; its
//               flanks, deeper, turn as a column does when the eye passes it;
//             - the entablature, the balustrade's plinth and rail, the steps, the coping and the river wall as one
//               profile drawn through the colonnade and swept along it (PROFILE below), with dentils, pedestals
//               and turned balusters;
//             - through the bays: the three rows behind on their radii, the beams over them, the middle aisle's
//               barrel vault and the side aisles' ceilings (drawn flat: their coves are not modelled), the floor,
//               and the daylight on the far side (a pale wall: nothing in it moves);
//             - over the cornice (the head, re-composed October 7, 2026: _rome-head.ts has its lines): the near
//               balustrade in the open; behind and over its rail the fronds' depth (far fronds drawn here, a rachis
//               and its leaflets each, riding the page; the drawn ones that move stand in front of them:
//               _rome-fronds.ts), which hides all that lies beyond the balustrade; over them the sky, which is at
//               infinity, and at the eye's level the far arm of the colonnade across the square, whole and small,
//               in its true place and size for the eye's height, with its saints (outlines and shadows traced
//               from Jack's frame, baked into uFar). The same far fronds are the depth of the default cover out of
//               Jerusalem (uHead.x). Only when asked for (uDbg.y): the near saints (uSaints, a relief).
//           Lit by an overcast sky from above (no sun's shadow: the record has the morning at 99 to 100 percent
//           cloud), with the shade a deep colonnade has; three lights down the page (that morning, flat noon, the
//           evening of the bridge frame), each with the sun where _sun.ts puts it behind the cloud.
//   FAR     the far view on its own (the sky: farView; the far arm rides the page in WORLD, farArmAt), for a canvas fixed to the window under
//           WORLD's (since October 8, 2026; _rome-shaft.ts has why). Between the lines the page gives (uFarY) WORLD
//           leaves its canvas clear of the far view and FAR paints it: the same functions, light, finish and dither,
//           so the two canvases together are the picture WORLD alone gives with uFarY empty (?far=script).
//
// Nothing here reads the clock except the cloud's drift and the light's slow breathing, and both are held still
// where the page says so (uStill). The camera's height comes from uView alone.

import { FOCAL_PX, PX_PER_M, WALL_M } from './_elevator';
import { DEEP, HAZE, SAGE, STRAW, type RGB } from './_palms-fronds';
import { CORNICE_OUT, DRUM, FAR_ARM, ORDER, RADIUS, RIVER_COURSE, ROWS, TAPER } from './_rome-data';
import { LIP, MIST, MIST_LIFT } from './_join';

export const MAX_PHOTOS = 16;
export const SAINT_CELLS = 3;

const f = (x: number): string => {
  const s = x.toFixed(4);
  return s.includes('.') ? s : `${s}.0`;
};

// ---- the order's levels, metres above the stylobate
const R1 = ROWS[0].dia / 2;
const RU = R1 * TAPER;
const Y_PLINTH = ORDER.plinth;
const Y_TORUS = Y_PLINTH + ORDER.torus;
const Y_FILLET = Y_TORUS + ORDER.fillet;
const Y_SHAFT0 = Y_FILLET + ORDER.apophyge;
const Y_COL = ORDER.column;
const Y_ABACUS = Y_COL - ORDER.abacus;
const Y_ECHINUS = Y_ABACUS - ORDER.echinus;
const Y_ANNULET = Y_ECHINUS - ORDER.annulets;
const Y_NECK = Y_ANNULET - ORDER.necking;
const Y_SHAFT1 = Y_NECK - ORDER.astragal;
const Y_ARCH = Y_COL + ORDER.architrave;
const Y_FRIEZE = Y_ARCH + ORDER.frieze;
const Y_CORNICE = Y_FRIEZE + ORDER.cornice;
const Y_BPLINTH = Y_CORNICE + ORDER.balPlinth;
const Y_RAIL1 = Y_CORNICE + ORDER.balustrade;
const Y_RAIL0 = Y_RAIL1 - ORDER.balRail;
const Y_FEET = Y_RAIL1 + ORDER.statuePlinth;
const Y_HEAD = Y_FEET + ORDER.statue;
const Y_PAVE = -ORDER.steps * ORDER.stepRise;

// ---- depths, metres behind the wall plane (the plane the near shafts' fronts touch)
/** the face of the architrave and frieze: the upper shaft's own front */
const ZF = R1 - RU;
/** the steps' top riser, in front of the plinths */
const ZS = -0.37;
const HP = 1.377 * R1; // a plinth's half side
const HA = 1.12 * R1; // an abacus's half side
const zRow = ROWS.map((r) => R1 + r.z);
const rRow = ROWS.map((r) => r.dia / 2);
const Z_OUT = zRow[3] + rRow[3] + 0.5;
const Z_FAR = zRow[3] + 15;
const Y_CEIL = Y_ARCH + 0.75;
/** the back of the balustrade's rail and of its pedestals, behind the wall plane: what hides the fronds' feet */
export const Z_RAIL_BACK = ZF + 0.56;
export const Z_RAIL_FRONT = ZF - 0.06;
/** The stand's air (MASS_FS: the fronds' depth behind the rail) is whole from this far under the head's 'dense' line,
 *  true-size px: frondEdge's line 120 px under it, the air 12 px inside that, its wander of 70 px at the most, and a
 *  pixel's edge. From there down to the rail no sky is seen. (The cover's air is whole to past the head's 'cd'.) */
export const STAND_WHOLE = 204;
/** the far arm: from the wall plane to its first row's axis at the arm's middle (through the near arm, across the
 *  square); the centre of its circle; half its angle */
const FAR_APEX = zRow[3] + rRow[3] + FAR_ARM.across + R1;
const FAR_HALF = FAR_ARM.inner / 2 / RADIUS;
/** THE FAR ARM'S VIEW (October 9, 2026, after Jack: a closed ring, the Vatican all round the viewer). We stand in the square on the arm's own axis, FAR_VIEW_DIST from its first row at its middle (the
 *  obelisk is 120 m from it: we are nearer, between the obelisk and the fountain), inside the arm's circle, and
 *  look square at its middle through a wide lens (FAR_VIEW_LENS times the wall's at a window 2000 px wide). So the
 *  arm's middle stands on the window's centre line and the arm comes round toward us both ways, larger as it comes,
 *  and leaves by the window's two edges: its ends (71 degrees of its circle each way) stand outside any window,
 *  since the lens is in proportion to the window's width.
 *  (It was seen whole from outside the near arm, 34 m aside of the axis, through a long lens: its two ends stood free
 *  in the window, the left one cut blunt, and its middle right of the window's.) */
const FAR_VIEW_LENS = 0.81;
/** ?arm=new (October 16, 2026, for Jack's eye: the room is one he approved, so without the switch the arm is as it
 *  was, to the pixel). The far arm brought toward his frame rome-first-20250413-009 at the distance it stands: the
 *  travertine cooler and brighter (his frame: 223,218,211 lit; it was drawn about 205,196,187), the colonnade's
 *  bays dark down to the crowd as in the frame (they went pale toward their foot, 189 against about 130), the
 *  architrave's two fasciae and the cornice's shadow on the frieze drawn as the lines that read at 100 m, the
 *  columns rounder in the light, and the trees over its middle green and leafy, not grey round crowns (185,190,187
 *  against his 107,115,65). Place, size and the crest's place are as they were. Nothing of it is per frame: the arm
 *  is painted once into its texture. */
const ARM_NEW = typeof location !== 'undefined' && new URLSearchParams(location.search).get('arm') === 'new';
const FAR_VIEW_DIST = 100;
/** The sky's horizon under the window's middle (farView). */
const FAR_VIEW_DROP = 0.14;
/** The arm's left limit, radians from its middle: its right's. */
const FAR_LEFT = FAR_HALF;
/** The arm's stylobate on the page: this far from the stand's highest tips toward its dense top (_rome-head.ts). */
export const FAR_FOOT = 0.88;
/** How far over and under its horizon the arm's picture is painted, as a ray's slope (the saints of the arm where it
 *  leaves the window, and the hill; the crowd's last thinning under the steps). */
const FAR_UP = 0.36;
const FAR_DOWN = 0.14;
const FAR_EYE = 3.0;
/** The rows of the page the far arm's picture stands in, document px: [top, bottom]. `foot`: its stylobate at its
 *  middle (headLayout's tips and dense, FAR_FOOT); W: the window's width. As farArmAt has it. */
export function farArmBand(W: number, foot: number): [number, number] {
  const fl = (FOCAL_PX * FAR_VIEW_LENS * W) / 2000;
  const hor = foot - (FAR_EYE * fl) / FAR_VIEW_DIST;
  return [hor - FAR_UP * fl, hor + FAR_DOWN * fl];
}
const ramp = (r: RGB[]) => r.map((c) => `vec3(${f(c[0] / 255)}, ${f(c[1] / 255)}, ${f(c[2] / 255)})`).join(', ');

// ---- the profile: the colonnade cut across and swept along. Segments z0, y0, z1, y1 (z behind the wall plane),
// a material and how round the face is (0 flat; else the normal turns that many radians from the segment's first end to
// its last: read from a face's foot up, negative is a round moulding, positive a hollow)
type Seg = [number, number, number, number, number, number];
const M = { ENT: 3, DENTIL: 4, SOFFIT: 5, TOP: 6, BAL: 7, STEP: 10, COPING: 11, RIVER: 12, FLOOR: 13, CEIL: 14, OUT: 15, FAR: 16 } as const;

const FOOT: Seg[] = [
  [0, -200, 0, Y_PAVE - 0.38, M.RIVER, 0],
  [0, Y_PAVE - 0.38, -0.4, Y_PAVE - 0.26, M.COPING, 0.9], // the coping's underside, hollowed
  [-0.4, Y_PAVE - 0.26, -0.46, Y_PAVE - 0.2, M.COPING, -0.7],
  [-0.46, Y_PAVE - 0.2, -0.46, Y_PAVE - 0.05, M.COPING, 0],
  [-0.46, Y_PAVE - 0.05, -0.43, Y_PAVE, M.COPING, -0.9], // its nose, worn round
  [-0.43, Y_PAVE, -0.43, Y_PAVE + ORDER.stepRise, M.STEP, 0],
  [-0.43, Y_PAVE + ORDER.stepRise, -0.4, Y_PAVE + ORDER.stepRise, M.STEP, 0],
  [-0.4, Y_PAVE + ORDER.stepRise, -0.4, Y_PAVE + 2 * ORDER.stepRise, M.STEP, 0],
  [-0.4, Y_PAVE + 2 * ORDER.stepRise, ZS, Y_PAVE + 2 * ORDER.stepRise, M.STEP, 0],
  [ZS, Y_PAVE + 2 * ORDER.stepRise, ZS, 0, M.STEP, 0],
];
const yf = Y_FRIEZE;
const ENT: Seg[] = [
  [ZF + 2 * RU, Y_COL, ZF, Y_COL, M.SOFFIT, 0], // the architrave's underside between the columns
  [ZF, Y_COL, ZF, Y_COL + 0.4, M.ENT, 0],
  [ZF, Y_COL + 0.4, ZF - 0.03, Y_COL + 0.4, M.ENT, 0],
  [ZF - 0.03, Y_COL + 0.4, ZF - 0.03, Y_COL + 0.8, M.ENT, 0],
  [ZF - 0.03, Y_COL + 0.8, ZF - 0.09, Y_COL + 0.85, M.ENT, -0.8],
  [ZF - 0.09, Y_COL + 0.85, ZF - 0.09, Y_ARCH, M.ENT, 0],
  [ZF - 0.09, Y_ARCH, ZF, Y_ARCH, M.TOP, 0],
  [ZF, Y_ARCH, ZF, yf, M.ENT, 0], // the frieze, plain
  [ZF, yf, ZF - 0.1, yf + 0.12, M.ENT, -0.9], // the bed mould
  [ZF - 0.1, yf + 0.12, ZF - 0.22, yf + 0.12, M.DENTIL, 0], // the dentils' undersides
  [ZF - 0.22, yf + 0.12, ZF - 0.22, yf + 0.34, M.DENTIL, 0], // and their faces
  [ZF - 0.22, yf + 0.34, ZF - 0.34, yf + 0.46, M.ENT, -0.9],
  [ZF - 0.34, yf + 0.46, ZF - (CORNICE_OUT - 0.14), yf + 0.44, M.SOFFIT, 0], // the corona's soffit
  [ZF - (CORNICE_OUT - 0.14), yf + 0.44, ZF - (CORNICE_OUT - 0.14), yf + 0.74, M.ENT, 0],
  [ZF - (CORNICE_OUT - 0.14), yf + 0.74, ZF - (CORNICE_OUT - 0.1), yf + 0.78, M.ENT, -0.6],
  [ZF - (CORNICE_OUT - 0.1), yf + 0.78, ZF - (CORNICE_OUT - 0.01), yf + 0.98, M.ENT, 1.1], // the cyma
  [ZF - (CORNICE_OUT - 0.01), yf + 0.98, ZF - CORNICE_OUT, yf + 1.02, M.ENT, -0.6],
  [ZF - CORNICE_OUT, yf + 1.02, ZF - CORNICE_OUT, Y_CORNICE, M.ENT, 0],
  [ZF - CORNICE_OUT, Y_CORNICE, ZF - 0.02, Y_CORNICE + 0.06, M.TOP, 0], // the cornice's top, weathered
  [ZF - 0.02, Y_CORNICE + 0.06, ZF - 0.02, Y_BPLINTH - 0.07, M.BAL, 0], // the balustrade's plinth
  [ZF - 0.02, Y_BPLINTH - 0.07, ZF - 0.06, Y_BPLINTH - 0.04, M.BAL, -0.7],
  [ZF - 0.06, Y_BPLINTH - 0.04, ZF - 0.06, Y_BPLINTH, M.BAL, 0],
  [ZF - 0.06, Y_BPLINTH, ZF + 0.48, Y_BPLINTH, M.TOP, 0],
];
const RAIL: Seg[] = [
  [ZF + 0.46, Y_RAIL0, ZF - 0.04, Y_RAIL0, M.SOFFIT, 0],
  [ZF - 0.04, Y_RAIL0, ZF - 0.04, Y_RAIL0 + 0.26, M.BAL, 0],
  [ZF - 0.04, Y_RAIL0 + 0.26, ZF - 0.1, Y_RAIL0 + 0.32, M.BAL, -0.8],
  [ZF - 0.1, Y_RAIL0 + 0.32, ZF - 0.1, Y_RAIL1 - 0.03, M.BAL, 0],
  [ZF - 0.1, Y_RAIL1 - 0.03, ZF - 0.06, Y_RAIL1, M.BAL, -0.9],
  [ZF - 0.06, Y_RAIL1, ZF + 0.52, Y_RAIL1, M.TOP, 0],
];
const u2 = (i: number) => RU * (rRow[i] / R1);
const vaultZ0 = zRow[1] + u2(1);
const vaultZ1 = zRow[2] - u2(2);
const vaultR = (vaultZ1 - vaultZ0) / 2;
const vaultC = (vaultZ0 + vaultZ1) / 2;
const VAULT: Seg[] = [];
const VN = 10;
for (let i = 0; i < VN; i++) {
  const a0 = Math.PI * (1 - i / VN);
  const a1 = Math.PI * (1 - (i + 1) / VN);
  VAULT.push([vaultC + vaultR * Math.cos(a0), Y_ARCH + vaultR * Math.sin(a0), vaultC + vaultR * Math.cos(a1), Y_ARCH + vaultR * Math.sin(a1), M.CEIL, -Math.PI / VN]);
}
const SECTION: Seg[] = [
  [ZS, 0, Z_OUT, 0, M.FLOOR, 0],
  [Z_OUT, Y_PAVE, Z_FAR, Y_PAVE, M.OUT, 0],
  [Z_FAR, Y_PAVE, Z_FAR, 200, M.FAR, 0],
  [zRow[0] + RU, Y_CEIL, zRow[1] - u2(1), Y_CEIL, M.CEIL, 0], // the inner aisle's ceiling
  [zRow[1] - u2(1), Y_CEIL, zRow[1] - u2(1), Y_COL, M.CEIL, 0], // the second row's beam, its face
  [zRow[1] - u2(1), Y_COL, zRow[1] + u2(1), Y_COL, M.CEIL, 0], // and its underside
  ...VAULT,
  [zRow[2] - u2(2), Y_ARCH, zRow[2] - u2(2), Y_COL, M.CEIL, 0],
  [zRow[2] - u2(2), Y_COL, zRow[2] + u2(2), Y_COL, M.CEIL, 0],
  [zRow[2] + u2(2), Y_CEIL, zRow[3] - u2(3), Y_CEIL, M.CEIL, 0], // the outer aisle's ceiling
  [zRow[3] - u2(3), Y_CEIL, zRow[3] - u2(3), Y_COL, M.CEIL, 0],
  [zRow[3] - u2(3), Y_COL, zRow[3] + u2(3), Y_COL, M.CEIL, 0],
  [zRow[3] + u2(3), Y_COL, zRow[3] + u2(3), 200, M.FAR, 0], // over the outer row: the outer entablature's back, in the far light
];
const ALL: Seg[] = [...FOOT, ...ENT, ...RAIL, ...SECTION];
const I_FOOT = [0, FOOT.length];
const I_ENT = [I_FOOT[1], I_FOOT[1] + ENT.length];
const I_RAIL = [I_ENT[1], I_ENT[1] + RAIL.length];
const I_SECTION = [I_RAIL[1], I_RAIL[1] + SECTION.length];
/** each segment's distance along its own run of the profile, so a face's stone runs on round a moulding */
const along: number[] = [];
{
  let s = 0;
  ALL.forEach((g, i) => {
    if (i === I_ENT[0] || i === I_RAIL[0] || i === I_SECTION[0]) s = 0;
    along.push(s);
    s += Math.hypot(g[2] - g[0], g[3] - g[1]);
  });
}
const PROFILE = /* glsl */ `
const int NSEG = ${ALL.length};
const vec4 PF[NSEG] = vec4[NSEG](${ALL.map((g) => `vec4(${f(g[0])}, ${f(g[1])}, ${f(g[2])}, ${f(g[3])})`).join(',\n  ')});
const vec3 PA[NSEG] = vec3[NSEG](${ALL.map((g, i) => `vec3(${f(g[4])}, ${f(g[5])}, ${f(along[i])})`).join(', ')});
`;

/** The levels the page's module needs too (metres above the stylobate). */
export const LEVELS = { pave: Y_PAVE, coping: Y_PAVE - 0.38, column: Y_COL, shaft0: Y_SHAFT0, shaft1: Y_SHAFT1, architrave: Y_ARCH, frieze: Y_FRIEZE, cornice: Y_CORNICE, rail: Y_RAIL1, feet: Y_FEET, head: Y_HEAD, r1: R1 } as const;

export const QUAD_VS = /* glsl */ `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}`;

const NOISE = /* glsl */ `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float n1(float x) {
  float i = floor(x);
  float t = x - i;
  t = t * t * (3.0 - 2.0 * t);
  return mix(hash11(i), hash11(i + 1.0), t);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), t.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + 1.0), t.x), t.y);
}
float fbm3(vec2 p) {
  return 0.55 * vnoise(p) + 0.29 * vnoise(p * 2.03 + 17.1) + 0.16 * vnoise(p * 4.11 + 5.3);
}
`;

export const DETAIL_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
// value noise that repeats every 'per' cells both ways
float pn(vec2 p, vec2 per) {
  vec2 i = floor(p);
  vec2 t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  vec2 i1 = mod(i + 1.0, per);
  i = mod(i, per);
  return mix(mix(hash12(i), hash12(vec2(i1.x, i.y)), t.x), mix(hash12(vec2(i.x, i1.y)), hash12(i1), t.x), t.y);
}
float pf(vec2 p, vec2 per, int n) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= n) break;
    s += a * pn(p * per + float(i) * 13.7, per);
    w += a;
    per *= 2.0; a *= 0.5;
  }
  return s / w;
}
// travertine's pits: small hollows strung along the bedding in rows, thick in one bed and sparse in the next.
// rows: how many rows to the tile; cells: how many places for a pit along a row
float pits(vec2 p, float rows, float cells, float seed) {
  // the rows waver a little
  float y = p.y * rows + 0.55 * (pn(p * vec2(5.0, 3.0) + seed, vec2(5.0, 3.0)) - 0.5) + 0.25 * (pn(p * vec2(23.0, 7.0) + seed, vec2(23.0, 7.0)) - 0.5);
  float v = 0.0;
  for (int dr = -1; dr <= 1; dr++) {
    float row = floor(y) + float(dr);
    float rw = mod(row, rows);
    float fy = y - row - 0.5;
    // how open this row is: by its bed (a slow periodic change down the tile), and by itself
    float bedOpen = pn(vec2(seed, rw / rows * 7.0), vec2(1.0, 7.0));
    float dens = clamp(2.3 * bedOpen - 0.55 + 0.55 * (hash12(vec2(rw, seed + 3.0)) - 0.5), 0.14, 0.92);
    float x = p.x * cells + hash12(vec2(rw, seed)) * 11.0;
    for (int dc = -1; dc <= 1; dc++) {
      float cell = floor(x) + float(dc);
      vec2 cid = vec2(mod(cell, cells), rw + seed * 17.0);
      float hsh = hash12(cid);
      if (hsh > dens) continue;
      float cxp = cell + 0.2 + 0.6 * hash12(cid + 1.3);
      float w = 0.07 + 0.36 * hash12(cid + 2.7) * hash12(cid + 8.1);
      float hy = 0.07 + 0.11 * hash12(cid + 4.1);
      float oy = (hash12(cid + 5.9) - 0.5) * 0.3;
      vec2 d = vec2((x - cxp) / w, (fy - oy) / hy);
      // ragged
      float rag = 0.75 + 0.5 * pn(p * 300.0 + seed, vec2(300.0));
      v = max(v, (1.0 - smoothstep(0.55, 1.0, length(d) * rag)) * (0.55 + 0.45 * hash12(cid + 6.3)));
    }
  }
  return v;
}
void main() {
  vec2 p = vUv;
  // r: grain. g: the pits, in rows about 14 texels apart, and a few larger hollows. b: mottling. a: stray pores
  float r = 0.6 * pf(p, vec2(96.0), 3) + 0.4 * pf(p + 0.37, vec2(310.0), 2);
  float g = max(pits(p, 72.0, 64.0, 0.0), 0.9 * pits(p + 0.31, 36.0, 14.0, 5.0) * smoothstep(0.56, 0.7, pf(p + 0.11, vec2(4.0, 6.0), 2)));
  float b = pf(p + 0.23, vec2(7.0), 4);
  float a = smoothstep(0.82, 0.9, pf(p + 0.61, vec2(230.0), 1) * 0.7 + pf(p + 0.19, vec2(410.0), 1) * 0.3);
  o = vec4(r, clamp(g, 0.0, 1.0), b, a);
}`;

/**
 * The fronds' depth as a pass of its own (MASS): the far fronds, the farthest ones along the mass's edges and the air
 * inside it, for rows of the page. What it gives for a place on the page depends on nothing but the page as laid
 * out (not on the scroll, not on the clock), so _rome-shaft.ts shades each row once as it comes into the band, keeps
 * the rows in a ring the height of the canvas, and WORLD reads them back: at Jack's window a frame of scrolling
 * shades some twenty-five rows of it and not eleven million pixels.
 */
const FROND_GLSL = /* glsl */ `
const vec3 SAGE[5] = vec3[5](${ramp(SAGE)});
const vec3 DEEP[5] = vec3[5](${ramp(DEEP)});
const vec3 STRAW[5] = vec3[5](${ramp(STRAW)});
const vec3 HAZE_C = vec3(${f(HAZE[0] / 255)}, ${f(HAZE[1] / 255)}, ${f(HAZE[2] / 255)});
// A far frond, made as the drawn ones are (_palms-fronds.ts palm()): a rachis, and leaflets leaving it steeply low
// down and closing toward its tip, longest below the middle, no two at quite the same angle; each leaflet a folded
// strap that droops a little, the half turned up to the sky the paler, a pale line along its fold. p: px from its
// base; ax: along it; L: its length, px; h: its own four numbers; aa: a device pixel, px. Returns its cover; tone:
// 0 to 4 on its ramp, 5 its rachis, 6 a fold's line.
float frondAt(vec2 p, vec2 ax, float L, vec4 h, float aa, out float tone) {
  tone = 2.0;
  float s = dot(p, ax) / L;
  if (s < 0.0 || s > 1.2) return 0.0;
  vec2 px = vec2(-ax.y, ax.x);
  float d = dot(p, px) - (h.x - 0.5) * 0.2 * L * s * s;      // its own arch
  float ad = abs(d);
  if (ad > 0.33 * L) return 0.0;
  float sd = d < 0.0 ? -1.0 : 1.0;
  // (leaflets from its very foot, and its rachis drawn out to nothing there: a far frond shows no stalk and no cut end)
  const float U0 = 0.04, N = 26.0;
  float open = 0.46 + 0.36 * h.y;
  float cov = 0.0;
  float v = clamp((s - U0) / (1.0 - U0), 0.0, 1.0);
  float al = mix(open, 0.13, pow(v, 1.25));
  // the leaflet whose root would be under this point if all left at this angle; it and its two neighbours are tried
  float s0 = s - ad / (tan(al) * L);
  float off = sd > 0.0 ? 0.5 : 0.0;
  float j0 = floor((s0 - U0) / (1.0 - U0) * N - off);
  for (int dj = -1; dj <= 1; dj++) {
    float j = j0 + float(dj);
    float vj = (j + 0.5 + off) / N;
    if (vj <= 0.0 || vj >= 1.0) continue;
    vec2 hv = vec2(j * 2.0 + sd, h.z * 613.0);
    float hj = hash12(hv), hk = hash12(hv + 7.7);
    float alj = mix(open, 0.13, pow(vj, 1.25)) * (0.84 + 0.32 * hj);
    float len = (0.27 + 0.09 * h.w) * L * (0.5 + 0.5 * sin(1.5708 * min(1.0, vj / 0.42))) * (1.0 - 0.62 * pow(vj, 2.3)) * (0.82 + 0.3 * hk);
    float rs = (s - U0 - vj * (1.0 - U0)) * L;                // from its root, along the rachis
    float ca = cos(alj), sa = sin(alj);
    float along = rs * ca + ad * sa;
    float tl = along / max(len, 1.0);
    if (tl <= 0.0 || tl >= 1.0) continue;
    float across = rs * sa - ad * ca - (hk - 0.35) * 0.16 * len * tl * tl;     // (its droop)
    float w = max(1.0, 0.0115 * L * (1.0 - 0.3 * vj) * (0.8 + 0.4 * hj));
    float hw = 2.0 * w * tl * (1.0 - tl);
    float cv = clamp((hw - abs(across)) / aa + 0.5, 0.0, 1.0);
    if (cv > cov) {
      cov = cv;
      // which half faces the sky: the blade's own normal, tipward, by how far it points up the page
      vec2 nb = ax * sa - px * sd * ca;
      float up = -nb.y * (across > 0.0 ? 1.0 : -1.0);
      tone = clamp(floor(2.7 + (hj - 0.5) * 1.1 + up * 1.4 - (up < 0.0 ? 0.3 : 0.0)), 0.0, 4.0);
      if (abs(across) < 0.5 * aa && hw > 1.8 * aa) tone = 6.0;
    }
  }
  float wr = max(0.7, 0.0055 * L * (1.0 - 0.82 * s)) * smoothstep(0.0, 0.14, s);
  float rc = clamp((wr - ad) / aa + 0.5, 0.0, 1.0) * step(s, 1.0) * smoothstep(0.0, 0.05, s);
  if (rc > cov) tone = 5.0;
  return max(cov, rc);
}
// its ink: fam picks the ramp (the grey-green, the deep green, a bleached palm's straw), taken hz of the way to the air
vec3 frondInk(float fam, float tone, float hz) {
  int i = int(clamp(tone, 0.0, 4.0));
  vec3 c = fam < 0.5 ? SAGE[i] : fam < 0.86 ? DEEP[i] : STRAW[i];
  if (tone > 5.5) c = mix(fam < 0.5 ? SAGE[4] : fam < 0.86 ? DEEP[4] : STRAW[4], vec3(0.925, 0.933, 0.808), 0.45);
  else if (tone > 4.5) c = fam < 0.86 ? vec3(0.7, 0.71, 0.52) : vec3(0.86, 0.76, 0.47);
  return toLin(mix(c, HAZE_C, hz));
}
// A layer of them on a scattered grid that rides the page. q: px on the page from the layer's own origin; cell: the
// grid; lenK: a frond's length in grid heights (least, most); hang: 0 they stand (tips up the page), 1 they hang;
// lim: bases from x to y (a frond is whole or absent), fewer over z px at the first end and w px at the last; hz: how
// far their colours are taken toward the air; deep: how far into the mass's own shade (0 none); flat_: one ink for
// all of it (a: how much). Front to back in one order for every pixel. Premultiplied.
vec4 frondLayer(vec2 q, vec2 cell, vec2 lenK, float hang, vec4 lim, float seed, float hz, float deep, vec4 flat_, float aa, float t) {
  vec4 acc = vec4(0.0);
  vec2 g = q / cell;
  float ix = floor(g.x), iy = floor(g.y);
  float dirY = hang > 0.5 ? 1.0 : -1.0;
  for (int r = 0; r < 3; r++) {
    float cy = iy - dirY * float(r);
    float by0 = (cy + 0.1) * cell.y, by1 = (cy + 0.9) * cell.y;
    if (by1 < lim.x || by0 > lim.y) continue;
    for (int c = -1; c <= 1; c++) {
      float cx = ix + float(c);
      vec2 id = vec2(cx, cy) + seed;
      vec4 h = vec4(hash12(id), hash12(id + 17.3), hash12(id + 41.7), hash12(id + 73.1));
      vec2 base = (vec2(cx, cy) + 0.5 + (h.zw - 0.5) * vec2(0.6, 0.8)) * cell;
      float keep = smoothstep(lim.x, lim.x + lim.z, base.y) * (1.0 - smoothstep(lim.y - lim.w, lim.y, base.y));
      if (hash12(id + 5.9) >= keep) continue;
      float L = mix(lenK.x, lenK.y, h.x) * cell.y;
      // it leans as it was set (t is nothing now: the far fronds are still, so a row of them can be kept)
      float lean = (h.y - 0.5) * 0.4 + 0.03 * sin(t * (0.55 + 0.5 * h.z) + h.w * 6.28) + 0.012 * sin(t * 1.9 + h.x * 6.28);
      vec2 ax = vec2(sin(lean), dirY * cos(lean));
      float tone;
      float cov = frondAt(q - base, ax, L, h.wzyx, aa, tone);
      if (cov <= 0.0) continue;
      // (in one ink: each frond a little its own tone, its blades' two halves just told apart)
      vec3 ink = flat_.a > 0.5 ? flat_.rgb * (0.9 + 0.2 * h.x) * (1.0 + 0.045 * (min(tone, 4.0) - 2.0)) : frondInk(h.w, tone, hz) * (1.0 - deep * (0.5 - 0.06 * tone));
      acc += (1.0 - acc.a) * vec4(ink * cov, cov);
      if (acc.a > 0.995) return acc;
    }
  }
  return acc;
}
// A mass of them, as deep as the eye goes. Two layers of far fronds through all of it (frondDeep). Behind them the
// air inside the mass, pale with the overcast's light as the air behind the old landing's fronds was (shadeInk):
// it has no edge of its own: where the mass begins and ends, two more layers stand in front of its line, paler,
// smaller fronds and then the farthest ones in that air's own ink, so that what is seen of its edge is their tips
// (frondEdge). q in true-size px from the mass's origin; lim as frondLayer's; inRail: 1 under the rail's lines, where
// everything is drawn paler still for their ink; foot: 1 at the stand's feet behind the rail, where the mass is in
// its own deep shade.
vec3 shadeInk(vec2 q, float inRail, float foot, float seed) {
  vec3 c = mix(vec3(0.2, 0.25, 0.185), vec3(0.33, 0.39, 0.31), inRail) * (0.86 + 0.28 * fbm3(q * vec2(0.011, 0.005) + seed));
  return mix(c, vec3(0.024, 0.034, 0.021), foot);
}
vec4 frondDeep(vec2 q, float hang, vec4 lim, float inRail, float aa, float t, float seed) {
  vec4 a = frondLayer(q, vec2(410.0, 470.0), vec2(1.15, 1.72), hang, lim, seed, mix(0.3, 0.56, inRail), 0.0, vec4(0.0), aa, t);
  if (a.a < 0.995) {
    // (the smaller ones behind are shorter: they may stand nearer the mass's own edge)
    vec4 lim2 = lim + (hang > 0.5 ? vec4(0.0, 245.0, 0.0, 0.0) : vec4(-245.0, 0.0, 0.0, 0.0));
    a += (1.0 - a.a) * frondLayer(q + vec2(137.0, 0.0), vec2(290.0, 330.0), vec2(1.2, 1.7), hang, lim2, seed + 50.0, mix(0.5, 0.66, inRail), 0.0, vec4(0.0), aa, t);
  }
  return a;
}
// The mass's edge at 'line' (its air is whole from there on, in the direction the fronds' feet are: down the page
// where they stand, up it where they hang), and that air. The air has no edge of its own that is seen: its line
// wanders, and all along it stand the ends of the leaflets that fill it, close as a comb, no two alike (each a
// tapered blade in the air's own ink, a little its own tone); out from those, three thin layers of the farthest
// fronds in the same ink.
vec4 frondEdge(vec2 q, float hang, float line, float inRail, float foot, float aa, float t, float seed, float airSeed) {
  float dirY = hang > 0.5 ? -1.0 : 1.0;
  float into = (q.y - line) * dirY;                 // px into the mass from its line
  vec3 ink = shadeInk(q, inRail, foot, airSeed);
  vec4 a = vec4(0.0);
  if (into > -245.0 && into < 420.0) {
    // (their feet are inside the air, a hand under its line at the least; their tips reach 240 px out of it at the most)
    vec4 lim = hang > 0.5 ? vec4(line - 400.0, line - 125.0, 150.0, 1.0) : vec4(line + 125.0, line + 400.0, 1.0, 150.0);
    vec4 fl = vec4(ink, 1.0);
    a = frondLayer(q + vec2(311.0, 0.0), vec2(150.0, 190.0), vec2(0.95, 1.5), hang, lim, seed + 130.0, 0.0, 0.0, fl, aa, t);
    if (a.a < 0.995) a += (1.0 - a.a) * frondLayer(q + vec2(53.0, 0.0), vec2(170.0, 160.0), vec2(1.1, 1.75), hang, lim, seed + 90.0, 0.0, 0.0, fl * vec4(vec3(0.94), 1.0), aa, t);
    if (a.a < 0.995) a += (1.0 - a.a) * frondLayer(q + vec2(190.0, 0.0), vec2(135.0, 210.0), vec2(0.85, 1.35), hang, lim, seed + 170.0, 0.0, 0.0, fl * vec4(vec3(1.06), 1.0), aa, t);
  }
  if (a.a < 0.995) {
    // the air itself: e px inside its own wandering line; out of it, the comb of leaflets' ends
    float e = into - 12.0 - 70.0 * fbm3(vec2(q.x * 0.006, seed + 3.0));
    float k = clamp(e / (1.5 * aa) + 0.5, 0.0, 1.0);
    vec3 c = ink;
    if (k < 1.0 && e > -215.0) {
      float v = -e;                                 // px out from the line
      const float CW = 10.0;
      float i0 = floor(q.x / CW);
      float best = 0.0, tn = 1.0;
      for (int j = -6; j <= 6; j++) {
        float id = i0 + float(j);
        vec2 hid = vec2(id, seed * 7.0 + (hang > 0.5 ? 31.0 : 0.0));
        float h1 = hash12(hid), h2 = hash12(hid + 3.3), h3 = hash12(hid + 9.1);
        float H = 34.0 + 176.0 * h1 * h1;           // a blade's length out of the line
        if (v > H) continue;
        float lean = (h2 - 0.5) * 0.62 + 0.05 * sin(t * (0.7 + h3) + h1 * 6.28);
        float cx = (id + 0.5 + (h3 - 0.5) * 0.9) * CW + v * tan(lean) + (h2 - 0.5) * 0.0016 * v * v;
        float w = (2.2 + 4.2 * h3) * (1.0 - v / H) * (0.55 + 0.45 * min(1.0, v / 14.0 + 0.4));
        float cv = clamp((w - abs(q.x - cx)) / aa + 0.5, 0.0, 1.0);
        if (cv > best) { best = cv; tn = (0.88 + 0.26 * h1) * (q.x > cx ? 1.05 : 0.95); }
      }
      if (best > k) { c = ink * tn; k = best; }
    }
    a += (1.0 - a.a) * vec4(c * k, k);
  }
  return a;
}

`;

export const MASS_FS = /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
uniform vec4 uGeo;      // the window's width (css px); device px per css px; the elevation's scale; the right edge of the rail's text (css px; 0: no rail)
uniform vec4 uCov;      // as WORLD's
uniform vec4 uHead;     // as WORLD's
uniform vec2 uRow;      // the page's row (device px) that this draw's first framebuffer row holds; that framebuffer row
${NOISE}
vec3 toLin(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
${FROND_GLSL}
void main() {
  float docY = (uRow.x + gl_FragCoord.y - uRow.y) / uGeo.y;      // (gl_FragCoord is at the pixel's middle)
  float px = gl_FragCoord.x / uGeo.y;
  float s = uGeo.z;
  const float tt = 0.0;
  float inR = uGeo.w > 0.0 ? 1.0 - smoothstep(uGeo.w + 30.0, uGeo.w + 250.0, px) : 0.0;
  float aa = 1.0 / (uGeo.y * s);
  float qx = (px - 0.5 * uGeo.x) / s;
  vec4 fd = vec4(0.0);
  // the stand that rises from behind the rail: dense to uHead.z, its far tips thinning over that
  float yr = (docY - uHead.y) / s;               // px under the rail's top (over it: negative)
  float dn = (uHead.y - uHead.z) / s;
  if (yr > -(dn + 560.0)) {
    vec2 q = vec2(qx, yr);
    fd = frondDeep(q, 0.0, vec4(-(dn - 300.0), 150.0, 520.0, 1.0), inR, aa, tt, 3.0);
    // (at their feet, behind and between the balusters, the mass's own deep shade)
    float foot = smoothstep(-260.0, -10.0, yr) * (1.0 - 0.75 * inR);
    if (fd.a < 0.995) fd += (1.0 - fd.a) * frondEdge(q, 0.0, -(dn - 120.0), inR, foot, aa, tt, 3.0, 3.0);
  }
  // the cover out of Jerusalem, where it is the fronds: standing in its upper half, hanging in its lower, so that
  // its first tips stand in front of the stone and its last blades hang on the sky, and no stalk shows
  if (uHead.x > 0.5 && docY < uCov.w + 6.0) {
    // (its far fronds at the elevation's size, or smaller where the page has less room for its head and foot)
    float sc = min(s, min((uCov.y - uCov.x) / 516.0, (uCov.w - uCov.z) / 480.0));
    float ac = 1.0 / (uGeo.y * sc);
    float yc = (docY - uCov.y) / sc;             // px under the line the cover is whole from
    float len = (uCov.z - uCov.y) / sc, fr = (uCov.y - uCov.x) / sc, ft = (uCov.w - uCov.y) / sc;
    vec2 q = vec2((px - 0.5 * uGeo.x) / sc + 613.0, yc);
    if (yc < 0.5 * len + 160.0) fd = frondDeep(q, 0.0, vec4(-fr + 820.0, 0.5 * len + 160.0, 260.0, 320.0), inR, ac, tt, 11.0);
    if (fd.a < 0.995 && yc > 0.5 * len - 160.0) fd += (1.0 - fd.a) * frondDeep(q, 1.0, vec4(0.5 * len - 160.0, ft - 820.0, 320.0, 260.0), inR, ac, tt, 23.0);
    // the air is whole from the line the cover is whole from to the line it is whole to: its two edges
    if (fd.a < 0.995) fd += (1.0 - fd.a) * (yc < 0.5 * len ? frondEdge(q, 0.0, -100.0, inR, 0.0, ac, tt, 11.0, 11.0) : frondEdge(q, 1.0, len + 100.0, inR, 0.0, ac, tt, 23.0, 11.0));
  }
  o = fd;
}`;

/** The colonnade's measures as the shaders have them, and the materials' numbers (WORLD and FAR). */
const CONSTS = /* glsl */ `
const bool ARM_NEW = ${ARM_NEW ? 'true' : 'false'};
const float FOCAL = ${f(FOCAL_PX)};
const float PXM = ${f(PX_PER_M)};
const float WALL = ${f(WALL_M)};
const float BIG = 1e6;
const float R1 = ${f(R1)};
const float TAPER = ${f(TAPER)};
const float SP = ${f(ROWS[0].centres)};
const float RAD = ${f(RADIUS)};
const float Y_PLINTH = ${f(Y_PLINTH)};
const float Y_TORUS = ${f(Y_TORUS)};
const float Y_FILLET = ${f(Y_FILLET)};
const float Y_SHAFT0 = ${f(Y_SHAFT0)};
const float Y_SHAFT1 = ${f(Y_SHAFT1)};
const float Y_NECK = ${f(Y_NECK)};
const float Y_ANNULET = ${f(Y_ANNULET)};
const float Y_ECHINUS = ${f(Y_ECHINUS)};
const float Y_ABACUS = ${f(Y_ABACUS)};
const float Y_COL = ${f(Y_COL)};
const float Y_ARCH = ${f(Y_ARCH)};
const float Y_FRIEZE = ${f(Y_FRIEZE)};
const float Y_CORNICE = ${f(Y_CORNICE)};
const float Y_BPLINTH = ${f(Y_BPLINTH)};
const float Y_RAIL0 = ${f(Y_RAIL0)};
const float Y_RAIL1 = ${f(Y_RAIL1)};
const float Y_FEET = ${f(Y_FEET)};
const float Y_HEAD = ${f(Y_HEAD)};
const float Y_PAVE = ${f(Y_PAVE)};
const float Y_CORONA = ${f(Y_FRIEZE + 0.44)};
const float ZF = ${f(ZF)};
const float ZS = ${f(ZS)};
const float HP = ${f(HP / R1)};   // a plinth's half side, in lower radii
const float HA = ${f(HA / R1)};
const vec4 ROWZ = vec4(${zRow.map(f).join(', ')});
const vec4 ROWR = vec4(${rRow.map(f).join(', ')});
const vec4 ROWRAD = vec4(${ROWS.map((r) => f(RADIUS + r.z)).join(', ')});
const float Z_OUT = ${f(Z_OUT)};
const float Z_FAR = ${f(Z_FAR)};
const float FAR_APEX = ${f(FAR_APEX)};
const float FAR_HALF = ${f(FAR_HALF)};
const float FAR_L = ${f(FAR_LEFT)};
const float FAR_FOOT = ${f(FAR_FOOT)};
const float FAR_D = ${f(FAR_VIEW_DIST)};
const float FAR_UP = ${f(FAR_UP)};
const float FAR_DOWN = ${f(FAR_DOWN)};
// the far arm's own lens (times the wall's, at a window 2000 px wide), its middle right of the window's (window
// widths), and its eye over the stylobate where the page's is at it (m): farView
const float FAR_LENS = ${f(FAR_VIEW_LENS)};
const float FAR_EYE = ${f(FAR_EYE)};
const float FAR_DROP = ${f(FAR_VIEW_DROP)};
const float BAY_A = ${f(ROWS[0].centres / RADIUS)};
const vec4 ROWDZ = vec4(${ROWS.map((r) => f(r.z)).join(', ')});
const float DRUM = ${f((DRUM[0] + DRUM[1]) / 2)};
const float COURSE = ${f(RIVER_COURSE)};
const float PED = 0.6;          // a pedestal's half width
const float BALN = 8.0;         // balusters between two pedestals

const float M_SHAFT = 1.0, M_BOX = 2.0, M_ENT = 3.0, M_DENTIL = 4.0, M_SOFFIT = 5.0, M_TOP = 6.0, M_BAL = 7.0, M_BALUSTER = 8.0,
  M_SAINT = 9.0, M_STEP = 10.0, M_COPING = 11.0, M_RIVER = 12.0, M_FLOOR = 13.0, M_CEIL = 14.0, M_OUT = 15.0, M_FAR = 16.0,
  M_ROOF = 17.0, M_FARBAL = 18.0, M_PED = 19.0;
`;

const COLOUR = /* glsl */ `
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 toLin(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}
// out: a ground's darks held above 'least' on a soft knee (0: as deep as the light makes them), a soft shoulder so the
// sky never clips, then sRGB
vec3 finish(vec3 col, float least) {
  if (least > 0.0) {
    float lc = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float lf = pow(pow(lc, 4.0) + pow(least, 4.0), 0.25);
    col *= lf / max(lc, 1e-4);
  }
  col = col / (1.0 + 0.12 * dot(col, vec3(0.3, 0.55, 0.15)) * dot(col, vec3(0.3, 0.55, 0.15)));
  return toSrgb(clamp(col, 0.0, 1.0));
}
`;

const BALUSTER = /* glsl */ `
// a baluster's radius (metres) at u, 0 at its foot to 1 at its head
float balR(float u) {
  if (u < 0.085 || u > 0.915) return 0.105;
  if (u < 0.13) return 0.07;
  if (u > 0.86) return 0.078;
  if (u < 0.58) { float t = (u - 0.13) / 0.45; return 0.062 + 0.068 * pow(sin(3.14159 * pow(t, 0.72)), 0.9); }
  float t = (u - 0.58) / 0.28;
  return mix(0.062, 0.05, sin(3.14159 * t));
}
`;

const LIGHT = /* glsl */ `
// ---- the light. Three of them down the page; w: their weights here.
struct Light { vec3 sky; vec3 sun; vec3 sunDir; vec3 ground; vec3 far; float inside; };
Light lightAt(vec3 w) {
  Light L;
  // the sky's light on a face (white is that overcast morning's); the sun's share through the cloud; the paving's
  L.sky = w.x * vec3(0.84, 0.855, 0.89) + w.y * vec3(0.94, 0.936, 0.922) + w.z * vec3(0.66, 0.7, 0.79);
  L.sun = w.x * vec3(0.07, 0.068, 0.064) + w.y * vec3(0.12, 0.114, 0.103) + w.z * vec3(0.03, 0.026, 0.024);
  L.sunDir = normalize(w.x * uSun[0] + w.y * uSun[1] + w.z * uSun[2]);
  L.ground = w.x * vec3(0.29, 0.288, 0.283) + w.y * vec3(0.34, 0.335, 0.325) + w.z * vec3(0.2, 0.21, 0.235);
  L.far = w.x * vec3(0.98, 0.97, 0.94) + w.y * vec3(1.16, 1.13, 1.07) + w.z * vec3(0.66, 0.71, 0.8);
  L.inside = w.x * 1.0 + w.y * 1.05 + w.z * 0.92;
  return L;
}

// the overcast: a deck of cloud over the whole sky, thicker and thinner, drifting north on the morning's wind
vec3 skyAt(vec3 rd, float t, vec3 w) {
  float el = rd.y / length(rd);
  vec3 zen = w.x * vec3(0.8, 0.865, 0.945) + w.y * vec3(0.84, 0.9, 0.97) + w.z * vec3(0.5, 0.67, 0.83);
  vec3 hor = w.x * vec3(0.905, 0.93, 0.955) + w.y * vec3(0.93, 0.95, 0.965) + w.z * vec3(0.62, 0.74, 0.84);
  if (el <= 0.0) {
    // under the horizon: the city's haze, a little deeper
    return mix(hor, hor * vec3(0.94, 0.94, 0.945), smoothstep(0.0, -0.3, el)) * (1.0 + smoothstep(0.0, -0.08, el) * 0.03 * (fbm3(vec2(rd.x * 2.2 + 0.01 * t, el * 7.0)) - 0.5));
  }
  // the deck seen from under it: a plane far overhead
  vec2 uv = rd.xz / max(rd.y, 0.02);
  uv = uv * 0.42 + vec2(-0.004, 0.011) * t;
  vec2 warp = vec2(fbm3(uv * 0.9 + 3.1), fbm3(uv * 0.9 + 11.7)) - 0.5;
  float c = fbm3(uv * 1.7 + 1.4 * warp);
  float c2 = fbm3(uv * 5.3 + 2.0 * warp + 7.0);
  float thick = smoothstep(0.3, 0.72, 0.72 * c + 0.28 * c2);
  // thin places are bright, thick ones a soft grey; brighter toward the sun behind the cloud
  vec3 sd = normalize(w.x * uSun[0] + w.y * uSun[1] + w.z * uSun[2]);
  float toSun = max(0.0, dot(normalize(rd), sd));
  vec3 bright = mix(zen, vec3(0.97, 0.975, 0.985) * (w.x + w.y) + vec3(0.8, 0.84, 0.9) * w.z, 0.55 + 0.3 * toSun * toSun);
  vec3 grey = zen * vec3(0.86, 0.87, 0.9);
  vec3 col = mix(bright, grey, thick);
  // toward the horizon the deck closes up into one pale tone
  float h = smoothstep(0.0, 0.24, el);
  return mix(hor, col, h);
}
// which of the three lights at a place on the page: their weights (morning, noon, evening)
vec3 lightWeights(float docY) {
  vec3 lw = vec3(1.0 - smoothstep(uLightY.x, uLightY.y, docY), 0.0, smoothstep(uLightY.z, uLightY.w, docY));
  lw.y = 1.0 - lw.x - lw.z;
  if (uDbg.x > 0.5) lw = vec3(uDbg.x < 1.5 ? 1.0 : 0.0, uDbg.x > 1.5 && uDbg.x < 2.5 ? 1.0 : 0.0, uDbg.x > 2.5 ? 1.0 : 0.0);
  return lw;
}
`;

const FAR_ARM_GLSL = /* glsl */ `
// =========================== the far arm ===========================
// The opposite hemicycle across the square, whole, in the overcast's air: its four rows on their circles, its
// entablature, balustrade and saints, its ends' fronts, the crowd at its foot and the trees over its middle (the
// last after Jack's frame rome-first-20250413-009). The ray is (dx, dy, 1) * z from (0, ye, 0), ye metres above the
// stylobate (the far arm's too: the square is taken as level). col: what is behind it (the sky). mpx: metres to a
// device pixel at one metre's depth.
float farShield(vec2 q) {
  // a coat of arms as a shape (q in metres from its foot's middle): a shield square at its shoulders and pointed at
  // its foot, the crossed keys' bows either side, the tiara over it
  float ax = abs(q.x);
  float sh = max(ax - 1.25 + 0.5 * max(0.0, 1.5 - q.y), abs(q.y - 1.7) - 1.7);
  float keys = length(vec2(ax - 1.75, q.y - 2.9)) - 0.42;
  float ti = max(ax - 0.75 + 0.42 * max(0.0, q.y - 3.5), abs(q.y - 4.1) - 0.75);
  if (!ARM_NEW) return min(min(sh, keys), ti);
  // (?arm=new: the arms as a sculpted group reads at this distance: the shield in a cartouche, the keys crossed
  // behind it, their bows over its shoulders and their wards under its foot, the tiara a hive of three crowns with
  // the orb and cross over it)
  float cart = max(ax - 1.55 + 0.45 * max(0.0, 1.7 - q.y), abs(q.y - 1.75) - 1.95) - 0.12 * sin(q.y * 4.0);
  vec2 k1 = vec2(ax - 0.05, q.y - 1.7);
  float shaft = abs(k1.x * 0.83 - k1.y * 0.56) - 0.13;
  float keyz = max(shaft, abs(q.y - 1.6) - 1.75);
  float bows = length(vec2(ax - 1.62, q.y - 3.35)) - 0.4;
  float wards = max(abs(ax - 1.45) - 0.28, abs(q.y + 0.05) - 0.22);
  float hive = max(length(vec2(ax * 1.15, max(q.y - 3.9, 0.0) * 0.95)) - 0.78, abs(q.y - 3.95) - 0.62);
  float orb = length(vec2(ax, q.y - 4.66)) - 0.14;
  float cross = min(max(ax - 0.05, abs(q.y - 4.9) - 0.1), max(ax - 0.12, abs(q.y - 4.92) - 0.04));
  return min(min(min(cart, keyz), min(bows, wards)), min(hive, min(orb, cross)));
}
// Out: the arm's light premultiplied, and in a what is left of whatever is behind it (1: none of the arm here).
vec4 farArm0(float dx, float dy, float ye, float wall, vec3 air, Light L, float mpx, float t) {
  vec2 C = vec2(0.0, FAR_D - RAD);
  float A = dx * dx + 1.0, rA = sqrt(A);
  float Bq = dx * C.x + C.y, CC = dot(C, C);
  float disc0 = Bq * Bq - A * (CC - RAD * RAD);
  float z0 = disc0 > 0.0 ? (Bq + sqrt(disc0)) / A : -1.0;
  float th0 = z0 > 0.0 ? atan(dx * z0 - C.x, z0 - C.y) : 9.0;
  bool inArc = th0 >= -FAR_L && th0 <= FAR_HALF;
  // travertine under the whole sky, cleaner than the near face (his frame: 223,218,211 lit, 167,160,153 in shade)
  vec3 stone = ARM_NEW ? vec3(0.76, 0.715, 0.65) : vec3(0.7, 0.625, 0.53);
  vec3 lit = stone * (L.sky * 0.95 + L.ground * 0.3);
  vec3 shd = stone * (L.sky * 0.3 + L.ground * 0.2);
  if (ARM_NEW) shd *= 0.82;
  vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
  float zSeen = 300.0;

  // ---- the trees behind the arm's middle, on its axis: round crowns against the sky, each lit from above and dark
  // under, the nearer over the farther (they were one fbm outline: at this size, a paper range of peaks)
  {
    float zt = (z0 > 0.0 ? z0 : FAR_D) + 34.0;
    float yt = ye + dy * zt;
    float sm = atan(dx * zt - C.x, zt - C.y) * (RAD + 34.0);   // metres along their line, from the axis
    float fw = zt * mpx;
    if (yt > Y_COL && z0 > 0.0 && abs(sm) < 62.0) {
      float cv = 0.0, best = 1e3, tone = 0.0;
      for (int i = -2; i <= 2; i++) {
        float id = floor(sm / 4.6) + float(i);
        float h1 = hash11(id * 1.7 + 3.0), h2 = hash11(id * 3.1 + 8.0), h3 = hash11(id * 5.3 + 1.0), h4 = hash11(id * 7.9 + 2.0);
        float cx = (id + 0.5 + 0.7 * (h2 - 0.5)) * 4.6;
        float r = 3.0 + 3.4 * h1 * h1;
        // the stand is tallest on the axis and falls away to nothing either side of it
        float cy = Y_HEAD + 2.5 + 7.5 * h3 + 2.0 * h1 - 19.0 * smoothstep(26.0, 56.0, abs(cx));
        // (a crown is rounder over its middle than under it, where it runs down into the stand)
        vec2 d = vec2(sm - cx, (yt - cy) * (yt < cy ? 0.4 : 1.15 + 0.5 * h4));
        // (a crown's edge is leaves: a little ragged; with ARM_NEW, clumps of leaves, as the planes in his frame -009 are)
        float dist = length(d) - r - (ARM_NEW ? 1.6 * (fbm3(vec2(sm * 0.9 + id * 5.0, yt * 0.9)) - 0.5) + 0.3 * (vnoise(vec2(sm * 1.8, yt * 1.8)) - 0.5) : 0.5 * (vnoise(vec2(sm * 1.9 + id * 5.0, yt * 1.9)) - 0.5));
        float k = clamp(0.5 - dist / fw, 0.0, 1.0);
        cv = max(cv, k);
        float key = dist + 2.0 * h4;                 // which tree stands in front: by how deep in it, and its own turn
        if (k > 0.0 && key < best) { best = key; tone = clamp(0.5 - 0.75 * (yt - cy) / r, 0.0, 1.0) * (0.8 + 0.4 * h2); }
      }
      // (between two crowns the stand is whole under their shoulders)
      float low = Y_HEAD + 2.5 - 19.0 * smoothstep(26.0, 56.0, abs(sm));
      float body = clamp((low - yt) / fw + 0.5, 0.0, 1.0);
      if (body > cv) { cv = body; if (best > 900.0) tone = 0.8; }
      if (cv > 0.0) {
        float lobe = fbm3(vec2(sm * 0.42, yt * 0.6));
        vec3 leaf = ARM_NEW
          ? mix(vec3(0.2, 0.25, 0.055), vec3(0.035, 0.055, 0.02), clamp(0.15 + 0.8 * tone - 0.9 * (lobe - 0.5) - 0.5 * (vnoise(vec2(sm * 2.3, yt * 2.3)) - 0.5), 0.0, 1.0)) * L.sky
          : mix(vec3(0.2, 0.27, 0.13), vec3(0.055, 0.085, 0.045), clamp(0.2 + 0.75 * tone - 0.5 * (lobe - 0.5), 0.0, 1.0)) * L.sky;
        c = mix(c, vec4(mix(leaf, air, ARM_NEW ? 0.2 : 0.5), 0.0), cv);
      }
    }
  }

  // ---- the arm's two ends: fronts across its depth, their pilasters, the arms over them
  for (int e = 0; e < 2; e++) {
    float the = e == 0 ? -FAR_L : FAR_HALF;
    vec2 ev = vec2(sin(the), cos(the));
    float den = dx * ev.y - ev.x;
    if (abs(den) < 1e-5) continue;
    float rho = (C.x - dx * C.y) / den;
    float z = C.y + rho * ev.y;
    if (z < 1.0 || rho < RAD - 3.0 || rho > RAD + ROWDZ.w + 1.3) continue;
    // (the front is seen only from outside the arm's own angle: the eye is beyond that end)
    float y = ye + dy * z;
    float fw = z * mpx * rA;
    float along = rho - RAD;                        // metres through the arm, from its first row
    float mid = along - 0.5 * ROWDZ.w;
    vec3 f = vec3(0.0); float cv = 0.0;
    if (y > -0.5 && y < Y_CORNICE) {
      cv = 1.0;
      // four columns across the arm's depth, shaped and lit as the first row's; the three aisles open between
      // them as the bays are (the far side's daylight low, the ceiling's shade high); the square's low air
      float pil = 0.0, nx = 0.0;
      for (int k = 0; k < 4; k++) {
        float rk = ROWR[k] * (y < Y_SHAFT0 ? 1.22 : y > Y_ECHINUS ? 1.14 : 1.0 - (1.0 - TAPER) * max(0.0, ((y - Y_SHAFT0) / (Y_SHAFT1 - Y_SHAFT0) - 0.33) / 0.67));
        float pk = clamp((rk - abs(along - ROWDZ[k])) / fw + 0.5, 0.0, 1.0);
        if (pk > pil) { pil = pk; nx = clamp((along - ROWDZ[k]) / rk, -1.0, 1.0); }
      }
      vec3 open = mix(L.far * vec3(0.5, 0.49, 0.47), shd * 0.42, smoothstep(Y_COL - 8.5, Y_COL - 2.0, y));
      f = mix(open, mix(shd, lit, 0.3 + 0.7 * sqrt(max(0.0, 1.0 - nx * nx))) * (1.0 - 0.2 * smoothstep(Y_COL - 2.2, Y_COL, y) - 0.1 * step(y, Y_PLINTH)), pil);
      if (y > Y_COL) f = y < Y_ARCH ? lit * 0.95 : y < Y_FRIEZE ? lit * (1.0 - 0.16 * smoothstep(Y_FRIEZE - 0.7, Y_FRIEZE, y)) : y < Y_FRIEZE + 0.46 ? mix(shd, lit, 0.3) : lit * 1.05;
      if (y < 0.0) f = lit * (0.86 - 0.12 * step(0.5, fract(-y / 0.16)));
      f = mix(f, air, 0.16 * (1.0 - smoothstep(0.0, 7.0, y)));
    } else if (y >= Y_CORNICE && y < Y_HEAD) {
      // over it, as over the first row: the balustrade (a pedestal over each column, balusters and the sky between),
      // and a saint on each pedestal
      float dl = 99.0, kn = 0.0;
      for (int k = 0; k < 4; k++) if (abs(along - ROWDZ[k]) < abs(dl)) { dl = along - ROWDZ[k]; kn = float(k); }
      if (y < Y_BPLINTH) { cv = 1.0; f = lit * 0.95; }
      else if (y < Y_RAIL0) {
        float ped = 1.0 - smoothstep(0.6 - fw, 0.6 + fw, abs(dl));
        float xl = (fract(along / 0.42) - 0.5) * 0.42;
        float bal = clamp((balR((y - Y_BPLINTH) / (Y_RAIL0 - Y_BPLINTH)) * 1.25 - abs(xl)) / fw + 0.5, 0.0, 1.0);
        cv = max(ped, bal); f = lit * mix(0.86, 0.98, ped);
      } else if (y < Y_RAIL1) { cv = 1.0; f = lit * (1.03 - 0.2 * (1.0 - smoothstep(0.0, 0.1 + fw, y - Y_RAIL0))); }
      else if (y < Y_FEET) { cv = 1.0 - smoothstep(0.46 - fw, 0.46 + fw, abs(dl)); f = lit * 0.92; }
      else {
        float H = Y_HEAD - Y_FEET;
        vec2 q = vec2(dl / H, (y - Y_FEET) / H);
        if (abs(q.x) < 0.37) {
          vec4 sv = textureLod(uFar, vec2((mod(kn + float(e), 3.0) + clamp(q.x / 0.75 + 0.5, 0.01, 0.99)) / 3.0, 1.0 - (q.y * 0.94 + 0.03)), log2(max(192.0 * fw / H, 1.0)));
          cv = smoothstep(0.35, 0.65, sv.r);
          f = lit * 0.8 * (1.0 - 0.5 * sv.g);
        }
      }
    }
    float edge = clamp((ROWDZ.w + 1.3 - along) / fw, 0.0, 1.0);
    if (cv * edge > 0.0 && z < zSeen) { c = mix(c, vec4(mix(f, air, 1.0 - exp(-z / 1150.0)), 0.0), cv * edge); if (cv * edge > 0.5) zSeen = z; }
  }
  if (!inArc || zSeen < z0) return c;

  // ---- within the arm's own angle: through its first row to the rows behind and the daylight beyond them
  float y0 = ye + dy * z0;
  if (y0 < -0.6 || y0 > Y_HEAD + 6.0) return c;
  float fw0 = z0 * mpx * rA;
  float haze = 1.0 - exp(-z0 / 1150.0);
  float a0 = th0 / BAY_A;
  if (y0 < Y_COL) {
    // the bays: the far side's daylight low, the ceiling's shade high; the floor under the eye's line
    float z3 = (Bq + sqrt(max(Bq * Bq - A * (CC - (RAD + ROWDZ.w) * (RAD + ROWDZ.w)), 0.0))) / A;
    float y3 = ye + dy * z3;
    vec3 inside = y3 > 0.0 ? mix(L.far * vec3(0.5, 0.49, 0.47) * (ARM_NEW ? 0.36 : 1.0), shd * 0.42, smoothstep(Y_COL - 8.5, Y_COL - 2.0, y3)) : shd * 1.0;
    if (y0 < 0.0) inside = lit * (0.86 - 0.12 * step(0.5, fract(-y0 / 0.16)));    // the steps
    c = vec4(mix(inside, air, haze), 0.0);
    float low = (ARM_NEW ? 0.07 : 0.16) * (1.0 - smoothstep(0.0, 7.0, y0));   // the square's low air: the foot is paler than the head
    if (y0 >= 0.0) {
      for (int k = 3; k >= 0; k--) {
        float Rk = RAD + ROWDZ[k];
        float dk = Bq * Bq - A * (CC - Rk * Rk);
        if (dk < 0.0) continue;
        float zk = (Bq + sqrt(dk)) / A;
        float yk = ye + dy * zk;
        if (yk < 0.0 || yk > Y_COL) continue;
        float ak = atan(dx * zk - C.x, zk - C.y) / BAY_A;
        // a shaft: wider at its base and its capital, drawn in toward its head
        float u = clamp((yk - Y_SHAFT0) / (Y_SHAFT1 - Y_SHAFT0), 0.0, 1.0);
        float r = ROWR[k] * (yk < Y_SHAFT0 ? 1.22 : yk > Y_ECHINUS ? 1.14 : 1.0 - (1.0 - TAPER) * max(0.0, (u - 0.33) / 0.67));
        float fk = zk * mpx * rA;
        for (int j = -1; j <= 1; j++) {
          float ai = floor(ak + 0.5) + float(j);
          if (ai * BAY_A > FAR_HALF + 0.01 || ai * BAY_A < -FAR_L - 0.01) continue;
          vec2 Ck = C + Rk * vec2(sin(ai * BAY_A), cos(ai * BAY_A));
          float perp = (Ck.x - dx * Ck.y) / rA;
          float cv = clamp((r - abs(perp)) / fk + 0.5, 0.0, 1.0);
          if (cv <= 0.0) continue;
          float nx = clamp(-perp / r, -1.0, 1.0);
          // the first row stands in the square's light; the rows behind in the colonnade's shade, lit from its two sides
          float round = sqrt(max(0.0, 1.0 - nx * nx));
          vec3 sh = k == 0 ? mix(shd, lit, ARM_NEW ? 0.12 + 0.88 * pow(round, 0.7) : 0.3 + 0.7 * round) * (1.0 + 0.05 * nx * L.sunDir.x) : mix(shd * 0.62, shd * 1.2, round) * (1.0 - 0.07 * float(k));
          sh *= 1.0 - 0.2 * smoothstep(Y_COL - 2.2, Y_COL, yk) - 0.1 * step(yk, Y_PLINTH);
          c = mix(c, vec4(mix(sh, air, 1.0 - exp(-zk / 1150.0)), 0.0), cv);
        }
      }
    }
    c = mix(c, vec4(air, 0.0), low);
    // the nearest of the crowd stand against the steps and the columns' feet: their heads a ragged line
    {
      float px0 = th0 * RAD / 0.62;
      float hd = 1.9 + 0.22 * hash11(floor(px0)) + 0.1 * hash11(floor(px0 * 2.3) + 9.0);
      // (a palm held up here and there, as in his frame: a blade over the heads)
      float pc = floor(px0 * 0.8), pr = hash11(pc * 1.9 + 4.0);
      float palm = step(0.8, pr) * (1.0 - smoothstep(0.1, 0.3 + fw0 * 2.0, abs(fract(px0 * 0.8) - 0.5 - 0.6 * (hash11(pc + 2.0) - 0.5) * (y0 + 0.5 - hd)))) * (1.0 - smoothstep(hd + 0.5 + 2.2 * hash11(pc * 3.1), hd + 0.9 + 2.2 * hash11(pc * 3.1), y0 + 0.5));
      float endk = (1.0 - smoothstep(FAR_HALF - 0.05, FAR_HALF, th0)) * smoothstep(-FAR_L, -FAR_L + 0.05, th0);
      float kc = (1.0 - smoothstep(hd - fw0, hd + fw0, y0 + 0.5)) * endk;
      float hs = hash11(floor(px0) * 1.7 + 3.0);
      vec3 person = mix(vec3(0.04, 0.043, 0.052), vec3(0.36, 0.34, 0.32), smoothstep(0.6, 0.97, hs)) * (L.sky * 0.9);
      c = mix(c, vec4(mix(vec3(0.2, 0.24, 0.13) * L.sky, air, 0.3), 0.0), palm * 0.7 * endk);
      c = mix(c, vec4(mix(person, air, 0.28), 0.0), kc * 0.9);
    }
    return c;
  }
  // ---- over the columns: the entablature, the balustrade, the saints, as the first row carries them
  float sarc = th0 * RAD;                            // metres along the arm from its middle
  float ci = floor(a0 + 0.5);
  float lat = (a0 - ci) * BAY_A * RAD;               // from the nearest column's axis
  bool pav = abs(a0) < 1.55;                         // the arm's middle carries an attic and the arms over it
  float pmid = sarc;
  vec3 f = lit; float cv = 1.0;
  if (y0 < Y_ARCH) f = lit * (0.97 - 0.07 * (1.0 - smoothstep(0.0, 0.08 + fw0, abs(y0 - Y_COL - 0.42))));
  else if (y0 < Y_FRIEZE) f = lit * (1.0 - 0.16 * smoothstep(Y_FRIEZE - 0.7, Y_FRIEZE, y0));
  else if (y0 < Y_FRIEZE + 0.46) f = ARM_NEW ? mix(shd * 0.85, lit, 0.18 + 0.25 * smoothstep(Y_FRIEZE, Y_FRIEZE + 0.46, y0)) : mix(shd, lit, 0.3);   // under the corona
  else if (y0 < Y_CORNICE) f = lit * 1.05;
  else if (y0 < Y_BPLINTH) f = lit * 0.95;
  else if (y0 < Y_RAIL0) {
    // pedestals, and turned balusters with the sky between them
    float ped = 1.0 - smoothstep(0.6 - fw0, 0.6 + fw0, abs(lat));
    float pitch = (SP - 1.2) / BALN;
    float xl = (fract((abs(lat) - 0.6) / pitch) - 0.5) * pitch;
    float rb = balR((y0 - Y_BPLINTH) / (Y_RAIL0 - Y_BPLINTH)) * 1.25;
    float bal = clamp((rb - abs(xl)) / fw0 + 0.5, 0.0, 1.0);
    cv = pav ? 1.0 : max(ped, bal);
    f = lit * mix(0.86, 0.98, max(ped, pav ? 1.0 : 0.0));
  } else if (y0 < Y_RAIL1) f = lit * (1.03 - 0.2 * (1.0 - smoothstep(0.0, 0.1 + fw0, y0 - Y_RAIL0)));
  else if (pav) {
    // an attic, and the arms over it
    float sdv = farShield(vec2(pmid, y0 - (Y_RAIL1 + 0.5)));
    cv = y0 < Y_RAIL1 + 0.5 ? step(abs(pmid), 3.4) : clamp(0.5 - sdv / fw0, 0.0, 1.0);
    f = y0 < Y_RAIL1 + 0.5 ? lit : mix(shd * 1.25, lit * 0.95, 0.5 * smoothstep(-0.9, -0.1, sdv) + 0.5 * smoothstep(0.0, 2.5, y0 - Y_RAIL1));
    if (ARM_NEW && y0 >= Y_RAIL1 + 0.5) {
      vec2 qa = vec2(abs(pmid), y0 - (Y_RAIL1 + 0.5));
      float front = max(qa.x - 1.25 + 0.5 * max(0.0, 1.5 - qa.y), abs(qa.y - 1.7) - 1.7);   // the shield's face
      f = mix(lit * 0.97, shd * 1.15, 0.55 * smoothstep(-0.05, 0.12, front) * step(qa.y, 3.5)) * (1.0 - 0.18 * smoothstep(-0.25, 0.0, sdv));
    }
    // (a saint each side of the arms)
    if (cv < 0.5 && abs(abs(pmid) - 3.0) < 1.2 && y0 > Y_RAIL1 + 0.5) {
      vec2 q = vec2((abs(pmid) - 3.0) / (Y_HEAD - Y_FEET), (y0 - Y_RAIL1 - 0.5) / (Y_HEAD - Y_FEET));
      if (q.y < 1.0 && abs(q.x) < 0.37) {
        vec4 sv = textureLod(uFar, vec2((1.0 + clamp(q.x / 0.75 + 0.5, 0.01, 0.99)) / 3.0, 1.0 - (q.y * 0.94 + 0.03)), log2(max(192.0 * fw0 / (Y_HEAD - Y_FEET), 1.0)));
        cv = smoothstep(0.35, 0.65, sv.r);
        f = lit * 0.9 * (1.0 - 0.5 * sv.g);
      }
    }
  } else if (y0 < Y_FEET) { cv = 1.0 - smoothstep(0.46 - fw0, 0.46 + fw0, abs(lat)); f = lit * 0.92; }
  else {
    // a saint over each column: its traced outline and shade
    float H = Y_HEAD - Y_FEET;
    vec2 q = vec2(lat / H, (y0 - Y_FEET) / H);
    cv = 0.0;
    if (q.y < 1.0 && abs(q.x) < 0.37) {
      float cell = mod(ci + 60.0, 3.0);
      // (every other one turned the other way, so no three in a row are the same)
      float qx = mod(ci + 60.0, 2.0) < 0.5 ? q.x : -q.x;
      vec4 sv = textureLod(uFar, vec2((cell + clamp(qx / 0.75 + 0.5, 0.01, 0.99)) / 3.0, 1.0 - (q.y * 0.94 + 0.03)), log2(max(192.0 * fw0 / H, 1.0)));
      cv = smoothstep(0.35, 0.65, sv.r);
      f = lit * (0.78 + 0.08 * (hash11(ci * 3.7) - 0.5)) * (1.0 - 0.5 * sv.g);
    }
  }
  if (ARM_NEW && y0 >= Y_COL && y0 < Y_FRIEZE) {
    // the architrave's two fasciae, each a shadow line under the step over it (the near arm's profile: steps at 0.4
    // and 0.8 m), and its taenia, a lit fillet at its head; the frieze plain, in the cornice's shadow at its head
    float ln = max(1.0 - smoothstep(0.0, 0.05 + fw0, abs(y0 - Y_COL - 0.4)), 1.0 - smoothstep(0.0, 0.05 + fw0, abs(y0 - Y_COL - 0.8)));
    f = y0 < Y_ARCH ? lit * (0.98 - 0.2 * ln + 0.05 * step(Y_ARCH - 0.07, y0)) : lit * (1.0 - 0.34 * smoothstep(Y_FRIEZE - 0.55, Y_FRIEZE, y0));
  }
  // each block of the long courses its own tone, faintly
  f *= 0.97 + 0.06 * hash11(floor(sarc / 2.1) + floor(y0 * 1.3) * 13.0);
  return mix(c, vec4(mix(f, air, haze), 0.0), cv);
}
// One row of the far crowd: u, people across it; r, which row.
vec3 farPeople(float u, float r) {
  u += 37.0 * hash11(r * 1.7 + 0.5);
  float n1 = vnoise(vec2(u, r * 3.0)), n2 = vnoise(vec2(u * 1.9 + 17.0, r * 5.0)), n3 = vnoise(vec2(u * 0.8 + 41.0, r * 7.0)), n4 = vnoise(vec2(u * 0.33 + 5.0, r * 0.37));
  vec3 person = mix(vec3(0.045, 0.045, 0.055), vec3(0.2, 0.19, 0.185), smoothstep(0.3, 0.75, n1));
  person = mix(person, vec3(0.5, 0.44, 0.4), smoothstep(0.66, 0.8, n2) * 0.85);          // a face, a pale coat
  person = mix(person, vec3(0.34, 0.08, 0.09), smoothstep(0.86, 0.9, n3) * 0.6);         // red
  person = mix(person, vec3(0.1, 0.17, 0.33), smoothstep(0.12, 0.08, n3) * 0.55);        // blue
  return person * (0.8 + 0.4 * n4);
}
// The arm, and the square before it: the crowd. (October 9, 2026: they fill the square from the arm's steps toward
// the eye, as in his frame -009, their heads a surface the arm's foot stands behind, and are taken by the air before
// a head is more than a few pixels: by how far under the eye's level the ray looks, so the band has no lower edge.
// Beside the arm's ends they go into the air toward the horizon. Until then they were a ring 13 m deep seen from the
// cornice's height, and the arm stood on a cut-out edge over empty air.)
vec4 farArm(float dx, float dy, float ye, float wall, vec3 air, Light L, float mpx, float t) {
  vec4 c = farArm0(dx, dy, ye, wall, air, L, mpx, t);
  float hh = ye - 1.15;                              // the eye over their heads
  if (dy > -0.0005 || hh < 0.5) return c;
  vec2 C = vec2(0.0, FAR_D - RAD);
  float zg = hh / -dy;
  vec2 P = vec2(dx * zg, zg);
  float fromArm = RAD - 0.6 - length(P - C);
  float ang = atan(P.x - C.x, P.y - C.y);
  // before the arm's first row; before its ends' fronts; beside it, going into the air toward the horizon
  // (sideways of its ends they thin into the air within some 50 m, and toward the horizon there: no horizon is drawn)
  float lat = max(max(P.x - C.x - RAD * sin(FAR_HALF), C.x - RAD * sin(FAR_L) - P.x), 0.0);
  float k = (ang < FAR_HALF && ang > -FAR_L ? smoothstep(-0.6, 0.3, fromArm) : 1.0) * exp(-lat / 12.0) * mix(1.0, smoothstep(0.003, 0.026, -dy), smoothstep(0.0, 3.0, lat));
  // (and across the window: nearer the eye the square is narrower than the arm's ends stand apart in the picture,
  // and the band would run on to the window's edges, across the rail)
  float dxR = (C.x + RAD * sin(FAR_HALF)) / (C.y + RAD * cos(FAR_HALF)), dxL = (C.x - RAD * sin(FAR_L)) / (C.y + RAD * cos(FAR_L));
  k *= exp(-max(max(dx - dxR, dxL - dx), 0.0) / 0.035);
  for (int e = 0; e < 2; e++) {
    float the = e == 0 ? -FAR_L : FAR_HALF;
    vec2 ev = vec2(sin(the), cos(the));
    float den = dx * ev.y - ev.x;
    if (abs(den) < 1e-5) continue;
    float rho = (C.x - dx * C.y) / den;
    float z = C.y + rho * ev.y;
    if (z > 1.0 && rho > RAD - 3.0 && rho < RAD + ROWDZ.w + 1.3 && zg > z) k = 0.0;
  }
  // (thinner in patches; gone a little way under the eye's level, raggedly)
  float fade = 1.0 - smoothstep(0.024, 0.092 + 0.03 * fbm3(vec2(dx * 11.0, 5.0)), -dy);
  k *= (0.82 + 0.18 * fbm3(P * 0.05 + 3.0)) * fade * fade * smoothstep(0.0005, 0.003, -dy);
  if (k <= 0.0) return c;
  // people, as a far crowd reads: a mottle the size of a head and shoulders, in rows that close up with distance
  // as heads over heads do (a row every 0.4 m of height on the eye's ray: log z). Each row is its own line of them,
  // across the eye's ray at the row's own depth (a ground grid would shear a row past the next by a dozen people
  // off the axis). Dark coats and hair mostly, faces and pale coats among them, a few in colour. Smooth: no edges.
  float gy = hh / 0.4 * log(zg);
  float r0 = floor(gy);
  float fpx = zg * mpx;                              // metres to a device pixel there
  vec3 person = mix(farPeople(dx * exp(r0 * 0.4 / hh) / 0.5, r0), farPeople(dx * exp((r0 + 1.0) * 0.4 / hh) / 0.5, r0 + 1.0), smoothstep(0.2, 0.8, gy - r0));
  // where a pixel holds more than a head, their mean
  person = mix(person, vec3(0.14, 0.132, 0.128), clamp(fpx / 0.25 - 0.2, 0.0, 0.75));
  vec3 crowd = person * (L.sky * 0.9);
  float hz = clamp(0.26 + 0.5 * (1.0 - fade) + 0.6 * (1.0 - exp(-max(zg - 280.0, 0.0) / 300.0)), 0.0, 1.0);
  return mix(c, vec4(mix(crowd, air, hz), 0.0), k * 0.92);
}
// The far arm, on the page (October 9, 2026, later). It stood in the window, at the eye's level, and the stand of
// fronds rode up past it with the page: so for most of its passage its foot and the square under it were over bare
// air (a model in fog), and the one moment that read was when the stand's tips stood before its foot. Now it rides
// the page with the stand, as a camera tilting down from the sky finds it: its stylobate FAR_FOOT of the way from the
// stand's highest tips to its dense top (foot: that line, document px), so its foot is behind the tips from the
// moment it comes into the window, and it is exactly where it is on the page whatever the scroll: nothing of it is
// placed by script. Seen as his frame -009 has it: from a little over the crowd's heads (FAR_EYE), through a longer
// lens (FAR_LENS at Jack's window, and in proportion to a window's width, so it takes the same share of any window),
// its middle FAR_MID of a window's width right of the window's. x: css px across the window; out as farArm0's.
vec4 farArmAt(float x, float docY, float foot, vec3 lw, Light L, float mpx, float tt) {
  float fl = FOCAL * FAR_LENS * uRes.x / 2000.0;
  float hor = foot - FAR_EYE * fl / FAR_D;
  vec2 fr = vec2((x - 0.5 * uRes.x) / fl, (hor - docY) / fl);
  if (fr.y <= -FAR_DOWN || fr.y >= FAR_UP) return vec4(0.0, 0.0, 0.0, 1.0);
  vec3 air = lw.x * vec3(0.905, 0.93, 0.955) + lw.y * vec3(0.93, 0.95, 0.965) + lw.z * vec3(0.62, 0.74, 0.84);
  return farArm(fr.x, fr.y, FAR_EYE, 0.0, air, L, mpx * FOCAL / fl, tt);
}
`;

const FAR_VIEW = /* glsl */ `
// The far view: the sky of that morning, fixed in the window (its horizon FAR_DROP of a window's height under the
// window's middle). rd0: the ray, (dx, dy, 1). The far arm is no longer part of it (farArmAt).
vec3 farView(vec3 rd0, vec3 lw, float tt) {
  vec3 rd = vec3(rd0.x, rd0.y + FAR_DROP * uView.y / FOCAL, 1.0);
  vec3 sk = skyAt(rd, tt, lw);
  // under the horizon the square's own pale light, a little warm
  return mix(sk, sk * vec3(0.99, 0.975, 0.95), smoothstep(-0.02, -0.34, rd.y));
}
`;

/** THE FAR ARM, PAINTED ONCE (October 9, 2026, later still). It rides the page and nothing in it moves, so it is
 *  the same picture at every scroll position: it is shaded once for the page as laid out (and again when the window,
 *  the tier or the layout changes) into a texture at the world canvas's own pixels, premultiplied, and WORLD fetches
 *  it by the page's row (uArm). Until then every world frame cast its rays again through four rows of columns.
 *  Row 0 of the texture is the band's top row on the page. */
export const ARM_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform vec4 uGeo;      // the window's width (css px); device px per css px; the arm's stylobate at its middle (document px); the band's first row on the page (device px)
uniform vec2 uRes;      // css px: the window's width, its height
uniform vec4 uLightY;   // as WORLD's
uniform vec3 uSun[3];   // as WORLD's
uniform vec4 uDbg;      // as WORLD's
uniform sampler2D uFar; // as WORLD's
${NOISE}
${CONSTS}${BALUSTER}${LIGHT}${FAR_ARM_GLSL}
void main() {
  float docY = (uGeo.w + gl_FragCoord.y) / uGeo.y;
  vec3 lw = lightWeights(docY);
  vec4 arm = farArmAt(gl_FragCoord.x / uGeo.y, docY, uGeo.z, lw, lightAt(lw), 1.0 / (FOCAL * uGeo.y), 0.0);
  o = vec4(arm.rgb, 1.0 - arm.a);
}`;

export const WORLD_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform sampler2D uDetail;
uniform sampler2D uSaints;
uniform vec2 uRes;      // css px: the window's width, the band's height
uniform vec4 uView;     // scrollY, the window's height, the band's top (document px), the clock (s)
uniform vec4 uLay;      // document px: the range's top, the stylobate, the waterline; the scale (1: true size)
uniform float uLip;     // 1: the wall ends in its base course over the air (_join.ts), not at the river; 2: its foot is lost in the mist (no course, no edge)
uniform vec4 uCol;      // the first near column's place across (m from the camera's axis); device px per css px; the quiet's floor; the right edge of the rail's text (css px; 0: no rail)
uniform vec4 uQuiet;    // document px: quiet comes in from x to y and goes from z to w
uniform vec4 uStill;    // document px: nothing moves between y and z (ramps x..y, z..w)
uniform vec4 uLightY;   // document px: morning until x, noon by y; noon until z, evening by w
uniform vec3 uSun[3];   // toward the sun (x right, y up, z into the picture): morning, noon, evening
uniform vec4 uP[${MAX_PHOTOS}]; // the photographs on the band: centre (band px), half width, half height
uniform int uNP;
uniform vec4 uDbg;      // x: a light pinned everywhere (1 morning, 2 noon, 3 evening; 0: the page's); y: 1 with the saints
uniform sampler2D uFar; // the far arm's saints, three across: r the figure's cover, g its traced shade
uniform vec4 uCov;      // document px: the cover's first tips, whole from here, to here, its last blade (_rome-head.ts)
uniform vec4 uHead;     // x: 1 the cover is the fronds (their depth is drawn here), 0 the cloud; document px: y the rail's top, z the stand's dense top, w its highest tips
uniform sampler2D uMass; // the fronds' depth, premultiplied: a ring of the page's rows at the canvas's own pixels
uniform ivec3 uRing;    // device px: the band's first row on the page; the canvas's height; the ring's height (0: none)
uniform sampler2D uArmTex; // the far arm, painted once (ARM_FS), premultiplied: row 0 is the page's row uArm.x
uniform ivec2 uArm;     // device px: the first row of the page the far arm's picture holds; how many rows (0: none yet)
uniform vec3 uFarY;     // x, y: document px, between these the far view is the fixed canvas's (FAR) and this one is clear of it (x = y: nowhere now); z: 1 where the page has that canvas at all (0: all of the far view is drawn here, always)

${NOISE}
${PROFILE}
${CONSTS}${COLOUR}
// ---- a column's radius at a height (metres above the stylobate), for a lower radius of 1
float colR(float y) {
  if (y < Y_TORUS) {
    float u = (y - 0.5 * (Y_PLINTH + Y_TORUS)) / (0.5 * (Y_TORUS - Y_PLINTH));
    return 1.076 + 0.228 * sqrt(max(0.0, 1.0 - u * u));
  }
  if (y < Y_FILLET) return 1.076;
  if (y < Y_SHAFT0) { float u = 1.0 - (y - Y_FILLET) / (Y_SHAFT0 - Y_FILLET); return 1.0 + 0.076 * u * u; }
  if (y < Y_SHAFT1) {
    // straight for the lowest third, then drawn in on a curve (the entasis)
    float u = clamp((y - Y_SHAFT0) / (Y_SHAFT1 - Y_SHAFT0), 0.0, 1.0);
    float t = max(0.0, (u - 0.33) / 0.67);
    return 1.0 - (1.0 - TAPER) * t * t * (1.5 - 0.5 * t);
  }
  if (y < Y_NECK) { float u = (y - 0.5 * (Y_SHAFT1 + Y_NECK)) / (0.5 * (Y_NECK - Y_SHAFT1)); return TAPER + 0.055 * sqrt(max(0.0, 1.0 - u * u)); }
  if (y < Y_ANNULET) return TAPER;
  if (y < Y_ECHINUS) return TAPER + 0.05 + 0.03 * step(0.5, (y - Y_ANNULET) / (Y_ECHINUS - Y_ANNULET));
  float u = clamp((y - Y_ECHINUS) / (Y_ABACUS - Y_ECHINUS), 0.0, 1.0);
  return TAPER + 0.08 + (HA - 0.03 - TAPER - 0.08) * sqrt(1.0 - (1.0 - u) * (1.0 - u));
}

struct Hit { float z; vec3 n; float mat; vec2 uv; float id; float aux; };

// ---- one column: its turned parts between plinth and abacus, the plinth and the abacus as boxes.
// The ray is (dx, dy, 1) * z from (0, ye, 0). k: the column's lower radius; cx, cz: its axis.
void hitColumn(float dx, float dy, float ye, float cx, float cz, float k, float seed, inout Hit h) {
  // quick reject against the widest part (the plinth's corner)
  float A = dx * dx + 1.0;
  float Bq = dx * cx + cz;
  float wide = HP * 1.42 * k;
  if (Bq * Bq - A * (cx * cx + cz * cz - wide * wide) < 0.0) return;
  // the turned parts: solve for the radius at the height the ray meets it
  float r = 1.31 * k;
  float z = -1.0;
  float y = 0.0;
  bool ok = true;
  for (int i = 0; i < 4; i++) {
    float disc = Bq * Bq - A * (cx * cx + cz * cz - r * r);
    if (disc < 0.0) { ok = false; break; }
    z = (Bq - sqrt(disc)) / A;
    y = ye + dy * z;
    r = colR(clamp(y, Y_PLINTH, Y_ABACUS - 0.001)) * k;
  }
  if (ok && z > 0.0 && z < h.z && y >= Y_PLINTH && y < Y_ABACUS) {
    vec2 rad = normalize(vec2(dx * z - cx, z - cz));
    float e = 0.004;
    float slope = (colR(clamp(y + e, Y_PLINTH, Y_ABACUS - 0.001)) - colR(clamp(y - e, Y_PLINTH, Y_ABACUS - 0.001))) * k / (2.0 * e);
    slope = clamp(slope, -3.0, 3.0);
    h.z = z;
    h.n = normalize(vec3(rad.x, -slope, rad.y));
    h.mat = M_SHAFT;
    h.uv = vec2(atan(rad.x, -rad.y), y);
    h.id = seed;
    h.aux = r;
  }
  // the plinth and the abacus
  for (int b = 0; b < 2; b++) {
    float hs = (b == 0 ? HP : HA) * k;
    float y0 = b == 0 ? 0.0 : Y_ABACUS;
    float y1 = b == 0 ? Y_PLINTH : Y_COL;
    float ix = abs(dx) < 1e-5 ? 1e5 : 1.0 / dx;
    float iy = abs(dy) < 1e-5 ? 1e5 : 1.0 / dy;
    float tx0 = (cx - hs) * ix, tx1 = (cx + hs) * ix;
    float ty0 = (y0 - ye) * iy, ty1 = (y1 - ye) * iy;
    float tn = max(max(min(tx0, tx1), min(ty0, ty1)), cz - hs);
    float tf = min(min(max(tx0, tx1), max(ty0, ty1)), cz + hs);
    if (tn < tf && tn > 0.0 && tn < h.z) {
      vec3 n = vec3(0.0, 0.0, -1.0);
      vec2 uv = vec2(dx * tn - cx, ye + dy * tn);
      if (tn == min(tx0, tx1)) { n = vec3(dx > 0.0 ? -1.0 : 1.0, 0.0, 0.0); uv.x = tn - cz; }
      else if (tn == min(ty0, ty1)) { n = vec3(0.0, dy > 0.0 ? -1.0 : 1.0, 0.0); uv = vec2(dx * tn - cx, tn - cz); }
      h.z = tn; h.n = n; h.mat = M_BOX; h.uv = uv; h.id = seed + 0.37 + float(b); h.aux = float(b);
    }
  }
}

// ---- the swept profile, segments i0 to i1: z is the depth from the eye, wall the wall plane's
void hitProfile(int i0, int i1, float dy, float ye, float wall, inout Hit h, out int which, out float at) {
  which = -1; at = 0.0;
  for (int i = 0; i < NSEG; i++) {
    if (i < i0 || i >= i1) continue;
    vec4 g = PF[i];
    float az = g.x + wall, bz = g.z + wall;
    float den = dy * (bz - az) - (g.w - g.y);
    if (abs(den) < 1e-7) continue;
    float u = (g.y - ye - dy * az) / den;
    if (u < 0.0 || u > 1.0) continue;
    float z = az + u * (bz - az);
    if (z > 0.02 && z < h.z) {
      h.z = z;
      h.mat = PA[i].x;
      which = i; at = u;
    }
  }
}
${BALUSTER}
// ---- travertine. q: metres on the face (x along the bedding, y across it); id: the block's own number;
// foot: metres to a device pixel there; k: how much of its figure shows (the quiet takes some away).
// After Jack's frame of the cardinals (rome-first-20250413-007): cloudy, ochre against grey in soft patches; faint
// beds; and the pits, small and many, strung along the beds in rows, thick in one bed and sparse in the next.
struct Stone { vec3 alb; float cav; float lift; };
Stone travertine(vec2 q, float id, float foot, float k) {
  float h1 = hash11(id * 1.37 + 0.11), h2 = hash11(id * 2.71 + 0.53), h3 = hash11(id * 4.19 + 0.71);
  vec2 off = vec2(h1, h2) * 9.7;
  // the bedding wavers along the face
  float wav = (vnoise(vec2(q.x * 2.1 + off.x * 5.0, q.y * 1.3 + off.y * 3.0)) - 0.5) * 0.03
            + (vnoise(vec2(q.x * 8.0 + off.y * 9.0, q.y * 4.0 + off.x)) - 0.5) * 0.008;
  float v = q.y + wav + h3 * 5.0;
  vec2 tq = vec2(q.x, v);
  // the clouding: soft patches drawn out a little along the bed
  float m1 = fbm3(vec2(q.x * 1.9, v * 4.3) + off * 3.0);
  float m2 = fbm3(vec2(q.x * 6.1, v * 12.0) + off.yx * 5.0);
  float cloud = 0.6 * m1 + 0.4 * m2;
  // beds, a hand's breadth to a finger's, the thin ones faded where a pixel cannot hold them
  float f3 = clamp(1.6 - foot * 97.0 * 2.2, 0.0, 1.0), fg = clamp(1.6 - foot * 420.0 * 1.6, 0.0, 1.0);
  float b1 = n1(v * 9.0), b2 = n1(v * 31.0 + 11.0), b3 = n1(v * 97.0 + 5.0);
  float bed = 0.4 * b1 + 0.35 * b2 + 0.25 * mix(0.5, b3, f3);
  // how open the stone is here: by the bed, and by the cloud
  float open = smoothstep(0.36, 0.64, 0.4 * n1(v * 14.0 + 3.0) + 0.25 * n1(v * 43.0 + 9.0) + 0.35 * m2 + 0.12 * (m1 - 0.5));
  // the pits: one set at their own size (rows about 12 mm apart), a finer set between where a pixel can hold it
  vec2 s1 = vec2(1.11, 1.11), s2 = vec2(2.63, 2.63);
  float l1 = log2(max(foot * 1024.0 * 1.11, 1.0)) - 0.25, l2 = log2(max(foot * 1024.0 * 2.63, 1.0)) - 0.25;
  float f2 = clamp(1.7 - foot * 1024.0 * 2.63 * 0.45, 0.0, 1.0);
  vec4 d1 = textureLod(uDetail, tq * s1 + off, l1);
  vec4 d2 = textureLod(uDetail, tq * s2 + off.yx * 1.7 + 0.31, l2);
  float w1 = smoothstep(-0.12, 0.34, open + 0.35 * (d1.b - 0.5)), w2 = 0.9 * smoothstep(0.0, 0.5, open + 0.3 * (d2.b - 0.5)) * f2;
  float vo = max(d1.g * w1, d2.g * w2);
  // a pit is a hollow lit from above: its upper lip in shade, its lower lip catching the sky
  vec2 du = vec2(0.0, 1.4 * foot);
  float up = max(textureLod(uDetail, (tq + du) * s1 + off, l1).g * w1, textureLod(uDetail, (tq + du) * s2 + off.yx * 1.7 + 0.31, l2).g * w2);
  float lift = (vo - up) * 0.6;
  float pores = d2.a * (0.25 + 0.75 * open) * f2;
  // the crystal's grain, a pixel or two across
  float grain = (vnoise(q * vec2(397.0, 431.0) + off * 13.0) - 0.5) * fg + (d2.r - 0.5) * 0.7;
  float cl = smoothstep(0.33, 0.67, cloud);
  float patchy = 0.6 * cl + 0.4 * d1.b;
  // the face is rough: a speckle a finger's breadth across, and a finer one
  float speck = (vnoise(vec2(q.x * 38.0, v * 95.0) + off * 7.0) - 0.5) * f3 + 0.7 * (vnoise(vec2(q.x * 120.0, v * 260.0) + off * 3.0) - 0.5) * fg;
  vec3 alb = mix(vec3(1.075, 1.0, 0.88), vec3(0.93, 0.955, 0.985), smoothstep(0.34, 0.64, patchy + 0.25 * (h2 - 0.5)));
  alb = mix(vec3(1.0), alb, k);
  // hair lines along the beds, broken
  float hair = smoothstep(0.72, 0.95, n1(v * 173.0 + 7.0)) * smoothstep(0.35, 0.65, vnoise(vec2(q.x * 9.0 + off.x, v * 60.0))) * f3;
  alb *= 1.0 + k * (0.12 * (bed - 0.5) + 0.2 * (cl - 0.5) + 0.16 * (d1.b - 0.5) + 0.1 * grain + 0.13 * speck - 0.07 * hair);
  // open beds a little darker and browner
  alb = mix(alb, alb * vec3(0.91, 0.88, 0.83), k * open * 0.7);
  // the block's own tone
  alb *= 1.0 + k * 0.09 * (h1 - 0.5);
  float cav = clamp(vo * 0.95 + pores * 0.4, 0.0, 1.0);
  Stone st;
  st.alb = alb; st.cav = cav * mix(0.5, 1.0, k); st.lift = lift * mix(0.5, 1.0, k);
  return st;
}
// a joint between two stones: e metres from it, w its half width
float joint(float e, float w, float foot) {
  return 1.0 - smoothstep(w, w + max(foot * 1.1, 0.0005), abs(e));
}
// a patch let into the face (a tassello): 1 inside, and its edge
vec2 tassello(vec2 q, float id) {
  vec2 cell = vec2(0.62, 0.41);
  vec2 ci = floor(q / cell + id * 3.1);
  float hsh = hash12(ci + id * 17.0);
  if (hsh > 0.085) return vec2(0.0, 1.0);
  vec2 c = (ci - id * 3.1 + 0.25 + 0.5 * vec2(hash12(ci + 1.7), hash12(ci + 5.3))) * cell;
  vec2 hs = vec2(0.05 + 0.1 * hash12(ci + 9.1), 0.035 + 0.06 * hash12(ci + 3.9));
  vec2 d = abs(q - c) - hs;
  float sd = max(d.x, d.y);
  return vec2(step(sd, 0.0), sd);
}
${LIGHT}
float sdBox2(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
${FAR_VIEW}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;
  float docY = p.y + uView.z;
  if (docY < uLay.x || docY >= uLay.z) { o = vec4(0.0); return; }
  float winY = docY - uView.x;
  float s = uLay.w;
  float mPx = PXM * s;                 // css px to a metre on the wall plane
  float wall = WALL / s;               // the wall plane's depth, metres
  float ye = (uLay.y - (uView.x + 0.5 * uView.y)) / mPx;
  vec3 rd = vec3((p.x - 0.5 * uRes.x) / FOCAL, -(winY - 0.5 * uView.y) / FOCAL, 1.0);
  float dx = rd.x, dy = rd.y;
  float yw = (uLay.y - docY) / mPx;    // the height of this pixel's point on the wall plane
  float t = uView.w;

  // which light: by the page
  vec3 lw = lightWeights(docY);
  Light L = lightAt(lw);
  float quiet = mix(1.0, uCol.z, smoothstep(uQuiet.x, uQuiet.y, docY) * (1.0 - smoothstep(uQuiet.z, uQuiet.w, docY)));
  float move = 1.0 - smoothstep(uStill.x, uStill.y, docY) * (1.0 - smoothstep(uStill.z, uStill.w, docY));

  // under a photograph nothing is seen: a plain tone of the stone, and no work
  for (int i = 0; i < ${MAX_PHOTOS}; i++) {
    if (i >= uNP) break;
    vec2 d = abs(p - uP[i].xy) - uP[i].zw;
    if (max(d.x, d.y) < -3.0) {
      o = vec4(toSrgb(vec3(0.52, 0.455, 0.375) * L.sky * 0.75), 1.0);
      return;
    }
  }

  Hit h;
  h.z = BIG; h.n = vec3(0.0, 0.0, -1.0); h.mat = 0.0; h.uv = vec2(0.0); h.id = 0.0; h.aux = 0.0;
  int seg = -1; float segAt = 0.0;
  float outA = 1.0;          // what of this pixel is painted (less than all only over the cover's first tips)
  float farT = 0.0;          // what of it is the far view left to the fixed canvas under this one (uFarY),
  vec3 farSky = vec3(0.0);   // and that view here

  // the ray's heights across the front (from the cornice's nose to the back of the near row)
  float ya = ye + dy * (wall - 1.2), yb = ye + dy * (wall + 1.7);
  float ylo = min(ya, yb), yhi = max(ya, yb);

  // ---- the near row
  float x1 = dx * (wall + R1);
  float ci = floor((x1 - uCol.x) / SP + 0.5);
  float cx = uCol.x + ci * SP;
  if (yhi > 0.0 && ylo < Y_COL) hitColumn(dx, dy, ye, cx, wall + R1, R1, ci * 7.0 + 1.0, h);

  // ---- the foot, the entablature, the rail
  int sg; float sa;
  if (ylo < 0.02) { hitProfile(${I_FOOT[0]}, ${I_FOOT[1]}, dy, ye, wall, h, sg, sa); if (sg >= 0) { seg = sg; segAt = sa; } }
  if (yhi > Y_COL - 0.01 && ylo < Y_BPLINTH + 0.01) { hitProfile(${I_ENT[0]}, ${I_ENT[1]}, dy, ye, wall, h, sg, sa); if (sg >= 0) { seg = sg; segAt = sa; } }
  if (yhi > Y_RAIL0 - 0.01 && ylo < Y_RAIL1 + 0.01) { hitProfile(${I_RAIL[0]}, ${I_RAIL[1]}, dy, ye, wall, h, sg, sa); if (sg >= 0) { seg = sg; segAt = sa; } }

  // ---- over the cornice: pedestals, balusters, saints
  float alphaSaint = 0.0; vec4 saint = vec4(0.0); vec2 saintUv = vec2(0.0); float saintId = 0.0;
  if (yhi > Y_CORNICE && ylo < Y_HEAD + 0.05) {
    // the pedestal over this column, and the block the saint stands on
    for (int b = 0; b < 2; b++) {
      if (b == 1 && uDbg.y < 0.5) break;       // (the block a saint stands on: only with the saints)
      float hsx = b == 0 ? PED : 0.46;
      float z0 = wall + ZF + (b == 0 ? -0.1 : -0.02), z1 = wall + ZF + (b == 0 ? 0.56 : 0.5);
      float y0 = b == 0 ? Y_CORNICE + 0.04 : Y_RAIL1, y1 = b == 0 ? Y_RAIL1 : Y_FEET;
      float ix = abs(dx) < 1e-5 ? 1e5 : 1.0 / dx;
      float iy = abs(dy) < 1e-5 ? 1e5 : 1.0 / dy;
      float tx0 = (cx - hsx) * ix, tx1 = (cx + hsx) * ix;
      float ty0 = (y0 - ye) * iy, ty1 = (y1 - ye) * iy;
      float tn = max(max(min(tx0, tx1), min(ty0, ty1)), z0);
      float tf = min(min(max(tx0, tx1), max(ty0, ty1)), z1);
      if (tn < tf && tn > 0.0 && tn < h.z) {
        vec3 n = vec3(0.0, 0.0, -1.0);
        vec2 uv = vec2(dx * tn - cx, ye + dy * tn);
        if (tn == min(tx0, tx1)) { n = vec3(dx > 0.0 ? -1.0 : 1.0, 0.0, 0.0); uv.x = tn - z0 + 2.0; }
        else if (tn == min(ty0, ty1)) { n = vec3(0.0, dy > 0.0 ? -1.0 : 1.0, 0.0); uv = vec2(dx * tn - cx, tn - z0 + 3.0); }
        h.z = tn; h.n = n; h.mat = M_PED; h.uv = uv; h.id = ci * 5.0 + 0.7 + float(b); h.aux = float(b);
        seg = -1;
      }
    }
    // the balusters: the two nearest the ray at their own depth
    if (yhi > Y_BPLINTH && ylo < Y_RAIL0) {
      float zb = wall + ZF + 0.21;
      float pitch = (SP - 2.0 * PED) / BALN;
      float xb = dx * zb;
      float rel = xb - (uCol.x + PED);
      float bay = floor(rel / SP);
      float inBay = rel - bay * SP;
      float j0 = floor(inBay / pitch);
      for (int e = 0; e < 2; e++) {
        float j = j0 + (e == 0 ? 0.0 : (fract(inBay / pitch) > 0.5 ? 1.0 : -1.0));
        if (j < 0.0 || j > BALN - 1.0) continue;
        float bx = uCol.x + PED + bay * SP + (j + 0.5) * pitch;
        float A = dx * dx + 1.0;
        float Bq = dx * bx + zb;
        float r = 0.13;
        float z = -1.0, y = 0.0; bool ok = true;
        for (int i = 0; i < 3; i++) {
          float disc = Bq * Bq - A * (bx * bx + zb * zb - r * r);
          if (disc < 0.0) { ok = false; break; }
          z = (Bq - sqrt(disc)) / A;
          y = ye + dy * z;
          r = balR(clamp((y - Y_BPLINTH) / (Y_RAIL0 - Y_BPLINTH), 0.0, 1.0));
        }
        if (ok && z > 0.0 && z < h.z && y > Y_BPLINTH && y < Y_RAIL0) {
          vec2 rad = normalize(vec2(dx * z - bx, z - zb));
          float u = (y - Y_BPLINTH) / (Y_RAIL0 - Y_BPLINTH);
          float slope = (balR(min(u + 0.006, 1.0)) - balR(max(u - 0.006, 0.0))) / (0.012 * (Y_RAIL0 - Y_BPLINTH));
          h.z = z; h.n = normalize(vec3(rad.x, -clamp(slope, -2.5, 2.5), rad.y)); h.mat = M_BALUSTER;
          h.uv = vec2(atan(rad.x, -rad.y) * r, y); h.id = bay * 31.0 + j * 3.0 + 0.2; h.aux = u;
          seg = -1;
        }
      }
    }
    // the saint over this column: a relief on a plane over the column's axis
    if (uDbg.y > 0.5 && yhi > Y_FEET - 0.02) {
      float zs = wall + ZF + 0.24;
      float ys = ye + dy * zs;
      float xs = dx * zs - cx;
      float H = Y_HEAD - Y_FEET;
      vec2 q = vec2(xs / H, (ys - Y_FEET) / H);
      if (zs < h.z && q.y > -0.01 && q.y < 1.01 && abs(q.x) < 0.37) {
        float cell = mod(ci + 64.0, ${f(SAINT_CELLS)});
        vec2 tuv = vec2((cell + clamp(q.x / 0.75 + 0.5, 0.004, 0.996)) / ${f(SAINT_CELLS)}, clamp(1.0 - (q.y * 0.94 + 0.03), 0.002, 0.998));
        saint = textureLod(uSaints, tuv, 0.0);
        // (the texture's g is the figure's cover, softened: 0.5 on the outline, 0.18 a texel across it)
        float fw = max(zs / (FOCAL * uCol.y) / H * 962.0 * 0.18 * 0.6, 0.002);
        alphaSaint = smoothstep(0.5 - fw, 0.5 + fw, saint.g);
        saintUv = tuv; saintId = ci * 11.0 + 3.0;
      }
    }
  }

  vec3 col = vec3(0.0);
  float zHit = h.z;
  bool front = h.z < BIG;
  vec3 P = vec3(dx, dy, 1.0) * h.z + vec3(0.0, ye, 0.0);
  float foot = h.z / (FOCAL * uCol.y);          // metres to a device pixel at the hit (more where the face turns away, below)

  // =========================== what lies behind the front ===========================
  vec3 back = vec3(0.0);
  float backFloor = 0.0;     // the least luminance the ground behind may have (for the labels' ink)
  if (!front || alphaSaint > 0.0) {
    Hit g;
    g.z = BIG; g.n = vec3(0.0, 0.0, -1.0); g.mat = 0.0; g.uv = vec2(0.0); g.id = 0.0; g.aux = 0.0;
    float yAtFront = ye + dy * (wall + ZF);
    if (yAtFront < Y_COL + 0.02 && yAtFront > Y_PAVE - 0.5) {
      // ---- through a bay: the colonnade's section, and the rows behind
      int gs; float ga;
      hitProfile(${I_SECTION[0]}, ${I_SECTION[1]}, dy, ye, wall, g, gs, ga);
      vec3 gn = vec3(0.0, 1.0, 0.0);
      if (gs >= 0) {
        vec4 sgm = PF[gs];
        vec2 tn2 = normalize(vec2(sgm.z - sgm.x, sgm.w - sgm.y));   // along the segment in (z, y)
        vec2 nn = vec2(-tn2.y, tn2.x);                               // (nz, ny)
        float bulge = PA[gs].y;
        if (bulge != 0.0) { float a = bulge * (ga - 0.5); float c = cos(a), sn = sin(a); nn = vec2(c * nn.x - sn * nn.y, sn * nn.x + c * nn.y); }
        if (nn.x * 1.0 + nn.y * dy > 0.0) nn = -nn;
        gn = vec3(0.0, nn.y, nn.x);
        g.mat = PA[gs].x;
        g.n = gn;
        g.uv = vec2(dx * g.z, PA[gs].z + ga * length(vec2(sgm.z - sgm.x, sgm.w - sgm.y)));
        g.id = float(gs) + 40.0;
      }
      for (int k = 1; k < 4; k++) {
        float zk = wall + ROWZ[k];
        if (zk - 2.0 > g.z) break;
        float scale = ROWRAD[k] / RAD;
        float xi = floor((dx * zk / scale - uCol.x) / SP + 0.5);
        float xk = (uCol.x + xi * SP) * scale;
        hitColumn(dx, dy, ye, xk, zk, ROWR[k], xi * 7.0 + 1.0 + float(k) * 100.0, g);
      }
      // shade it: the shade of a deep colonnade, open to the sky on both sides
      vec3 Q = vec3(dx, dy, 1.0) * g.z + vec3(0.0, ye, 0.0);
      float din = Q.z - (wall + ZF);                 // how far in from the square
      float dout = (wall + Z_OUT) - Q.z;             // how far in from the far side
      float gfoot = g.z / (FOCAL * uCol.y);
      if (g.mat == M_FAR || g.mat == M_OUT) {
        // the far side in daylight: a pale plastered wall and the paving before it, soft with distance; nothing
        // in it moves
        float hgt = Q.y;
        vec3 fw = L.far * mix(vec3(0.6, 0.57, 0.5), vec3(0.7, 0.675, 0.615), smoothstep(-0.5, 11.0, hgt));
        fw *= 0.95 + 0.07 * fbm3(vec2(Q.x * 0.23, hgt * 0.11) + 3.0);
        // the wall's foot darker where rain splashes, and the open street's light on the ground
        fw *= 1.0 - 0.12 * exp(-max(hgt - Y_PAVE, 0.0) / 0.9);
        if (g.mat == M_OUT) fw = L.far * vec3(0.44, 0.44, 0.435) * (0.92 + 0.1 * fbm3(Q.xz * 0.9));
        back = fw;
      } else {
        vec3 n = g.n;
        float open1 = exp(-max(din, 0.0) / 8.0), open2 = exp(-max(dout, 0.0) / 8.0);
        // light from the square on faces turned to it, from the far side on faces turned away; and the stone's own
        // glow, warm, which fills a pale colonnade
        float f1 = pow(max(0.0, -n.z), 0.8), f2 = pow(max(0.0, n.z), 0.8);
        vec3 glow = L.sky * vec3(1.05, 1.0, 0.93) * L.inside;
        vec3 E = L.sky * (0.78 * open1 * f1 + 0.7 * open2 * f2) + glow * (0.36 + 0.12 * (open1 + open2));
        // the floor takes the sky near the edges; the ceilings take the floor's light
        if (n.y > 0.5) E = L.sky * (0.3 + 0.62 * (open1 + open2)) + glow * 0.16;
        if (n.y < -0.3) E = L.ground * (1.3 + 1.3 * (open1 + open2)) + glow * 0.26;
        // faces turned along the colonnade see only its own stone
        E *= 1.0 - 0.12 * abs(n.x);
        vec3 alb = vec3(0.545, 0.492, 0.428);
        float kq = mix(0.55, 1.0, quiet) * clamp(1.4 - gfoot * 300.0, 0.25, 1.0);
        if (g.mat == M_SHAFT) {
          float r = g.aux;
          float y = g.uv.y;
          float di = floor((y - Y_SHAFT0) / DRUM + 0.1 * (hash11(g.id + floor((y - Y_SHAFT0) / DRUM)) - 0.5));
          Stone st = travertine(vec2(g.uv.x * r, y), g.id + di * 3.3, gfoot, kq);
          alb *= st.alb * (1.0 - 0.4 * st.cav);
          float jy = (y - Y_SHAFT0) / DRUM - 0.1 * (hash11(g.id + di) - 0.5);
          float e = (fract(jy) < 0.5 ? fract(jy) : fract(jy) - 1.0) * DRUM;
          if (y > Y_SHAFT0 && y < Y_SHAFT1) alb *= 1.0 - 0.22 * joint(e, 0.002, gfoot) * clamp(1.5 - gfoot * 150.0, 0.0, 1.0);
          // the column's foot stands in the floor's light, its head in the ceiling's shade
          E *= 0.86 + 0.14 * smoothstep(Y_COL, Y_COL - 5.0, y);
        } else if (g.mat == M_BOX) {
          Stone st = travertine(g.uv, g.id, gfoot, kq);
          alb *= st.alb * (1.0 - 0.3 * st.cav);
        } else if (g.mat == M_FLOOR) {
          // the paving inside: travertine flags along the rows, small dark setts between (quiet with distance)
          vec2 fq = Q.xz - vec2(0.0, wall);
          float kf = clamp(1.3 - gfoot * 40.0, 0.0, 1.0);
          float band = 0.0;
          for (int k = 0; k < 4; k++) band = max(band, 1.0 - smoothstep(1.02, 1.08, abs(fq.y - ROWZ[k])));
          vec2 sq = fq / 0.115;
          float sett = hash12(floor(sq + vec2(0.5 * mod(floor(sq.y), 2.0), 0.0)));
          vec3 setts = vec3(0.3, 0.295, 0.29) * (0.82 + 0.36 * mix(0.5, sett, kf));
          vec2 sf = abs(fract(sq + vec2(0.5 * mod(floor(sq.y), 2.0), 0.0)) - 0.5);
          setts *= 1.0 - 0.3 * kf * smoothstep(0.4, 0.5, max(sf.x, sf.y));
          Stone st = travertine(fq.yx * vec2(1.0, 1.0), 77.0 + floor(fq.x / 1.9), gfoot * 3.0, kq);
          alb = mix(setts, alb * st.alb, band);
        } else if (g.mat == M_CEIL) {
          // plastered vaults and stone beams: plain, a little warm from the floor
          alb = vec3(0.6, 0.545, 0.47) * (0.95 + 0.1 * vnoise(vec2(Q.x * 0.9, Q.z * 0.9)));
          // soot and damp in long stains along the vault
          alb *= 1.0 - 0.14 * mix(0.6, 1.0, quiet) * smoothstep(0.45, 0.8, fbm3(vec2(Q.x * 0.35, Q.z * 0.8) + 9.0));
        }
        // where a column meets the floor and a beam meets a column: the corner's own shade
        float corner = 1.0 - 0.3 * exp(-max(Q.y, 0.0) / 0.25) * step(0.5, abs(g.mat - M_FLOOR)) - 0.22 * exp(-max(Y_COL - Q.y, 0.0) / 0.5) * step(Q.y, Y_COL);
        back = alb * E * corner;
        // the air of the colonnade: a pale veil with depth, so the far rows sit back
        float veil = 1.0 - exp(-max(din, 0.0) / 70.0);
        back = mix(back, L.sky * vec3(0.5, 0.48, 0.45), veil);
      }
      // the bay goes quieter under photographs: its lights and darks drawn toward the stone's own middle tone
      vec3 mid = vec3(0.545, 0.492, 0.428) * L.sky * 0.5;
      back = mix(mid, back, mix(0.62, 1.0, quiet));
      backFloor = 0.205;
    } else if (yAtFront >= Y_CORNICE) {
      // ---- over the cornice: the sky; at the eye's level the far arm of the colonnade, standing in the square's
      // air; and in front of both, riding the page, the fronds' depth (nothing else of what lies beyond the
      // balustrade is ever seen: _rome-head.ts)
      float inR = uCol.w > 0.0 ? 1.0 - smoothstep(uCol.w + 30.0, uCol.w + 250.0, p.x) : 0.0;
      // the fronds' depth: the stand that rises from behind the rail, and the cover out of Jerusalem where that is the
      // fronds. It is the same for a place on the page whatever the eye's height or the hour, so it is shaded once
      // for each row of the page as the row comes into the band and kept (MASS_FS below; _rome-shaft.ts keeps the ring)
      vec4 fd = vec4(0.0);
      float skyA = uHead.x > 0.5 ? step(uCov.y, docY) : 1.0;
      if (uRing.z > 0 && (docY > uHead.w - 8.0 || (uHead.x > 0.5 && docY < uCov.w + 6.0)))
        fd = texelFetch(uMass, ivec2(int(gl_FragCoord.x), (uRing.x + uRing.y - 1 - int(gl_FragCoord.y)) % uRing.z), 0);
      // the far arm, on the page behind that depth (farArmAt): one more layer of what rides the page here
      if (uArm.y > 0) {
        int j = uRing.x + uRing.y - 1 - int(gl_FragCoord.y) - uArm.x;
        if (j >= 0 && j < uArm.y) {
          vec4 arm = texelFetch(uArmTex, ivec2(int(gl_FragCoord.x), j), 0);
          fd = vec4(fd.rgb + (1.0 - fd.a) * arm.rgb, fd.a + (1.0 - fd.a) * arm.a);
        }
      }
      // The sky and the far arm (farView). Between uFarY's lines they are the fixed canvas's (FAR, under this one):
      // this canvas is clear there wherever none of the fronds' depth is, and shades the far view only where a
      // blade's edge shares a pixel with it (taken out again at the end). And on a page with that canvas nothing is
      // shaded behind the depth where the depth is whole, anywhere (it was, and showed nowhere).
      bool farHere = docY >= uFarY.x && docY < uFarY.y;
      if (farHere && !front && fd.a <= 0.0 && alphaSaint <= 0.0) { o = vec4(0.0); return; }
      vec3 sk = vec3(0.0);
      if (!(uFarY.z > 0.5 && fd.a >= 1.0)) sk = farView(rd, lw, t * move);
      outA = fd.a + (1.0 - fd.a) * skyA;
      back = (fd.rgb + sk * (1.0 - fd.a) * skyA) / max(outA, 1e-4);
      backFloor = 0.25 * inR;
      if (farHere) { farT = (1.0 - fd.a) * skyA; farSky = sk; }
    } else {
      back = vec3(0.545, 0.492, 0.428) * L.sky * 0.4;
    }
  }

  // =========================== the front ===========================
  if (front && h.mat > 0.0) {
    vec3 n = h.n;
    float mat = h.mat;
    vec2 uv = h.uv;
    float id = h.id;
    if (seg >= 0) {
      vec4 sgm = PF[seg];
      vec2 tn2 = normalize(vec2(sgm.z - sgm.x, sgm.w - sgm.y));
      vec2 nn = vec2(-tn2.y, tn2.x);
      float bulge = PA[seg].y;
      if (nn.x + nn.y * dy > 0.0) nn = -nn;
      if (bulge != 0.0) { float a = bulge * (segAt - 0.5); float c = cos(a), sn = sin(a); nn = vec2(c * nn.x - sn * nn.y, sn * nn.x + c * nn.y); }
      n = vec3(0.0, nn.y, nn.x);
      mat = PA[seg].x;
      uv = vec2(P.x, PA[seg].z + segAt * length(vec2(sgm.z - sgm.x, sgm.w - sgm.y)));
      id = float(seg);
    }
    float kq = mix(0.8, 1.0, quiet);
    vec3 alb = vec3(0.545, 0.492, 0.428);
    float cav = 0.0, lift = 0.0;
    float y = P.y;
    foot /= clamp(abs(dot(n, normalize(rd))), 0.22, 1.0);
    float soot = 0.0;       // dark crust where rain does not reach
    float wash = 0.0;       // where it runs
    float skyVis = 1.0;     // how much of the sky this place sees
    float occl = 1.0;       // close shade (joints, corners)

    if (mat == M_SHAFT) {
      float r = h.aux;
      float arc = uv.x * r;
      if (y >= Y_SHAFT0 && y < Y_SHAFT1) {
        // drums: 3 1/2 to 4 1/3 palmi, every other one in two halves with an upright joint
        float jit = 0.1;
        float k0 = floor((y - Y_SHAFT0) / DRUM);
        float kk = k0;
        float lo = (k0 + jit * (hash11(id + k0) - 0.5)) * DRUM + Y_SHAFT0;
        if (y < lo) { kk = k0 - 1.0; }
        float hi = (kk + 1.0 + jit * (hash11(id + kk + 1.0) - 0.5)) * DRUM + Y_SHAFT0;
        if (y >= hi) { kk += 1.0; }
        lo = (kk + jit * (hash11(id + kk) - 0.5)) * DRUM + Y_SHAFT0;
        hi = (kk + 1.0 + jit * (hash11(id + kk + 1.0) - 0.5)) * DRUM + Y_SHAFT0;
        if (kk <= 0.0) lo = Y_SHAFT0 - 1.0;
        float did = id + kk * 3.3;
        float halves = step(0.5, mod(kk, 2.0));
        float ja = hash11(did * 1.7) * 6.2832;
        float da = mod(uv.x - ja + 3.14159, 3.14159) ;
        da = min(da, 3.14159 - da) * r;      // metres along the face to the upright joint
        if (halves > 0.5 && mod(uv.x - ja + 3.14159, 6.2832) > 3.14159) did += 0.47;
        Stone st = travertine(vec2(arc, y), did, foot, kq);
        alb *= st.alb; cav = st.cav; lift = st.lift;
        // patches let in where the stone failed
        vec2 pt = tassello(vec2(arc, y), did);
        if (pt.x > 0.5) {
          Stone sp = travertine(vec2(arc, y) * 1.07 + 3.0, did + 19.0, foot, kq * 0.7);
          alb = vec3(0.545, 0.492, 0.428) * sp.alb * 1.07; cav = sp.cav * 0.5; lift = sp.lift * 0.5;
        }
        float pj = joint(pt.y, 0.0008, foot) * step(abs(pt.y), 0.012);
        // the bed joints: a hairline, open in places, an arris spalled here and there
        float kb = y - lo < hi - y ? kk : kk + 1.0;
        float jn = textureLod(uDetail, vec2(arc * 0.31, kb * 0.37 + id * 0.11), 2.0).b;
        float ja2 = vnoise(vec2(arc * 37.0, kb * 7.0 + id));
        float spall = max(0.0, jn - 0.66) * 0.035 * smoothstep(0.5, 0.62, ja2) * (0.4 + 0.6 * vnoise(vec2(arc * 140.0, kb)));
        float e = min(y - lo, hi - y);
        float j = joint(e, 0.0009, foot) * (0.4 + 0.6 * smoothstep(0.3, 0.8, 0.5 * ja2 + 0.75 * jn));
        j = max(j, 0.5 * (1.0 - smoothstep(0.5 * spall, spall + 0.0006, e)) * step(0.0012, spall));
        float worn = (1.0 - smoothstep(0.0, 0.022, e)) * (0.35 + 0.65 * jn);
        float vj = halves * joint(da, 0.0009, foot) * step(lo + 0.004, y) * step(y, hi - 0.004) * (0.35 + 0.65 * smoothstep(0.3, 0.7, vnoise(vec2(y * 31.0, kk + id))));
        occl *= 1.0 - 0.6 * max(max(j, vj), 0.55 * pj) * mix(0.7, 1.0, quiet);
        // an arris turned up catches the sky, one turned down loses it
        lift += (y - lo < hi - y ? 0.14 : -0.12) * worn * (1.0 - j) * kq;
        // rain runs down the shaft in long faint streaks; under the capital it does not reach
        float st1 = vnoise(vec2(arc * 23.0 + id, y * 0.55)) * vnoise(vec2(arc * 6.0 + id * 3.0, y * 0.21 + 3.0));
        wash = smoothstep(0.28, 0.6, st1) * 0.5;
        soot = smoothstep(Y_SHAFT1 - 2.6, Y_SHAFT1, y) * 0.32 * (0.4 + 0.6 * vnoise(vec2(arc * 3.0 + id, y * 1.7)));
        // splash and hands at the foot
        soot += smoothstep(Y_SHAFT0 + 1.5, Y_SHAFT0, y) * 0.22 * vnoise(vec2(arc * 5.0, y * 3.0 + id));
      } else {
        // the base's and the capital's turned mouldings: one stone each
        float part = y < Y_SHAFT0 ? 0.0 : 1.0;
        Stone st = travertine(vec2(arc, y * (part > 0.5 ? 1.0 : 1.0)), id + 50.0 + part * 9.0, foot, kq);
        alb *= st.alb; cav = st.cav; lift = st.lift;
        if (part > 0.5) soot = 0.28 * (0.5 + 0.5 * vnoise(vec2(arc * 4.0, y * 9.0)));
        else soot = 0.14 * vnoise(vec2(arc * 6.0, y * 11.0));
        // the creases between the mouldings
        float e = min(min(abs(y - Y_TORUS), abs(y - Y_FILLET)), min(min(abs(y - Y_NECK), abs(y - Y_ANNULET)), min(abs(y - Y_ECHINUS), abs(y - Y_SHAFT1))));
        occl *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.012, e));
        // the echinus under the abacus, the torus on the plinth
        occl *= 1.0 - 0.3 * smoothstep(Y_ECHINUS, Y_ABACUS, y) - 0.25 * (1.0 - smoothstep(Y_PLINTH, Y_PLINTH + 0.07, y));
      }
      // under the cornice the sky is cut off
      skyVis = 1.0 - 0.26 * smoothstep(Y_CORONA - 5.5, Y_CORONA - 0.6, y);
    } else if (mat == M_BOX) {
      Stone st = travertine(uv, id, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      if (h.aux > 0.5) {
        // an abacus: in the entablature's shade, its lower arris worn
        skyVis = 0.7;
        soot = 0.25 * (0.5 + 0.5 * vnoise(uv * vec2(3.0, 9.0)));
        occl *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.02, Y_COL - y)) - 0.25 * (1.0 - smoothstep(0.0, 0.015, y - Y_ABACUS));
      } else {
        // a plinth: its top takes the sky, its foot the floor's dirt
        occl *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.025, y)) ;
        soot = 0.3 * smoothstep(0.2, 0.0, y) * (0.4 + 0.6 * vnoise(uv * vec2(7.0, 3.0)));
        lift += 0.12 * (1.0 - smoothstep(0.0, 0.02, Y_PLINTH - y));
      }
    } else if (mat == M_PED) {
      Stone st = travertine(uv, id, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      // a pedestal: a base and a cap moulding, the die between
      float d0 = y - (Y_CORNICE + 0.06), d1 = Y_RAIL1 - y;
      float band = (1.0 - smoothstep(0.26, 0.28, d0)) + (1.0 - smoothstep(0.3, 0.32, d1));
      occl *= 1.0 - 0.34 * (1.0 - smoothstep(0.0, 0.014, abs(d0 - 0.27))) - 0.4 * (1.0 - smoothstep(0.0, 0.014, abs(d1 - 0.31)));
      lift += 0.1 * band * (h.aux < 0.5 ? 1.0 : 0.0);
      // rain from the saint's feet and the cap: dark runs down the die
      float run = vnoise(vec2(uv.x * 17.0 + id, y * 0.8)) * vnoise(vec2(uv.x * 5.0 + id * 2.0, y * 0.3));
      soot = 0.5 * smoothstep(0.2, 0.52, run) * smoothstep(0.0, 0.5, d1) + 0.18;
      wash = 0.4 * smoothstep(0.3, 0.6, vnoise(vec2(uv.x * 11.0 + 5.0, y * 0.6)));
    } else if (mat == M_BALUSTER) {
      Stone st = travertine(uv, id, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      float u = h.aux;
      occl *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.012, min(min(abs(u - 0.085), abs(u - 0.13)), min(abs(u - 0.86), abs(u - 0.915)))));
      occl *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.08, u)) - 0.3 * smoothstep(0.86, 1.0, u);
      // between its neighbours a baluster sees less sky at its flanks
      skyVis = 0.9;
      soot = 0.42 * smoothstep(0.35, 0.8, vnoise(vec2(uv.x * 9.0 + id, y * 5.0))) + 0.25 * smoothstep(0.7, 1.0, u);
    } else if (mat == M_ENT || mat == M_DENTIL || mat == M_SOFFIT || mat == M_TOP || mat == M_BAL) {
      // blocks along the colonnade, each course its own lengths
      float course = y < Y_ARCH ? 1.0 : y < Y_FRIEZE ? 2.0 + floor((y - Y_ARCH) / 0.5305) : y < Y_CORNICE ? 5.0 : y < Y_BPLINTH ? 6.0 : 7.0;
      float bl = 1.05 + 0.75 * hash11(course * 3.7);
      float bo = hash11(course * 9.1) * 3.0;
      float bj = floor((uv.x + bo) / bl);
      float be = (fract((uv.x + bo) / bl) < 0.5 ? fract((uv.x + bo) / bl) : fract((uv.x + bo) / bl) - 1.0) * bl;
      float bid = course * 13.0 + bj * 1.7 + 200.0;
      Stone st = travertine(vec2(uv.x, mat == M_SOFFIT || mat == M_TOP ? P.z : y), bid, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      float vj = joint(be, 0.0008, foot) * (mat == M_SOFFIT || mat == M_TOP ? 0.0 : 1.0) * (0.45 + 0.55 * vnoise(vec2(y * 23.0, bj + course)));
      float hj = 0.0;
      if (y > Y_ARCH && y < Y_FRIEZE) { float e = (y - Y_ARCH) / 0.5305; hj = joint((fract(e) < 0.5 ? fract(e) : fract(e) - 1.0) * 0.5305, 0.0008, foot) * (0.45 + 0.55 * vnoise(vec2(uv.x * 19.0, course))); }
      occl *= 1.0 - 0.42 * max(vj, hj) * mix(0.7, 1.0, quiet);
      if (mat == M_DENTIL) {
        // the dentils: teeth, and the shade between and under them
        float pitch = 0.21;
        float tx = fract(uv.x / pitch);
        float aw = foot / pitch * 1.2;
        float gap = smoothstep(0.67, 0.67 + aw, tx) * (1.0 - smoothstep(1.0 - aw, 1.0, tx));
        // between two teeth: the band's own face set back in their shade, deeper toward the top
        float vy = clamp((y - (Y_FRIEZE + 0.12)) / 0.22, 0.0, 1.0);
        occl *= 1.0 - gap * (0.16 + 0.14 * vy);
        occl *= 1.0 - 0.07 * smoothstep(0.45, 0.67, tx) * (1.0 - gap);
        if (n.y < -0.5) occl *= 0.88;
        soot = 0.22 + 0.12 * gap;
      }
      if (mat == M_SOFFIT) {
        skyVis = 0.0;
        soot = 0.2 + 0.3 * smoothstep(0.3, 0.75, fbm3(vec2(uv.x * 1.3, P.z * 4.0)));
        // the drip's groove near the nose
        occl *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.02, abs(P.z - (wall + ZF - ${f(CORNICE_OUT - 0.2)}))));
      } else if (mat == M_TOP) {
        // tops: lichen, soot and standing damp
        float li = smoothstep(0.3, 0.7, fbm3(vec2(uv.x * 2.3, P.z * 6.0) + 4.0));
        alb = mix(alb, vec3(0.3, 0.3, 0.27), 0.55 * li);
        alb *= 0.82;
      } else if (mat == M_BAL) {
        float d0 = y - Y_CORNICE;
        soot = 0.25 + 0.3 * smoothstep(0.3, 0.7, vnoise(vec2(uv.x * 3.0, y * 4.0)));
        float run = vnoise(vec2(uv.x * 19.0, y * 0.9)) * vnoise(vec2(uv.x * 6.0 + 2.0, y * 0.33));
        soot += 0.35 * smoothstep(0.22, 0.5, run);
        if (y > Y_RAIL0) skyVis = 1.0; else occl *= 1.0 - 0.3 * exp(-max(d0 - 0.06, 0.0) / 0.05);
      } else {
        // the face under the cornice: the sky cut off from above, soot where no rain reaches, washed in runs
        float under = Y_CORONA - y;
        if (y < Y_CORONA) {
          skyVis = clamp(under / (under + 1.05), 0.0, 1.0) * 0.6 + 0.4;
          float sh = smoothstep(1.6, 0.0, under);
          soot = sh * (0.1 + 0.45 * smoothstep(0.3, 0.75, fbm3(vec2(uv.x * 1.3, y * 2.2)))) + 0.06;
          float run = vnoise(vec2(uv.x * 21.0, y * 0.5)) * vnoise(vec2(uv.x * 5.5 + 7.0, y * 0.18));
          wash = smoothstep(0.25, 0.55, run) * smoothstep(0.0, 1.2, under) * 0.7;
        } else {
          // the corona's own face and the cyma: washed pale, streaked from the top
          float run = vnoise(vec2(uv.x * 25.0, y * 1.1)) * vnoise(vec2(uv.x * 7.0 + 1.0, y * 0.4));
          soot = 0.4 * smoothstep(0.2, 0.5, run);
          wash = 0.5;
        }
        // the fasciae's and mouldings' creases
        float e1 = min(min(abs(y - (Y_COL + 0.4)), abs(y - (Y_COL + 0.8))), min(abs(y - Y_ARCH), abs(y - Y_FRIEZE)));
        occl *= 1.0 - 0.4 * (1.0 - smoothstep(0.0, 0.012, e1));
      }
    } else if (mat == M_STEP || mat == M_COPING) {
      // long stones, worn at the nose
      float course = floor((y - Y_PAVE) / ${f(ORDER.stepRise)} + 8.0);
      if (mat == M_COPING) course = 3.0;
      float bl = 1.5 + 0.8 * hash11(course * 5.3);
      float bo = hash11(course * 2.9) * 3.0;
      float fr = fract((uv.x + bo) / bl);
      float be = (fr < 0.5 ? fr : fr - 1.0) * bl;
      Stone st = travertine(vec2(uv.x, n.y > 0.5 ? P.z * 3.0 : y), course * 11.0 + floor((uv.x + bo) / bl) * 1.3 + 300.0, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      occl *= 1.0 - 0.42 * joint(be, 0.0009, foot) * (n.y < -0.2 ? 0.0 : 1.0) * (0.45 + 0.55 * vnoise(vec2(y * 31.0, course + uv.x))) * mix(0.7, 1.0, quiet);
      if (mat == M_STEP) {
        // the tread's nose polished pale by feet, the riser's foot dark
        float up = fract((y - Y_PAVE) / ${f(ORDER.stepRise)});
        if (n.y < 0.5) {
          occl *= 1.0 - 0.36 * (1.0 - smoothstep(0.0, 0.1, up)) * (0.6 + 0.4 * vnoise(vec2(uv.x * 9.0, course)));
          lift += 0.18 * smoothstep(0.82, 1.0, up);
          soot = 0.22 * vnoise(vec2(uv.x * 2.3, y * 9.0 + course));
        } else { lift += 0.1; }
      } else {
        soot = 0.2 + 0.3 * smoothstep(0.4, 0.8, vnoise(vec2(uv.x * 2.0, y * 6.0)));
        if (n.y < -0.2) { skyVis = 0.55; soot += 0.1; }
      }
    } else if (mat == M_RIVER) {
      // the Tiber's wall: travertine ashlar in level courses, long and short stones
      float cy = (Y_PAVE - 0.38 - y) / COURSE;
      // The join into Florence (_join.ts): the wall's last stones are its base course, a low course of long stones
      // standing proud of the wall, its top weathered to a slope that takes the sky, its foot undercut and turned
      // into its own shade (nothing pale lies under it to light it from below: it stands over the air).
      float down = y + (uLay.z - uLay.y) / mPx;     // metres above the foot (the water, where there is a river)
      float cyFoot = cy + down / COURSE;
      float gapUp = fract(cyFoot - ${f(LIP.height)} / COURSE) * COURSE;   // from the lip's top up to the wall's next bed joint
      float lipH = ${f(LIP.height)} + (gapUp < ${f(LIP.merge)} ? gapUp : 0.0);
      bool lip = uLip > 0.5 && uLip < 1.5 && down < lipH;
      if (lip) cy = floor(cyFoot) + 40.5;
      float course = floor(cy);
      float bl = (lip ? 2.1 : 1.0) * (1.05 + 0.9 * hash11(course * 4.3 + 0.7));
      float bo = hash11(course * 7.7) * 4.0;
      float bj = floor((uv.x + bo) / bl);
      // the upright joints not quite evenly spaced
      float x0 = (bj + 0.2 * (hash12(vec2(bj, course)) - 0.5)) * bl, x1 = (bj + 1.0 + 0.2 * (hash12(vec2(bj + 1.0, course)) - 0.5)) * bl;
      float xx = uv.x + bo;
      if (xx < x0) { bj -= 1.0; x1 = x0; x0 = (bj + 0.2 * (hash12(vec2(bj, course)) - 0.5)) * bl; }
      else if (xx >= x1) { bj += 1.0; x0 = x1; x1 = (bj + 1.0 + 0.2 * (hash12(vec2(bj + 1.0, course)) - 0.5)) * bl; }
      float bid = course * 17.0 + bj * 2.3 + 500.0;
      Stone st = travertine(vec2(uv.x, y), bid, foot, kq);
      alb *= st.alb; cav = st.cav; lift = st.lift;
      float chipn = textureLod(uDetail, vec2(uv.x * 0.8, y * 0.8) + hash11(bid), 1.0).b;
      float ey = min(fract(cy), 1.0 - fract(cy)) * COURSE;
      float ex = min(xx - x0, x1 - xx);
      float e = min(ex, ey);
      // tight joints, their darkness wandering; an arris broken away here and there
      float jw = 0.4 + 0.6 * smoothstep(0.3, 0.8, vnoise(vec2(uv.x * 7.0 + course, y * 9.0)));
      float spall = max(0.0, chipn - 0.66) * 0.07;
      float j = max(joint(e, 0.0012, foot) * jw, 0.7 * (1.0 - smoothstep(0.6 * spall, spall + 0.0008, e)) * step(0.0015, spall));
      occl *= 1.0 - 0.5 * j * mix(0.7, 1.0, quiet);
      float worn = (1.0 - smoothstep(0.0, 0.03, e)) * (0.3 + 0.7 * chipn);
      lift += (fract(cy) > 0.5 ? 0.12 : -0.1) * worn * step(ey, ex) * kq;
      // each stone's face a little proud or shy of its neighbours, and its own tone
      lift += (hash11(bid * 3.1) - 0.5) * 0.05 * kq;
      alb *= 1.0 + 0.1 * kq * (hash11(bid * 5.7) - 0.5);
      // the river's damp: thin runs from the coping and from open joints, a darker foot, a green line where the
      // water stands
      float below = Y_PAVE - 0.38 - y;              // metres under the coping
      float runs = smoothstep(0.62, 0.9, vnoise(vec2(uv.x * 14.0, 3.0))) * exp(-below / (0.5 + 1.6 * hash11(floor(uv.x * 14.0))));
      runs *= 0.5 + 0.5 * vnoise(vec2(uv.x * 60.0, y * 2.0));
      float river = uLip > 0.5 ? 0.0 : 1.0;
      soot = 0.16 + 0.42 * runs + river * 0.34 * smoothstep(1.2, 0.0, down) * (0.55 + 0.45 * fbm3(vec2(uv.x * 0.9, y * 2.0)));
      soot += 0.16 * smoothstep(0.45, 0.75, fbm3(vec2(uv.x * 0.45, y * 0.7) + 11.0));
      wash = 0.22 * smoothstep(0.5, 0.8, fbm3(vec2(uv.x * 0.9 + 9.0, y * 1.1)));
      alb = mix(alb, alb * vec3(0.84, 0.93, 0.76), river * smoothstep(0.7, 0.0, down) * (0.3 + 0.4 * vnoise(vec2(uv.x * 2.1, y * 5.0))) * kq);
      // under the coping
      skyVis = 1.0 - 0.3 * exp(-max(Y_PAVE - 0.38 - y, 0.0) / 0.25);
      if (uLip > 0.5 && uLip < 1.5) {
        float BV = ${f(LIP.bevel)}, UN = ${f(LIP.under)};
        float up = lipH - down;                       // metres under the lip's top (over it: negative)
        // the wall's last course sits on the lip: a tight joint, and the wall's foot a little in the damp of it
        occl *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.003 + foot, abs(up))) * mix(0.7, 1.0, quiet);
        // (and the shade the wall's face keeps where the lip's top meets it)
        occl *= 1.0 - 0.1 * smoothstep(-0.03, 0.0, up) * step(up, 0.0);
        soot += 0.14 * smoothstep(-0.16, 0.0, up) * step(up, 0.0) * (0.4 + 0.6 * vnoise(vec2(uv.x * 5.0, 2.0)));
        if (lip) {
          // the weathering: the top's slope to the sky, worn (it is not ruled: its arris wanders by a few mm)
          float wob = 0.004 * (vnoise(vec2(uv.x * 3.1, 7.0)) - 0.5);
          float slope = 1.0 - smoothstep(BV - 0.002 + wob, BV + 0.002 + wob, up);
          lift += 1.25 * slope;
          wash += 0.5 * slope;
          alb *= 1.0 + 0.09 * slope;
          // the face, proud of the wall: cleaner than the wall over it, rain-washed
          soot *= 0.75;
          // the arris between slope and face, catching the light for a few mm
          lift += 0.5 * (1.0 - smoothstep(0.0, 0.004, abs(up - BV - wob)));
          // the undercut: the foot turned in and down, into its own shade
          float under = 1.0 - smoothstep(0.0, UN, down);
          lift -= 1.5 * under * under;
          skyVis *= 1.0 - 0.3 * under;
          occl *= 1.0 - 0.42 * under * under;
          soot += 0.25 * under;
        }
      }
    }

    // weather on the stone: soot greys and browns it, rain's runs bleach it
    float kw = mix(0.6, 1.0, quiet);
    alb = mix(alb, alb * vec3(0.66, 0.63, 0.58), clamp(soot, 0.0, 1.0) * 0.6 * kw);
    alb = mix(alb, alb * vec3(1.1, 1.1, 1.09) + 0.02, clamp(wash, 0.0, 1.0) * 0.5 * kw * (1.0 - 0.6 * soot));
    alb *= 1.0 - 0.42 * cav;

    // ---- the light on it: the whole sky from above (and from the open square in front), the sun behind the
    // cloud as a broad soft lobe, the paving's light from below
    vec3 nn = normalize(n + vec3(0.0, lift * 0.9, 0.0));
    float skyUp = 0.5 + 0.5 * nn.y;
    // a face in the colonnade's front sees the square's sky in front of it, less at its flanks
    float open = 0.42 + 0.58 * pow(max(0.0, -nn.z), 0.85);
    if (nn.y > 0.5) open = 1.0;
    vec3 E = L.sky * mix(0.5, 1.0, skyUp) * open * skyVis;
    E += L.sun * 3.2 * pow(max(0.0, (dot(nn, L.sunDir) + 0.35) / 1.35), 1.6) * skyVis;
    E += L.ground * (0.5 - 0.5 * nn.y) * 1.25 + L.ground * 0.3;
    // what is turned down is lit by the pale stone under it as well as by the square
    E += L.sky * 0.26 * max(0.0, -nn.y);
    // the flank turned into the bay takes the colonnade's own shade
    if (mat == M_SHAFT) E *= 1.0 - 0.2 * smoothstep(0.2, 1.0, abs(nn.x));
    // the overcast's light, thicker and thinner in broad slow patches (still where the page is still)
    float breath = fbm3(vec2(P.x * 0.05 + t * 0.012, docY * 0.0003 - t * 0.008));
    E *= 1.0 + 0.05 * move * (breath - 0.5) * 2.0;
    col = alb * E * occl;
  }

  // ---- a saint: weathered travertine, a mass against the sky with soft form
  if (alphaSaint > 0.004) {
    float H = Y_HEAD - Y_FEET;
    vec2 ts = vec2(1.0 / (${f(SAINT_CELLS)} * 512.0), 1.0 / 1024.0);
    float hx0 = textureLod(uSaints, saintUv - vec2(ts.x * 1.5, 0.0), 0.0).r, hx1 = textureLod(uSaints, saintUv + vec2(ts.x * 1.5, 0.0), 0.0).r;
    float hy0 = textureLod(uSaints, saintUv + vec2(0.0, ts.y * 1.5), 0.0).r, hy1 = textureLod(uSaints, saintUv - vec2(0.0, ts.y * 1.5), 0.0).r;
    // the relief is about a quarter of the figure's height deep at its fullest
    float kz = 0.27 * H;
    vec2 grad = vec2(hx1 - hx0, hy1 - hy0) * kz / (3.0 * vec2(ts.x * ${f(SAINT_CELLS)} * 0.75 * H, ts.y * H / 0.94));
    vec3 n = normalize(vec3(-grad.x, -grad.y, -1.0));
    float zs = wall + ZF + 0.24;
    vec2 q = vec2(dx * zs - cx, ye + dy * zs - Y_FEET);
    float sfoot = zs / (FOCAL * uCol.y);
    // carved from three blocks: two bed joints, where they come on this figure
    float j1 = 0.31 + 0.08 * hash11(saintId), j2 = 0.63 + 0.07 * hash11(saintId + 3.0);
    float blockId = saintId + step(j1 * H, q.y) * 3.0 + step(j2 * H, q.y) * 5.0;
    Stone st = travertine(q + vec2(saintId, 0.0), blockId, sfoot, 0.85);
    vec3 alb = vec3(0.56, 0.505, 0.44) * st.alb;
    float shade = saint.b;                       // the traced shade: 0 the figure's light, 1 its deepest fold
    float core = smoothstep(0.4, 0.5, saint.a);  // a deep fold's own dark, with an edge
    float upf = smoothstep(-0.1, 0.75, n.y);     // turned up to the sky
    // weather: a dark crust where rain does not reach (the folds, under every overhang) and running down from it
    // in streaks with an edge to them; the crowns washed pale; lichen in spots on what is turned up
    float under = smoothstep(0.1, -0.5, n.y);
    float crust = clamp(0.8 * smoothstep(0.12, 0.6, shade) + 0.5 * under, 0.0, 1.0) * (0.4 + 0.6 * fbm3(q * vec2(4.0, 2.4) + saintId));
    float sx = q.x * 46.0 + saintId * 3.0 + 1.3 * vnoise(vec2(q.x * 7.0, q.y * 2.0));
    float streak = smoothstep(0.62, 0.7, vnoise(vec2(sx, q.y * 0.9))) * smoothstep(0.3, 0.6, vnoise(vec2(q.x * 5.0 + 3.0, q.y * 0.7 + saintId)));
    crust = clamp(crust + 0.55 * streak * (1.0 - 0.7 * upf) * smoothstep(0.03, 0.3, shade + 0.12), 0.0, 1.0);
    alb = mix(alb, alb * vec3(0.5, 0.485, 0.46), 0.8 * crust);
    alb = mix(alb, alb * 1.08 + 0.012, upf * (1.0 - crust) * 0.6);
    float lichen = smoothstep(0.6, 0.66, fbm3(q * 8.0 + 5.0)) * upf;
    alb = mix(alb, vec3(0.3, 0.31, 0.27), 0.34 * lichen);
    alb *= 1.0 - 0.42 * st.cav;
    float e = min(abs(q.y - j1 * H), abs(q.y - j2 * H));
    float jt = joint(e, 0.0012, sfoot) * (0.4 + 0.6 * vnoise(vec2(q.x * 21.0, saintId)));
    vec3 nl = normalize(n + vec3(0.0, st.lift * 0.8, 0.0));
    // seen against the sky: the sky from above on what is turned up to it, little from the front; the roof's
    // light from below
    vec3 E = L.sky * mix(0.2, 0.92, pow(0.5 + 0.5 * nl.y, 1.3)) * (0.62 + 0.38 * pow(max(0.0, -nl.z), 0.8));
    E += L.sun * 2.4 * pow(max(0.0, (dot(nl, L.sunDir) + 0.35) / 1.35), 1.6);
    E += L.ground * (0.5 - 0.5 * nl.y) * 0.7;
    // the traced shade is the light the folds keep from each other
    E *= (1.0 - 0.56 * smoothstep(0.0, 0.85, shade)) * (1.0 - 0.1 * core);
    vec3 sc = alb * E * (1.0 - 0.5 * jt);
    vec3 under0 = front && h.mat > 0.0 ? col : back;
    col = mix(under0, sc, alphaSaint);
  } else if (!(front && h.mat > 0.0)) {
    col = back;
  }

  // The rail's lines and the labels are read in dark ink on these pixels: 4.5:1 needs the ground no darker than a
  // luminance of about 0.24 (the caption's title, the lightest ink) in the rail's column and 0.2 under a label in
  // the bay. So the stone's darks (a joint, a pit, the cornice's shade) are held above that there, on a soft knee;
  // right of the rail's column they go as deep as the light makes them.
  bool stone = (front && h.mat > 0.0) || alphaSaint > 0.5;
  // (the labels in the photographs' column begin at its left edge and run some 330 px: they are covered too)
  float inRail = uCol.w > 0.0 ? 1.0 - smoothstep(uCol.w + 340.0, uCol.w + 540.0, p.x) : 0.0;
  // out: the darks held and the soft shoulder (finish), sRGB, and a still dither
  float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  col = finish(col, stone ? mix(0.12, 0.25, inRail) : backFloor) + dither;
  // ?join=mist (_join.ts): the wall's foot is lost in the evening's mist off the river. Aerial perspective on the
  // stone as painted: over its last hundred px the joints and pits go first (the stone toward its own mean tone),
  // then its colour, into the haze's top tone, through a bank whose top rises and falls across the window (asked
  // only on these rows). The last rows are that tone exactly, with no dither: the haze under them is one flat colour.
  // Still with the page: a function of the place on the page alone.
  float mistD = uLay.z - docY;                   // css px above the wall's end
  // (left of the rail's text's right edge there is no photograph: there the bank may stand higher up the bare stone)
  float mistUp = uCol.w > 0.0 ? 1.0 - smoothstep(uCol.w - ${f(MIST.railIn + MIST.railEase)}, uCol.w - ${f(MIST.railIn)}, p.x) : 0.0;
  float mistReach = ${f(MIST.reach)} + ${f(MIST.rail)} * mistUp;
  if (uLip > 1.5 && mistD < mistReach) {
    // The bank's top is not a level: one slow swell across the window (two sines, some 1,060 and 610 px long: the
    // same swell _join.ts gives the haze under the wall, so where the mist stands high on the stone it is deep under
    // it), with the smaller banks on it; and its edge is soft by a width that changes along it.
    float swell = pow(0.5 + 0.5 * (0.85 * sin(p.x / ${f(MIST.swell[0])} + ${f(MIST.swell[1])}) + 0.15 * sin(p.x / ${f(MIST.swell[2])} + ${f(MIST.swell[3])})), 1.4);
    float bank = smoothstep(0.2, 0.8, 0.6 * vnoise(vec2(p.x / ${f(MIST.bank)}, 3.7)) + 0.4 * vnoise(vec2(p.x / ${f(MIST.bank * 0.34)} + 5.0, mistD / 70.0)));
    float c = (${f(MIST.low)} + ${f(MIST.relief)} * (0.84 * swell + 0.16 * bank)) * (1.0 - mistUp) + ${f(MIST.rail + 40)} * mistUp;
    float soft = mix(${f(MIST.soft)}, ${f(MIST.soft * 2.3)}, vnoise(vec2(p.x / 300.0 + 4.0, 1.3))) + 22.0 * mistUp;
    float lo = max(c - soft, 2.0), hi = min(c + soft, mistReach - 1.0);
    float wisp = vnoise(vec2(p.x / 140.0 + 9.0, mistD / 26.0));
    float m = 1.0 - smoothstep(lo, hi, mistD);
    m = pow(m, mix(0.75, 1.35, mix(wisp, 0.4, mistUp)));
    // thin veils of it higher on the stone: long, level, a few of them, gone by the plain margin under the photographs
    // (none in the rail's column: its lines are read there)
    float veil = smoothstep(0.5, 0.85, vnoise(vec2(p.x / 260.0 + 2.0, mistD / 48.0))) * (1.0 - smoothstep(${f(MIST.reach - 32)}, ${f(MIST.reach)}, mistD)) * (1.0 - mistUp);
    m = 1.0 - (1.0 - m) * (1.0 - ${f(MIST.veil)} * veil);
    // (the bank is lit by what it lies against: a little of the stone's tone is left in it, less and less down to the
    // wall's end, where it is the haze's top tone exactly; so a deep bank is a slope too, not a flat)
    float body = 1.0 - ${f(MIST.warm)} * smoothstep(0.0, 120.0, mistD);
    // (the detail goes first: the joints and the pits, which are the stone's darks, are lifted to its mean luminance
    // in the haze's own hue (MIST_LIFT: so the bank's top goes from the stone's colour toward the mist's, with no warm
    // band between; without ?mist=new they are lifted to the stone's mean tone) before a third of the colour has gone, and begin to
    // go a little above the bank; its lights are left as they are)
    float m1 = max(smoothstep(0.0, 0.3, m), 0.6 * (1.0 - smoothstep(hi - 4.0, min(hi + 30.0, mistReach), mistD)));
    vec3 mean = vec3(${MIST_LIFT.map((v) => f(v / 255)).join(', ')});
    col = mix(col, max(col, mean), m1);
    col = mix(col, vec3(${MIST.haze.map((v) => f(v / 255)).join(', ')}), m * body);
  }
  if (front && h.mat > 0.0) outA = 1.0;
  else if (farT > 0.0) {
    // What of this pixel is the far view's is the fixed canvas's to show, under this one. It is taken out here as
    // that canvas paints it (the same finish, the same dither), so the two together are the one picture, to the
    // rounding of two canvases. (Where a pale blade crosses the far arm's shade, what is left can be more than the
    // blade's own cover: light added to what is under it.)
    farT *= 1.0 - alphaSaint;
    o = vec4(col * outA - farT * (finish(farSky, backFloor) + dither), outA - farT);
    return;
  }
  o = vec4(col * outA, outA);
}`;

/**
 * The far view as a pass of its own (FAR): the sky and the far arm, for a canvas fixed to the window (_rome-shaft.ts
 * has why). The same farView, light, finish and dither as WORLD's, pixel for pixel: WORLD leaves clear what this
 * paints.
 */
export const FAR_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform vec2 uRes;      // css px: the window's width and height
uniform vec4 uView;     // scrollY; the window's height; how many rows WORLD's dither stands over this canvas's (device px); the clock (s)
uniform vec4 uLay;      // as WORLD's (the stylobate and the scale are read)
uniform vec4 uCol;      // as WORLD's (device px per css px and the rail's right edge are read)
uniform vec4 uStill;    // as WORLD's
uniform vec4 uLightY;   // as WORLD's
uniform vec3 uSun[3];   // as WORLD's
uniform vec4 uDbg;      // as WORLD's
uniform sampler2D uFar; // as WORLD's
${NOISE}
${CONSTS}${COLOUR}${BALUSTER}${LIGHT}${FAR_VIEW}
void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uRes;      // window px
  float docY = p.y + uView.x;
  float s = uLay.w;
  float ye = (uLay.y - (uView.x + 0.5 * uView.y)) / (PXM * s);
  vec3 rd = vec3((p.x - 0.5 * uRes.x) / FOCAL, -(p.y - 0.5 * uView.y) / FOCAL, 1.0);
  vec3 lw = lightWeights(docY);
  float move = 1.0 - smoothstep(uStill.x, uStill.y, docY) * (1.0 - smoothstep(uStill.z, uStill.w, docY));
  vec3 sk = farView(rd, lw, uView.w * move);
  float inR = uCol.w > 0.0 ? 1.0 - smoothstep(uCol.w + 30.0, uCol.w + 250.0, p.x) : 0.0;
  o = vec4(finish(sk, 0.25 * inR) + (hash12(gl_FragCoord.xy + vec2(0.0, uView.z)) - 0.5) / 255.0, 1.0);
}`;
