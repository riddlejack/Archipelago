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
//             - over the cornice: the tiled roof, the outer balustrade beyond its ridge, and the sky, which is at
//               infinity; and, only when asked for (uDbg.y), the saints (outlines and shadow shapes traced from
//               Jack's frame, baked into uSaints as a relief).
//           Lit by an overcast sky from above (no sun's shadow: the record has the morning at 99 to 100 percent
//           cloud), with the shade a deep colonnade has; three lights down the page (that morning, flat noon, the
//           evening of the bridge frame), each with the sun where _sun.ts puts it behind the cloud.
//
// Nothing here reads the clock except the cloud's drift and the light's slow breathing, and both are held still
// where the page says so (uStill). The camera's height comes from uView alone.

import { FOCAL_PX, PX_PER_M, WALL_M } from './_elevator';
import { CORNICE_OUT, DRUM, ORDER, RADIUS, RIVER_COURSE, ROWS, TAPER } from './_rome-data';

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
/** the roof: its eave behind the balustrade's walk, its ridge over the middle of the colonnade */
const Z_EAVE = ZF + 1.5;
const Y_EAVE = Y_CORNICE + 0.55;
const Z_RIDGE = R1 + ROWS[3].z / 2;
const Y_RIDGE = Y_EAVE + (Z_RIDGE - Z_EAVE) * Math.tan((15 * Math.PI) / 180);
const Z_FARBAL = zRow[3] + 0.55;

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
uniform vec4 uCol;      // the first near column's place across (m from the camera's axis); device px per css px; the quiet's floor; the right edge of the rail's text (css px; 0: no rail)
uniform vec4 uQuiet;    // document px: quiet comes in from x to y and goes from z to w
uniform vec4 uStill;    // document px: nothing moves between y and z (ramps x..y, z..w)
uniform vec4 uLightY;   // document px: morning until x, noon by y; noon until z, evening by w
uniform vec3 uSun[3];   // toward the sun (x right, y up, z into the picture): morning, noon, evening
uniform vec4 uP[${MAX_PHOTOS}]; // the photographs on the band: centre (band px), half width, half height
uniform int uNP;
uniform vec4 uDbg;      // x: a light pinned everywhere (1 morning, 2 noon, 3 evening; 0: the page's); y: 1 with the saints

${NOISE}
${PROFILE}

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
const float Z_EAVE = ${f(Z_EAVE)};
const float Y_EAVE = ${f(Y_EAVE)};
const float Z_RIDGE = ${f(Z_RIDGE)};
const float Y_RIDGE = ${f(Y_RIDGE)};
const float Z_FARBAL = ${f(Z_FARBAL)};
const float DRUM = ${f((DRUM[0] + DRUM[1]) / 2)};
const float COURSE = ${f(RIVER_COURSE)};
const float PED = 0.6;          // a pedestal's half width
const float BALN = 8.0;         // balusters between two pedestals

const float M_SHAFT = 1.0, M_BOX = 2.0, M_ENT = 3.0, M_DENTIL = 4.0, M_SOFFIT = 5.0, M_TOP = 6.0, M_BAL = 7.0, M_BALUSTER = 8.0,
  M_SAINT = 9.0, M_STEP = 10.0, M_COPING = 11.0, M_RIVER = 12.0, M_FLOOR = 13.0, M_CEIL = 14.0, M_OUT = 15.0, M_FAR = 16.0,
  M_ROOF = 17.0, M_FARBAL = 18.0, M_PED = 19.0;

vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 toLin(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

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

// a baluster's radius (metres) at u, 0 at its foot to 1 at its head
float balR(float u) {
  if (u < 0.085 || u > 0.915) return 0.105;
  if (u < 0.13) return 0.07;
  if (u > 0.86) return 0.078;
  if (u < 0.58) { float t = (u - 0.13) / 0.45; return 0.062 + 0.068 * pow(sin(3.14159 * pow(t, 0.72)), 0.9); }
  float t = (u - 0.58) / 0.28;
  return mix(0.062, 0.05, sin(3.14159 * t));
}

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
    return mix(hor, hor * vec3(0.9, 0.9, 0.91), smoothstep(0.0, -0.25, el));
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

float sdBox2(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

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
  vec3 lw = vec3(1.0 - smoothstep(uLightY.x, uLightY.y, docY), 0.0, smoothstep(uLightY.z, uLightY.w, docY));
  lw.y = 1.0 - lw.x - lw.z;
  if (uDbg.x > 0.5) lw = vec3(uDbg.x < 1.5 ? 1.0 : 0.0, uDbg.x > 1.5 && uDbg.x < 2.5 ? 1.0 : 0.0, uDbg.x > 2.5 ? 1.0 : 0.0);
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
      // ---- over the cornice: the roof, the outer balustrade beyond its ridge, the sky
      vec3 sk = skyAt(rd, t * move, lw);
      back = sk;
      // the outer balustrade, far: its plinth, its turned balusters with the sky between, its rail; pedestals, no saints
      float zfb = wall + Z_FARBAL;
      float yfb = ye + dy * zfb;
      if (yfb > Y_CORNICE && yfb < Y_RAIL1) {
        float xf = dx * zfb;
        float u = (yfb - Y_BPLINTH) / (Y_RAIL0 - Y_BPLINTH);
        float fpx = zfb / (FOCAL * uCol.y);
        float cov = 1.0;
        float shade = 1.0;
        float bayw = ${f(ROWS[3].centres)};
        float xp = abs(fract(xf / bayw + 0.5) - 0.5) * bayw;      // from the nearest pedestal's middle
        float ped = 1.0 - smoothstep(-fpx, fpx, xp - 0.62);
        if (u > 0.0 && u < 1.0) {
          float pitch = (bayw - 1.24) / 9.0;
          float xin = xp - 0.62;
          float xl = (fract(xin / pitch) - 0.5) * pitch;
          float r = balR(u);
          cov = (1.0 - smoothstep(-fpx, fpx, abs(xl) - r)) * step(0.0, xin);
          // a turned thing: bright where it faces the eye, falling off to its flanks
          shade = 0.78 + 0.22 * sqrt(max(0.0, 1.0 - (xl / max(r, 0.01)) * (xl / max(r, 0.01))));
          cov = max(cov, ped);
          shade = mix(shade, 1.0, ped);
        }
        // weather: the rail and the plinth streaked from above, each stone its own tone, lichen on the rail
        float blk = hash11(floor(xf / 1.3) + floor(yfb * 2.0) * 7.0);
        float wth = 0.9 + 0.12 * (blk - 0.5) + 0.12 * vnoise(vec2(xf * 1.3, yfb * 2.2)) - 0.14 * smoothstep(0.3, 0.6, vnoise(vec2(xf * 11.0, yfb * 0.6)));
        wth *= 1.0 + 0.07 * (vnoise(vec2(xf * 60.0, yfb * 70.0)) - 0.5);
        float rr = (yfb - Y_RAIL0) / (Y_RAIL1 - Y_RAIL0);
        float band = u > 1.0 ? 1.05 - 0.2 * (1.0 - smoothstep(0.0, 0.12, rr)) - 0.12 * (1.0 - smoothstep(0.0, 0.08, abs(rr - 0.62))) : u < 0.0 ? 0.93 - 0.14 * (1.0 - smoothstep(0.0, 0.06, -u)) : 1.0;
        vec3 stn = vec3(0.545, 0.492, 0.428) * (L.sky * 0.8 + L.ground * 0.3) * wth * shade * band;
        stn = mix(stn, sk, 0.2);     // the air between
        back = mix(back, stn, cov);
      }
      // the roof: two slopes of tile (flat pans, half-round covers over their joints), brown under grey lichen
      float tanr = (Y_RIDGE - Y_EAVE) / (Z_RIDGE - Z_EAVE);
      float zr = (ye - Y_EAVE + tanr * (wall + Z_EAVE)) / (tanr - dy);
      float zq = (Y_RIDGE + tanr * (wall + Z_RIDGE) - ye) / (dy + tanr);
      bool nearS = zr > wall + Z_EAVE && zr < wall + Z_RIDGE;
      bool farS = !nearS && zq > wall + Z_RIDGE && zq < wall + 2.0 * Z_RIDGE - Z_EAVE;
      if (nearS || farS) {
        float z = nearS ? zr : zq;
        vec3 Q = vec3(dx * z, ye + dy * z, z);
        float rf = z / (FOCAL * uCol.y);
        float up = abs(Q.z - wall - Z_RIDGE) / cos(atan(tanr));      // metres down the slope from the ridge
        // a course and a tile, and how much of each a device pixel covers (the slope is turned from the eye)
        float crs = 0.36, wid = 0.42;
        float grazing = abs(dy + (nearS ? -tanr : tanr)) / sqrt(1.0 + dy * dy);
        float fx = rf / wid;
        float fy = rf / max(grazing, 0.015) / crs;
        float kc = clamp(1.5 - fy * 2.2, 0.0, 1.0);
        float kx = clamp(1.5 - fx * 2.6, 0.0, 1.0);
        float txq = Q.x / wid;
        float col_ = floor(txq);
        float sx = fract(txq) - 0.5;
        // the cover tile over the joint of two pans: a half round 0.42 of the pitch wide
        float cw = 0.21;
        float onCover = 1.0 - smoothstep(cw - fx, cw + fx, abs(sx));
        float lane = col_ * 2.0 + onCover;             // covers and pans lap at their own places
        float so = up / crs + 0.61 * hash11(lane * 3.1 + 0.3);
        float row = floor(so);
        float sy = fract(so);
        float tile = hash12(vec2(lane, row));
        float tile2 = hash12(vec2(lane + 7.0, row * 3.0 + 1.0));
        // across: the cover's crown to the sky, its flanks turning away; the pan flat, darker under the covers'
        // edges; a hard line of shade where cover meets pan
        float u = sx / cw;
        float coverL = 0.7 + 0.38 * sqrt(max(0.0, 1.0 - u * u));
        float panL = 0.84 - 0.14 * (1.0 - smoothstep(cw, 0.36, abs(sx)));
        float prof = mix(panL, coverL, onCover);
        prof *= 1.0 - 0.5 * kx * (1.0 - smoothstep(0.0, 0.02 + fx, abs(abs(sx) - cw - 0.012)));
        // down the slope: each tile's butt end stands a finger proud of the next: its edge lit, a line of shade under it
        float lap = 1.0 - 0.46 * kc * (1.0 - smoothstep(0.0, 0.035 + fy, sy)) + 0.1 * kc * (1.0 - smoothstep(0.0, 0.05 + fy, 1.0 - sy));
        // old tile, every one its own brown, a few replaced; lichen in pale patches and specks; soot down the pans
        vec3 tc = mix(vec3(0.275, 0.195, 0.14), vec3(0.365, 0.265, 0.19), mix(0.5, tile, 0.75 * kx * kc));
        tc = mix(tc, vec3(0.31, 0.27, 0.215), 0.45 * fbm3(vec2(Q.x * 1.7, up * 2.1) + 7.0));
        tc = mix(tc, vec3(0.43, 0.3, 0.2), step(0.955, tile2) * kx * kc * 0.7);
        float lich = smoothstep(0.34, 0.7, 0.55 * fbm3(vec2(Q.x * 0.5, up * 0.65) + 2.0) + 0.45 * fbm3(vec2(Q.x * 2.9, up * 3.3) + 4.0));
        float kg = clamp(1.5 - rf * 60.0, 0.0, 1.0);
        float speck = smoothstep(0.6, 0.66, vnoise(vec2(Q.x * 23.0, up * 19.0) + 3.0)) * kg;
        tc = mix(tc, vec3(0.43, 0.42, 0.37), clamp(lich * 0.6 + 0.4 * speck * (0.3 + 0.7 * lich), 0.0, 1.0));
        tc *= 1.0 - 0.2 * (1.0 - onCover) * smoothstep(0.4, 0.7, vnoise(vec2(col_ * 3.7, up * 1.3)));
        // the clay's own grain
        tc *= 1.0 + 0.1 * kg * (vnoise(vec2(Q.x, up) * 170.0) - 0.5) + 0.08 * (vnoise(vec2(Q.x * 2.3, up * 1.7)) - 0.5);
        tc *= mix(0.86, prof, kx) * mix(0.97, lap, 1.0);
        // the ridge's own line of covers
        tc *= 1.0 + 0.12 * (1.0 - smoothstep(0.0, 0.16, up)) - 0.14 * (1.0 - smoothstep(0.0, 0.05, abs(up - 0.2)));
        vec3 nrm = normalize(vec3(0.0, 1.0, nearS ? -tanr : tanr));
        vec3 rc = tc * (L.sky * (0.9 + 0.1 * nrm.y) + L.sun * 2.4 * max(0.0, dot(nrm, L.sunDir)));
        rc = mix(rc, sk, 1.0 - exp(-(z - wall) / 70.0));
        back = rc;
      } else if (zr <= wall + Z_EAVE && dy < 0.0) {
        // the walk behind the balustrade and its gutter
        float zwk = (Y_CORNICE + 0.5 - ye) / dy;
        if (zwk > wall + ZF + 0.4 && zwk < wall + Z_EAVE + 0.3) {
          vec3 Q = vec3(dx * zwk, Y_CORNICE + 0.5, zwk);
          Stone st = travertine(Q.xz, 55.0 + floor(Q.x / 1.3), zwk / (FOCAL * uCol.y) * 3.0, 0.8);
          back = vec3(0.5, 0.455, 0.4) * st.alb * L.sky * 0.8 * (1.0 - 0.35 * smoothstep(wall + Z_EAVE - 0.35, wall + Z_EAVE, zwk));
        }
      }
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
      float course = floor(cy);
      float bl = 1.05 + 0.9 * hash11(course * 4.3 + 0.7);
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
      float down = y + (uLay.z - uLay.y) / mPx;     // metres above the water
      float below = Y_PAVE - 0.38 - y;              // metres under the coping
      float runs = smoothstep(0.62, 0.9, vnoise(vec2(uv.x * 14.0, 3.0))) * exp(-below / (0.5 + 1.6 * hash11(floor(uv.x * 14.0))));
      runs *= 0.5 + 0.5 * vnoise(vec2(uv.x * 60.0, y * 2.0));
      soot = 0.16 + 0.42 * runs + 0.34 * smoothstep(1.2, 0.0, down) * (0.55 + 0.45 * fbm3(vec2(uv.x * 0.9, y * 2.0)));
      soot += 0.16 * smoothstep(0.45, 0.75, fbm3(vec2(uv.x * 0.45, y * 0.7) + 11.0));
      wash = 0.22 * smoothstep(0.5, 0.8, fbm3(vec2(uv.x * 0.9 + 9.0, y * 1.1)));
      alb = mix(alb, alb * vec3(0.84, 0.93, 0.76), smoothstep(0.7, 0.0, down) * (0.3 + 0.4 * vnoise(vec2(uv.x * 2.1, y * 5.0))) * kq);
      // under the coping
      skyVis = 1.0 - 0.3 * exp(-max(Y_PAVE - 0.38 - y, 0.0) / 0.25);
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
  {
    bool stone = (front && h.mat > 0.0) || alphaSaint > 0.5;
    // (the labels in the photographs' column begin at its left edge and run some 330 px: they are covered too)
    float inRail = uCol.w > 0.0 ? 1.0 - smoothstep(uCol.w + 340.0, uCol.w + 540.0, p.x) : 0.0;
    float least = stone ? mix(0.12, 0.25, inRail) : backFloor;
    if (least > 0.0) {
      float lc = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float lf = pow(pow(lc, 4.0) + pow(least, 4.0), 0.25);
      col *= lf / max(lc, 1e-4);
    }
  }
  // out: a soft shoulder so the sky never clips, then sRGB and a still dither
  col = col / (1.0 + 0.12 * dot(col, vec3(0.3, 0.55, 0.15)) * dot(col, vec3(0.3, 0.55, 0.15)));
  col = toSrgb(clamp(col, 0.0, 1.0));
  col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;
