// The way up St Peter's dome, for the passage "Between the two shells" (_climb.ts): every place a foot goes, in metres,
// in the section's frame (x east of the dome's axis, y up from the basilica's floor, z north, away from the viewer),
// and the stairs drawn for them.
//
// WHERE HE STOPPED, and how I know. Three photographs, two places:
//  - "Inside the dome, looking down" (rome-first-20250414-002, 11:47:50): the camera is level with the tops of the
//    pendentives' mosaic roundels and looks down past the crossing's frieze to the floor, with a railed walkway curving
//    away at its own height. That is the gallery on the cornice at the foot of the drum, 53.36 m (175 ft) up on Pl. 22.
//  - "Rome from the top" (-003, 12:08:44) and "The square from the top" (-004, 12:12:08): both from the walkway round
//    the foot of the lantern, 106.58 m (350 ft) up on Pl. 24 and Pl. 22. The first looks north over the Vatican
//    Museums (the Cortile della Pigna and its great niche are in the frame), the second east down the nave's roof to
//    the square. So at the top he faces north, away from the viewer, then east.
//  No frame of his is from the roof terrace, so he walks across it without stopping.
//  Both frames from the top show a fully overcast sky; the phone frame under the dome at 10:38 shows no sunlit patch.
//
// WHAT IS FROM THE PLATES (Letarouilly 1882, see _climb-data.ts):
//  - the roof over the nave's vault (47.05 m, 47.95 m against the drum) and the drum's footing;
//  - the passage through the drum's footing at about 52 m: its floor, its two lintels (1.83 m of headroom: he ducks),
//    the small vaulted room between them, and the slope up to the gallery;
//  - the steps cut in the back of the inner shell from 86.65 m to 102.64 m, between the shells, and both shells'
//    curves: the space is 1 m wide at its foot and leans in with the dome, which is why he leans;
//  - the landing at 102.64 m, the walkway and its parapet at 106.58 m.
// WHAT IS PLACED BY ME, said here once: the three spiral stairs (in the footing from the roof, in the drum from 52 m
// to 86.65 m, and through the ring under the lantern). The real ones are in the piers and the wall beyond this plane;
// they are drawn as cutaways where they fit. On the real climb the way between the shells winds round the dome; here
// it goes straight up the plate's steps, on the plane of the section.
//
// THE COUNT. "From there, everyone climbs the same final 320 steps" (the roof terrace to the top; the walls "tilt
// inward"): https://www.artvisitguide.com/st-peters-dome-rome-guide/ (read October 4, 2026). The Vatican's own page
// gives 537 steps to the summit from the ground and "A corridor between the two vaults permits access to the top of
// the dome": https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html . The roof to the walkway is 59.53 m
// here; 320 risers come to 0.186 m each, an ordinary stair. They are drawn and climbed one by one: 5 at the roof,
// 22 in the footing, 186 in the drum, 86 between the shells, 21 under the lantern.
import { INTRADOS_ARC } from './_climb-data';

export type Kind = 'flat' | 'up' | 'down';
export interface Hold {
  x: number;
  y: number;
  z: number;
  /** heading of travel: (cos h, sin h) in (x, z); 0 east, π west, π/2 away from the viewer */
  h: number;
  kind: Kind;
  /** slope of the stair here, radians from level (0 on a floor) */
  slope: number;
  /** between the shells: how far the space leans toward the axis here, radians (0 elsewhere) */
  lean: number;
  /** 0..1: a lintel overhead, he ducks */
  duck: number;
  /** on a spiral: its centre's x (the newel he passes behind) */
  newel?: number;
  /** a place a hurry runs to */
  mark?: boolean;
  /** counted steps climbed by here, from the roof (0..320) */
  n: number;
}

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---- levels and places (metres) ------------------------------------------------------------------------------------
export const ROOF = 47.05;
export const ROOF_UP = 47.95;
export const GALLERY = 53.36;
export const SHELLS_FOOT = 86.65;
export const TOP_LANDING = 102.64;
export const WALK = 106.58;
export const PARAPET = { x0: 6.4, x1: 7.6, top: 107.7 };
/** the steps on the inner shell's back (Pl. 22): a circle */
export const STAIR_ARC = { cx: -2.728, cy: 77.526, r: 26.51 };
export const OUTER_IN = { cx: -3.824, cy: 79.389, r: 28.027 };
const arcX = (y: number) => STAIR_ARC.cx + Math.sqrt(Math.max(0, STAIR_ARC.r ** 2 - (y - STAIR_ARC.cy) ** 2));

/** the passage's floor through the drum's footing (Pl. 22), east of the gallery */
export function passageFloor(x: number): number {
  if (x <= 21.3) return GALLERY;
  if (x <= 23.32) return GALLERY + ((x - 21.3) / 2.02) * (52.13 - GALLERY);
  if (x <= 25.65) return 52.13;
  if (x <= 27.36) return 51.92;
  return 52.13;
}
const duckAt = (x: number) => Math.max(1 - Math.abs(x - 25.47) / 0.55, 1 - Math.abs(x - 27.66) / 0.55, 0);

export interface Spiral {
  xc: (y: number) => number;
  /** the shaft's radius and the line he walks */
  R: number;
  rw: number;
  y0: number;
  y1: number;
  steps: number;
  phi0: number;
  turns: number;
}
export const SPIRALS: Spiral[] = [
  { xc: () => 28.95, R: 0.8, rw: 0.47, y0: ROOF_UP, y1: 52.13, steps: 22, phi0: 0, turns: 1.5 },
  { xc: (y) => 23.9 - 0.6 * smooth(74, 84, y), R: 0.8, rw: 0.47, y0: 52.13, y1: SHELLS_FOOT, steps: 186, phi0: Math.PI, turns: 15 },
  { xc: () => 4.78, R: 0.72, rw: 0.44, y0: TOP_LANDING, y1: WALK, steps: 21, phi0: 0, turns: 2 },
];
export const ROOF_STEPS = { x: 31.47, n: 5, tread: 0.29 };
export const ARC_STEPS = 86;

// ---- building the holds --------------------------------------------------------------------------------------------
type Raw = Omit<Hold, 'n'> & { count?: boolean };
const hold = (x: number, y: number, z: number, h: number, kind: Kind, extra: Partial<Raw> = {}): Raw => ({ x, y, z, h, kind, slope: 0, lean: 0, duck: 0, ...extra });

/** level ground from x0 to x1 at about `step` a stride; the floor's height from `yf` */
function flat(x0: number, x1: number, yf: (x: number) => number, step = 0.6, endpoint = true): Raw[] {
  const n = Math.max(1, Math.round(Math.abs(x1 - x0) / step));
  const out: Raw[] = [];
  const h = x1 > x0 ? 0 : Math.PI;
  for (let i = 1; i <= (endpoint ? n : n - 1); i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    out.push(hold(x, yf(x), 0, h, 'flat', { duck: duckAt(x) }));
  }
  return out;
}
function helix(s: Spiral): Raw[] {
  const out: Raw[] = [];
  for (let i = 1; i <= s.steps; i++) {
    const f = i / s.steps;
    const phi = s.phi0 + s.turns * TAU * f;
    const y = s.y0 + (s.y1 - s.y0) * f;
    out.push(hold(s.xc(y) + s.rw * Math.cos(phi), y, s.rw * Math.sin(phi), phi + Math.PI / 2, 'up', { slope: Math.atan2((s.y1 - s.y0) / s.steps, (s.turns * TAU * s.rw) / s.steps), newel: s.xc(y), count: true }));
  }
  return out;
}
function arcStair(): Raw[] {
  const out: Raw[] = [];
  const rise = (TOP_LANDING - SHELLS_FOOT) / ARC_STEPS;
  for (let i = 1; i <= ARC_STEPS; i++) {
    const y = SHELLS_FOOT + rise * i;
    const x = arcX(y - rise * 0.5) * 0.35 + arcX(y) * 0.65;
    // the stair's slope: the circle's tangent
    const slope = Math.atan2(arcX(y) - STAIR_ARC.cx, y - STAIR_ARC.cy);
    // how far the space leans in: enough to keep his head off the outer shell while it is close
    const lean = 0.5 * smooth(0.62, 1.2, slope);
    out.push(hold(x, y, 0, Math.PI, 'up', { slope, lean, count: true, mark: i === 30 || i === 58 }));
  }
  return out;
}

const [S_FOOT, S_DRUM, S_TOP] = SPIRALS;

/** the roof to the gallery */
function toGallery(): Raw[] {
  const r: Raw[] = [];
  r.push(hold(36.4, ROOF, 0, Math.PI, 'flat'));
  r.push(...flat(36.4, ROOF_STEPS.x + ROOF_STEPS.n * ROOF_STEPS.tread + 0.12, () => ROOF, 0.62));
  for (let i = 1; i <= ROOF_STEPS.n; i++) r.push(hold(ROOF_STEPS.x + (ROOF_STEPS.n - i + 0.45) * ROOF_STEPS.tread - (i === ROOF_STEPS.n ? 0.2 : 0), ROOF + ((ROOF_UP - ROOF) * i) / ROOF_STEPS.n, 0, Math.PI, 'up', { slope: 0.56, count: true }));
  r.push(...flat(31.2, 29.5, () => ROOF_UP, 0.55));
  r.push(...helix(S_FOOT));
  r[r.length - 1].mark = true;
  r.push(...flat(28.45, 23.4, passageFloor, 0.6));
  r.push(...flat(23.4, 21.3, passageFloor, 0.5).map((p) => ({ ...p, slope: 0.3 })));
  r.push(...flat(21.3, 19.78, () => GALLERY, 0.52));
  return r;
}
/** the gallery to the walkway round the lantern */
function toTop(): Raw[] {
  const r: Raw[] = [];
  r.push(...flat(19.78, 21.3, () => GALLERY, 0.52));
  r.push(...flat(21.3, 23.43, passageFloor, 0.5).map((p) => ({ ...p, slope: -0.3 })));
  const dr = helix(S_DRUM);
  for (let i = 0; i < dr.length; i++) if ((i + 1) % 31 === 0 && i < dr.length - 8) dr[i].mark = true;
  r.push(...dr);
  r[r.length - 1].mark = true;
  r.push(hold(22.42, SHELLS_FOOT, 0, Math.PI, 'flat'));
  r.push(...arcStair());
  r[r.length - 1].mark = true;
  r.push(hold(5.6, TOP_LANDING, 0, Math.PI, 'flat'));
  r.push(...helix(S_TOP));
  r.push(hold(5.6, WALK, 0, 0, 'flat'));
  r.push(hold(6.04, WALK, 0, 0, 'flat'));
  return r;
}

/** the same holds walked the other way: headings turned, stairs down */
function reversed(a: Raw[], from: Raw): Raw[] {
  const pts = [from, ...a];
  const out: Raw[] = [];
  for (let i = pts.length - 2; i >= 0; i--) {
    const p = pts[i];
    const q = pts[i + 1];
    // the heading on the way down a spiral is the tangent turned round; on a straight run, toward the next hold
    const h = q.newel !== undefined || p.newel !== undefined ? (q.newel !== undefined ? q.h : p.h) + Math.PI : Math.atan2(p.z - q.z, p.x - q.x);
    out.push({ ...p, h, kind: q.kind === 'up' ? 'down' : 'flat', slope: q.kind === 'up' ? -q.slope : -q.slope, lean: q.lean, newel: q.newel ?? p.newel, mark: p.mark, count: q.count });
  }
  return out;
}

function finish(raw: Raw[], n0: number, dir: 1 | -1): Hold[] {
  let n = n0;
  let prev = raw[0].h;
  return raw.map((p) => {
    if (p.count) n += dir;
    let h = p.h;
    while (h - prev > Math.PI) h -= TAU;
    while (h - prev < -Math.PI) h += TAU;
    prev = h;
    const { count: _c, ...rest } = p;
    return { ...rest, h, n };
  });
}

export interface Route {
  /** the roof to the gallery; the gallery to the walkway; the walkway back to the roof and off to the east */
  up1: Hold[];
  up2: Hold[];
  down: Hold[];
}
export function buildRoute(): Route {
  const a = toGallery();
  const b = toTop();
  const up1 = finish(a, 0, 1);
  const at = up1[up1.length - 1];
  const up2 = finish([{ ...a[a.length - 1], h: 0 }, ...b], at.n, 1);
  // down: the walkway to the foot of the drum's spiral, the passage east, the footing's spiral, the roof
  const iDrum = b.findIndex((p) => p.newel !== undefined);
  const downA = reversed(b.slice(iDrum), b[iDrum - 1]);
  const iFoot0 = a.findIndex((p) => p.newel !== undefined);
  let iFoot1 = iFoot0;
  while (a[iFoot1 + 1]?.newel !== undefined) iFoot1++;
  const passage = flat(23.43, 28.45, passageFloor, 0.6, false);
  const downB = reversed(a.slice(1, iFoot1 + 2), a[0]);
  const down = finish([{ ...b[b.length - 1], h: Math.PI }, ...downA, ...passage, ...downB, hold(37.0, ROOF, 0, 0, 'flat')], up2[up2.length - 1].n, -1);
  return { up1, up2, down };
}

// ---- the stairs as drawn (metres; the caller strokes and fills) -------------------------------------------------------
export interface StairArt {
  /** each spiral's shaft as a closed outline, its walls, its newel, and its treads (far half, near half) */
  shafts: { outline: [number, number][]; walls: [number, number][][]; newel: [number, number][][]; far: [number, number, number, number][]; near: [number, number, number, number][] }[];
  /** the steps between the shells, and at the roof: polylines */
  teeth: [number, number][];
  roofSteps: [number, number][];
  /** doors: dark openings (x0, y0, x1, y1) */
  doors: [number, number, number, number][];
}
export function stairArt(): StairArt {
  const shafts = SPIRALS.map((s, si) => {
    const head = si === 0 ? 2.05 : 0;
    const N = 80;
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const y = s.y0 + ((s.y1 + head - s.y0) * i) / N;
      const xc = s.xc(Math.min(y, s.y1));
      left.push([xc - s.R, y]);
      right.push([xc + s.R, y]);
    }
    const outline = [...left, ...right.slice().reverse()];
    const newelL: [number, number][] = left.map(([x, y]) => [x + s.R - 0.07, y]);
    const newelR: [number, number][] = left.map(([x, y]) => [x + s.R + 0.07, y]);
    const far: [number, number, number, number][] = [];
    const near: [number, number, number, number][] = [];
    for (let i = 0; i <= s.steps; i++) {
      const f = i / s.steps;
      const phi = s.phi0 + s.turns * TAU * (f + 0.5 / s.steps);
      const y = s.y0 + (s.y1 - s.y0) * f;
      const xc = s.xc(y);
      const c = Math.cos(phi);
      const t: [number, number, number, number] = [xc + 0.07 * Math.sign(c), y, xc + s.R * c, y];
      (Math.sin(phi) > 0 ? far : near).push(t);
    }
    return { outline, walls: [left, right], newel: [newelL, newelR], far, near };
  });
  const rise = (TOP_LANDING - SHELLS_FOOT) / ARC_STEPS;
  const teeth: [number, number][] = [[arcX(SHELLS_FOOT), SHELLS_FOOT]];
  for (let i = 1; i <= ARC_STEPS; i++) {
    const y = SHELLS_FOOT + rise * i;
    const xo = arcX(y - rise * 0.5);
    teeth.push([xo, y - rise], [xo, y]);
    if (i === ARC_STEPS) teeth.push([arcX(y), y]);
  }
  const roofSteps: [number, number][] = [[ROOF_STEPS.x + ROOF_STEPS.n * ROOF_STEPS.tread, ROOF]];
  for (let i = 1; i <= ROOF_STEPS.n; i++) {
    const x = ROOF_STEPS.x + (ROOF_STEPS.n - i + 1) * ROOF_STEPS.tread;
    const y = ROOF + ((ROOF_UP - ROOF) * i) / ROOF_STEPS.n;
    roofSteps.push([x, y], [x - ROOF_STEPS.tread, y]);
  }
  const doors: [number, number, number, number][] = [[29.7, ROOF_UP, 30.04, ROOF_UP + 2.1]];
  return { shafts, teeth, roofSteps, doors };
}

export const insideRadius = (y: number) => INTRADOS_ARC.cx + Math.sqrt(Math.max(0, INTRADOS_ARC.r ** 2 - (y - INTRADOS_ARC.cy) ** 2));
