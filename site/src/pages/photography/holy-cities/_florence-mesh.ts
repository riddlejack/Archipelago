// Florence, the far view: the cathedral as the bell tower sees it, as triangles in metres for _florence-view.ts to
// render (WebGL, a depth buffer, a shadow map from the sun). Coordinates are _duomo-model.ts's: x along the nave's
// axis toward the apse (bearing 91.3°), y to the left of it (north), z up from the pavement, the origin under the
// dome's centre. A vertex is ten numbers: its place, its outward normal, two surface coordinates in metres (the
// material is drawn from them per pixel, _florence-glsl.ts), a material and one number the material reads.
//
// WHAT IS BUILT FROM WHAT
//   The dome's eight fields, the drum with its round windows, the lantern: the figures and the estimates of
//     _duomo-model.ts (cited in _duomo.ts's header), now as surfaces. Its eight ribs: Sgrilli's measured section
//     (second round, October 7, 2026; cited where they are built, below).
//   The cathedral's body (added October 7, 2026, for the descent). Heights are read off the Nelli/Sgrilli elevation as
//     _place.ts traced it (its points and its scale of braccia): the nave's ridge 46.4 m, the clerestory's cornice
//     41.0 to 42.8 m, its round windows 2.7 m in radius with their centres 35.1 m up and 12.1, 31.4, 51.2 and 70.9 m
//     east of the façade, the gallery that crowns the aisles 28.2 to 30.3 m, the tribunes' half-domes from 30.6 m to
//     40.8 m and 20.4 m across at their foot, the small exedrae on the octagon's diagonal sides from 30.6 m (their
//     drums) to 36.2 m and their roofs to 40.4 m, 10.3 m across. Places in plan are from the OpenStreetMap footprint
//     (way 43768260, read October 7, 2026 through https://api.openstreetmap.org/api/0.6/way/43768260/full.json): the
//     façade's line 107.7 m west of the dome's centre, the south aisle's wall 21.0 m south of the axis, the south
//     tribune round a centre 27 m south of the dome's. Estimated: the clerestory's walls 10.5 m from the axis (the
//     octagon's own west side is 21 m long and the nave meets it); the aisle roof's rise (1.5 m); the tribune's upper
//     body as five sides of a regular octagon 10.4 m from its centre; every surface pattern (after frames -003 and
//     -006, not measured).
//   Not built, because the view never holds them (the frame's foot is 8.1° under the eye's level, and the eye is
//     42.8 m up when the near gallery begins to take the window's foot and 42 m when its edge is there: the lowest
//     thing then in the window is 32 m up at the octagon and 28.5 m at the tribune): the chapels round the tribunes,
//     the aisle's wall below its roof, the sacristies under the exedrae, the façade, the pavement. The bell tower is
//     here only as the thing that throws its shadow across the nave.
//   The south clerestory's head (fourth round, October 7, 2026). It comes into the window's foot at the left as the
//     pan ends, 20 to 40 m from the eye, four times nearer than the drum, and was drawn for a far view (its brackets
//     painted, its round windows flat rings). What is seen there is now built: the cornice under the roof's edge as
//     a corona on brackets (each a block with a rounded foot, 0.30 m wide, one to 0.70 m, as they were painted) over
//     a string; the round windows' mouldings stepping in to glass set back, as the drum's are; the wall its own
//     material (MAT.NAVE), its weather drawn three times finer. Estimated, as the rest of the body's surfaces are:
//     the cornice's section and the brackets' size are not measured (the Nelli/Sgrilli elevation gives the cornice's
//     two heights, 41.0 and 42.8 m, and no more).
import {
  ARC_R, ATTIC_R, BUTT_R, CONE_R, CORE_R, CORNICE_R, DRUM_FOOT, LANTERN_PARTS as LANT, PLATFORM, PLATFORM_R, R0, S8, SPRING, TOP_T, TOWER_H,
  arcR, arcZ, corner, cornerAngle, face, faceAngle, type P2, type V3,
} from './_duomo-model';

/** Materials (the fragment shader's branches). */
export const MAT = { TILE: 0, MARBLE: 1, DRUM: 2, CLAD: 3, GLASS: 4, GILT: 5, LEAD: 6, RAIL: 7, LCORE: 8, FIN: 9, LATTIC: 10, PAN: 11, NAVE: 12 } as const;
export const STRIDE = 10;

/** Where the nave's west end and its meeting with the octagon stand (m along the axis), and its walls (m from it). */
export const NAVE = { west: -107.7, east: -R0 * Math.cos(Math.PI / 8), half: 10.5, eave: 42.8, ridge: 46.4, wallFoot: 31.8, aisle: 21.0, aisleTop: 30.3 } as const;
/**
 * The south clerestory's head (the shader's NAVE material and its corniceSun() have the same figures): the round
 * windows' centres (m east of the façade, and up) and their opening's radius; the cornice from `from` m east of the
 * façade (west of that it is never in the window): the brackets' pitch, their width and where in a pitch they begin,
 * their foot and head, how far they and the corona over them stand out.
 */
export const CLERESTORY = { eyes: [12.1, 31.4, 51.2, 70.9], eyeZ: 35.1, eyeR: 2.7, from: 15.4, pitch: 0.7, bracket: 0.3, lead: 0.025, foot: 41.28, head: 41.8, out: 0.36, corona: 0.44 } as const;
/** The south tribune: its centre, how far its five sides stand from it, where its half-dome springs and ends. */
export const TRIBUNE = { cx: -0.4, cy: -27.3, apothem: 10.4, spring: 30.6, top: 40.8, foot: 21.1 } as const;
/** The exedra on the octagon's south-west side. */
export const EXEDRA = { radius: 5.15, foot: 30.6, eave: 36.2, top: 40.4 } as const;
/** The bell tower in plan (OpenStreetMap way 251650632's centre; 14.45 m square, cited). */
export const TOWER_BOX = { x0: -99.94 - 7.225, x1: -99.94 + 7.225, y0: -31.95 - 7.225, y1: -31.95 + 7.225, top: TOWER_H } as const;

export interface FarMesh {
  vertices: Float32Array;
  indices: Uint32Array;
  /** indices of what is solid all over (drawn first), then of what has openings cut in it per pixel; the rest only throw shadow */
  solid: number;
  drawn: number;
  min: V3;
  max: V3;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

class Build {
  v: number[] = [];
  i: number[] = [];
  n = 0;
  add(p: V3, nr: V3, u: number, w: number, mat: number, aux: number): number {
    this.v.push(p[0], p[1], p[2], nr[0], nr[1], nr[2], u, w, mat, aux);
    return this.n++;
  }
  /**
   * A surface P(a, b), a and b from 0 to 1, in na by nb cells. Its normals come from its own tangents and are turned
   * to the side `out` points at each place. `uv` gives the surface coordinates (metres).
   */
  patch(na: number, nb: number, P: (a: number, b: number) => V3, uv: (a: number, b: number) => P2, mat: number, aux: number, out: (p: V3) => V3): void {
    const base = this.n;
    const e = 1e-3;
    for (let j = 0; j <= nb; j++) {
      for (let i = 0; i <= na; i++) {
        const a = i / na, b = j / nb;
        const p = P(a, b);
        const ta = sub(P(Math.min(1, a + e), b), P(Math.max(0, a - e), b));
        const tb = sub(P(a, Math.min(1, b + e)), P(a, Math.max(0, b - e)));
        let nr = cross(ta, tb);
        const o = out(p);
        if (Math.hypot(nr[0], nr[1], nr[2]) < 1e-9) nr = o;
        nr = norm(nr);
        if (dot(nr, o) < 0) nr = [-nr[0], -nr[1], -nr[2]];
        const t = uv(a, b);
        this.add(p, nr, t[0], t[1], mat, aux);
      }
    }
    const w = na + 1;
    for (let j = 0; j < nb; j++) {
      for (let i = 0; i < na; i++) {
        const k = base + j * w + i;
        this.i.push(k, k + 1, k + w + 1, k, k + w + 1, k + w);
      }
    }
  }
  /** A flat four-sided piece a, b, c, d (in order round it), its surface coordinates running a to b and a to d. */
  quad(a: V3, b: V3, c: V3, d: V3, mat: number, aux: number, out: V3, u0 = 0, v0 = 0): void {
    const lu = (Math.hypot(...sub(b, a)) + Math.hypot(...sub(c, d))) / 2, lv = (Math.hypot(...sub(d, a)) + Math.hypot(...sub(c, b))) / 2;
    this.patch(1, 1, (s, t) => [lerp(lerp(a[0], b[0], s), lerp(d[0], c[0], s), t), lerp(lerp(a[1], b[1], s), lerp(d[1], c[1], s), t), lerp(lerp(a[2], b[2], s), lerp(d[2], c[2], s), t)], (s, t) => [u0 + s * lu, v0 + t * lv], mat, aux, () => out);
  }
  /** A box, all six sides. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: number, aux: number): void {
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mat, aux, [0, -1, 0]);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], mat, aux, [0, 1, 0]);
    this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], mat, aux, [-1, 0, 0]);
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], mat, aux, [1, 0, 0]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], mat, aux, [0, 0, 1]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], mat, aux, [0, 0, -1]);
  }
}

/** A point along a line of points, t from 0 to 1 by its count of pieces. */
function along(pts: P2[], t: number): P2 {
  const f = clamp01(t) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
  return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)];
}

export function buildFarMesh(): FarMesh {
  const m = new Build();
  const z0 = PLATFORM;
  const oct = (k: number, r: number, z: number): V3 => {
    const c = corner(k, r);
    return [c[0], c[1], z];
  };
  const radial = (p: V3): V3 => [p[0], p[1], 0];
  /** An eight-sided band between (r0, za) and (r1, zb): the surface coordinates run round it and up it. */
  const octBand = (r0: number, za: number, r1: number, zb: number, mat: number, aux: (k: number) => number, per = false) => {
    const side = 2 * r0 * S8;
    for (let k = 0; k < 8; k++) {
      const nh: V3 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k)), (r0 - r1) / Math.max(0.01, Math.hypot(r0 - r1, zb - za))];
      m.quad(oct(k, r0, za), oct(k + 1, r0, za), oct(k + 1, r1, zb), oct(k, r1, zb), mat, aux(k), nh, per ? 0 : k * side, per ? 0 : za);
    }
  };
  /** A level eight-sided ring at height z, seen from above (up) or from below. */
  const octRing = (rIn: number, rOut: number, z: number, up: boolean, mat: number, aux: number) => {
    for (let k = 0; k < 8; k++) m.quad(oct(k, rIn, z), oct(k + 1, rIn, z), oct(k + 1, rOut, z), oct(k, rOut, z), mat, aux, [0, 0, up ? 1 : -1], k * 3.1, 0);
  };

  // --- the dome: eight fields of tile ---------------------------------------------------------------------------------
  for (let k = 0; k < 8; k++) {
    const fc = face(k);
    m.patch(8, 46, (a, b) => {
      const t = b * TOP_T;
      return fc.point(t, (2 * a - 1) * arcR(t) * S8);
    }, (a, b) => [(2 * a - 1) * arcR(b * TOP_T) * S8, b * TOP_T * ARC_R], MAT.TILE, k, (p) => [fc.nh[0], fc.nh[1], 0.2 + 0.02 * (p[2] - SPRING)]);
  }
  // --- its eight ribs -------------------------------------------------------------------------------------------------
  // Their section is Sgrilli's "B. Modine delle Costole della Cupola" (plate XIII of his Descrizione e studj
  // dell'insigne fabbrica di S. Maria del Fiore, 1733, with its own scale of 2 braccia; Rijksmuseum RP-P-OB-39.197,
  // "Fig. XIII A", https://hdl.handle.net/10934/RM0001.COLLECT.65839, public domain; the scan:
  // https://commons.wikimedia.org/wiki/File:Dwarsdoorsnede_van_gewelf_en_zijbeuk_van_de_Santa_Maria_del_Fiore_te_Florence,_RP-P-OB-39.197.jpg ),
  // measured off the scan to about a tenth: a roof-shaped ridge over the octagon's corner ("scorniciate e a tetto",
  // the builders' programme of 1420 has it), 1.6 m across its two drips, a roll 0.26 m wide on its arris with two
  // small steps beside it, flat flanks falling to a drip at each edge, the roll's crown 0.58 m over the drips, and
  // an upright side under each drip, 1.3 m across the two, down to the tiles. The same all the way up (R. Corazzi,
  // "Nel cuore della cupola del Brunelleschi", Disegnarecon 8/14, 2015: "costoloni in marmo bianco a sezione
  // costante", https://disegnarecon.univaq.it/ojs/index.php/disegnarecon/article/download/24/19 ).
  // A point of the section is [s, r]: s across from the corner's line, r out along the corner's own radius from
  // the tiles' corner (the tiles on each side fall away from that radius at 22.5 degrees).
  {
    const T8 = Math.tan(Math.PI / 8), C8r = Math.cos(Math.PI / 8);
    const rollPts: P2[] = [], beadPts: P2[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = ((90 - 15 * i) * Math.PI) / 180;
      rollPts.push([0.13 * Math.cos(a), 0.91 + 0.13 * Math.sin(a)]);
    }
    for (let i = 0; i <= 6; i++) {
      const a = ((90 - 30 * i) * Math.PI) / 180;
      beadPts.push([0.78 + 0.025 * Math.cos(a), 0.445 + 0.025 * Math.sin(a)]);
    }
    const pieces: { pts: P2[]; part: number }[] = [
      { pts: rollPts, part: 0 },
      { pts: [[0.13, 0.91], [0.17, 0.91]], part: 1 },
      { pts: [[0.17, 0.91], [0.17, 0.87]], part: 1 },
      { pts: [[0.17, 0.87], [0.21, 0.87]], part: 1 },
      { pts: [[0.21, 0.87], [0.21, 0.83]], part: 1 },
      { pts: [[0.21, 0.83], [0.78, 0.47]], part: 2 },
      { pts: beadPts, part: 3 },
      { pts: [[0.78, 0.42], [0.65, 0.4]], part: 3 },
      { pts: [[0.65, 0.4], [0.65, -0.3]], part: 4 },
    ];
    // (how far across the mouldings each piece begins)
    const starts: number[] = [];
    let run = 0;
    for (const pc of pieces) {
      starts.push(run);
      for (let i = 0; i + 1 < pc.pts.length; i++) run += Math.hypot(pc.pts[i + 1][0] - pc.pts[i][0], pc.pts[i + 1][1] - pc.pts[i][1]);
    }
    const NB = 46;
    for (let k = 0; k < 8; k++) {
      const ca = cornerAngle(k);
      const up: V3 = [Math.cos(ca), Math.sin(ca), 0.6];
      for (const side of [-1, 1]) {
        const o = corner(side < 0 ? k - 1 : k + 1, 1), c1 = corner(k, 1);
        const dl = Math.hypot(o[0] - c1[0], o[1] - c1[1]);
        const dir: P2 = [(o[0] - c1[0]) / dl, (o[1] - c1[1]) / dl];
        // (toward the lantern the rib draws in a little, to die into the platform it runs to)
        const at = (b: number, q: P2): V3 => {
          const t = b * TOP_T;
          const e = clamp01((b - 0.9) / 0.1);
          const r = q[1] * (1 - 0.3 * e * e * (3 - 2 * e)), w = q[0] / C8r, out = r + q[0] * T8;
          const c = corner(k, arcR(t) + out);
          return [c[0] + dir[0] * w, c[1] + dir[1] * w, arcZ(t) + out * Math.sin(t) * 0.6];
        };
        // which way the pieces' faces look: the flank's looks out from the dome
        let sign = 1;
        {
          const q: P2 = [0.5, 0.65], q2: P2 = [0.51, 0.6437];
          const ta = sub(at(0.5, q2), at(0.5, q)), tb = sub(at(0.51, q), at(0.5, q));
          if (dot(cross(ta, tb), up) < 0) sign = -1;
        }
        pieces.forEach((pc, pi) => {
          const na = pc.pts.length - 1;
          const base = m.n;
          // the way across the mouldings at each of the piece's points
          const across: number[] = [starts[pi]];
          for (let i = 0; i < na; i++) across.push(across[i] + Math.hypot(pc.pts[i + 1][0] - pc.pts[i][0], pc.pts[i + 1][1] - pc.pts[i][1]));
          for (let j = 0; j <= NB; j++) {
            const b = j / NB;
            for (let i = 0; i <= na; i++) {
              const q = pc.pts[i];
              const p = at(b, q);
              // the face's own tangents: along the section (its neighbours in the piece), and up the dome
              const qa = pc.pts[Math.max(0, i - 1)], qb = pc.pts[Math.min(na, i + 1)];
              const ta = sub(at(b, qb), at(b, qa));
              const tb = sub(at(Math.min(1, b + 1e-3), q), at(Math.max(0, b - 1e-3), q));
              const nr = norm(cross(ta, tb));
              m.add(p, [nr[0] * sign, nr[1] * sign, nr[2] * sign], side * across[i], b * TOP_T * ARC_R, MAT.MARBLE, 100 + 10 * pc.part + k);
            }
          }
          const w = na + 1;
          for (let j = 0; j < NB; j++) for (let i = 0; i < na; i++) {
            const v = base + j * w + i;
            m.i.push(v, v + 1, v + w + 1, v, v + w + 1, v + w);
          }
        });
      }
    }
  }

  // --- the drum ----------------------------------------------------------------------------------------------------------
  const L = 2 * R0 * S8;
  const zb = DRUM_FOOT + 0.5, zt = SPRING - 3.4, oz = (zb + zt) / 2;
  for (let k = 0; k < 8; k++) {
    const nh: V3 = [Math.cos(faceAngle(k)), Math.sin(faceAngle(k)), 0];
    const A = corner(k, R0), B = corner(k + 1, R0);
    const th: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const fp = (u: number, z: number, out = 0): V3 => [A[0] + th[0] * u + nh[0] * out, A[1] + th[1] * u + nh[1] * out, z];
    // the wall, from the ledge at its foot to the cornice the dome springs from (the round window is cut per pixel)
    m.patch(16, 10, (a, b) => fp(a * L, lerp(zb, SPRING - 0.4, b)), (a, b) => [a * L, lerp(zb, SPRING - 0.4, b)], MAT.DRUM, k, () => nh);
    // the octagon's body under the drum
    m.patch(4, 4, (a, b) => fp(a * L, lerp(DRUM_FOOT - 16, DRUM_FOOT - 0.5, b)), (a, b) => [a * L + k * 23.7, lerp(DRUM_FOOT - 16, DRUM_FOOT - 0.5, b)], MAT.CLAD, 0, () => nh);
    // the ledge at the drum's foot: its face, its top, its underside
    m.quad(fp(-0.4, DRUM_FOOT - 0.5, 0.9), fp(L + 0.4, DRUM_FOOT - 0.5, 0.9), fp(L + 0.4, zb, 0.9), fp(-0.4, zb, 0.9), MAT.MARBLE, 20 + k, nh, k * L, 0);
    m.quad(fp(0, zb, 0), fp(L, zb, 0), fp(L + 0.4, zb, 0.9), fp(-0.4, zb, 0.9), MAT.MARBLE, 20 + k, [0, 0, 1], k * L, 3);
    m.quad(fp(0, DRUM_FOOT - 0.5, 0), fp(L, DRUM_FOOT - 0.5, 0), fp(L + 0.4, DRUM_FOOT - 0.5, 0.9), fp(-0.4, DRUM_FOOT - 0.5, 0.9), MAT.MARBLE, 20 + k, [0, 0, -1], k * L, 5);
    // the cornice the dome springs from: its face and its underside
    m.quad(fp(-0.3, SPRING - 0.4, 0.7), fp(L + 0.3, SPRING - 0.4, 0.7), fp(L + 0.3, SPRING + 0.35, 0.7), fp(-0.3, SPRING + 0.35, 0.7), MAT.MARBLE, 30 + k, nh, k * L, 0);
    m.quad(fp(0, SPRING - 0.4, 0), fp(L, SPRING - 0.4, 0), fp(L + 0.3, SPRING - 0.4, 0.7), fp(-0.3, SPRING - 0.4, 0.7), MAT.MARBLE, 30 + k, [0, 0, -1], k * L, 2);
    m.quad(fp(0, SPRING + 0.35, 0), fp(L, SPRING + 0.35, 0), fp(L + 0.3, SPRING + 0.35, 0.7), fp(-0.3, SPRING + 0.35, 0.7), MAT.MARBLE, 30 + k, [0, 0, 1], k * L, 4);
    // the stones left standing out of the unfinished gallery's masonry
    for (let u = 1.2; u < L - 0.6; u += 1.75) {
      const a = fp(u, SPRING - 2.75, 0), b = fp(u + 0.5, SPRING - 2.75, 0), c = fp(u + 0.5, SPRING - 2.75, 0.45), d = fp(u, SPRING - 2.75, 0.45);
      const up = (p: V3): V3 => [p[0], p[1], SPRING - 2.3];
      m.quad(d, c, up(c), up(d), MAT.MARBLE, 60, nh);
      m.quad(a, b, c, d, MAT.MARBLE, 60, [0, 0, -1]);
      m.quad(up(a), up(b), up(c), up(d), MAT.MARBLE, 60, [0, 0, 1]);
      m.quad(a, d, up(d), up(a), MAT.MARBLE, 60, [-th[0], -th[1], 0]);
      m.quad(b, c, up(c), up(b), MAT.MARBLE, 60, [th[0], th[1], 0]);
    }
    // the round window: its mouldings stepping in, the deep reveal, the glass a long way back
    const rp = (rad: number, an: number, out: number): V3 => fp(L / 2 + Math.cos(an) * rad, oz + Math.sin(an) * rad, out);
    const centre = fp(L / 2, oz, 0);
    const steps: [number, number, number, number, number][] = [[2.95, 0.0, 2.7, -0.2, 40], [2.7, -0.2, 2.5, -0.45, 40], [2.5, -0.45, 2.28, -1.7, 41]];
    for (const [r0, o0, r1, o1, ax] of steps)
      m.patch(40, 1, (a, b) => rp(lerp(r0, r1, b), a * 2 * Math.PI, lerp(o0, o1, b)), (a, b) => [a * 2 * Math.PI * r0, b * Math.hypot(r0 - r1, o0 - o1)], MAT.MARBLE, ax, (p) => {
        const c = sub(centre, p);
        return [c[0] + nh[0] * 0.5, c[1] + nh[1] * 0.5, c[2]];
      });
    m.patch(24, 1, (a, b) => rp(2.28 * b, a * 2 * Math.PI, -1.7), (a, b) => [Math.cos(a * 2 * Math.PI) * 2.28 * b, Math.sin(a * 2 * Math.PI) * 2.28 * b], MAT.GLASS, 1, () => nh);
  }

  // --- the lantern -------------------------------------------------------------------------------------------------------
  // the platform the ribs run into, its lip, and the gallery's floor
  octBand(PLATFORM_R + 0.2, z0 - 1.9, PLATFORM_R + 0.2, z0 - 0.25, MAT.MARBLE, () => 200);
  octBand(PLATFORM_R + 0.2, z0 - 0.25, PLATFORM_R + 0.45, z0 + 0.1, MAT.MARBLE, () => 201);
  octRing(CORE_R - 0.1, PLATFORM_R + 0.45, z0 + 0.1, true, MAT.MARBLE, 202);
  // the rail round it
  octBand(PLATFORM_R + 0.35, z0 + 0.1, PLATFORM_R + 0.35, z0 + 1.25, MAT.RAIL, () => 0, true);
  // (and from inside: the far side of the gallery, seen past the lantern)
  for (let k = 0; k < 8; k++) {
    const r = PLATFORM_R + 0.34;
    m.quad(oct(k + 1, r, z0 + 0.1), oct(k, r, z0 + 0.1), oct(k, r, z0 + 1.25), oct(k + 1, r, z0 + 1.25), MAT.RAIL, 0, [-Math.cos(faceAngle(k)), -Math.sin(faceAngle(k)), 0]);
  }
  // the core: eight sides, a tall round-headed window in each
  octBand(CORE_R, z0, CORE_R, z0 + LANT.core, MAT.LCORE, (k) => k, true);
  // the eight buttresses: each a fin with a way through it, a pier at its outer end, scrolls on its back
  const prof: P2[] = [[BUTT_R, 0], [BUTT_R, 3.45], [BUTT_R + 0.22, 3.55], [BUTT_R + 0.22, 4.0], [BUTT_R, 4.1]];
  for (let i = 0; i <= 10; i++) {
    const an = ((-20 + i * 20) * Math.PI) / 180;
    prof.push([BUTT_R - 0.62 + Math.cos(an) * 0.56, 4.62 + Math.sin(an) * 0.56]);
  }
  for (let i = 1; i <= 8; i++) {
    const q = i / 8;
    prof.push([BUTT_R - 1.2 - (BUTT_R - 1.2 - CORE_R - 1.25) * q, 4.55 + 1.75 * q ** 1.9]);
  }
  for (let i = 0; i <= 9; i++) {
    const an = ((-60 + i * 22) * Math.PI) / 180;
    prof.push([CORE_R + 0.72 + Math.cos(an) * 0.68, 6.9 + Math.sin(an) * 0.68]);
  }
  prof.push([CORE_R, 7.2], [CORE_R - 0.1, 0]);
  for (let k = 0; k < 8; k++) {
    const a = cornerAngle(k);
    const rad: P2 = [Math.cos(a), Math.sin(a)], tan: P2 = [-Math.sin(a), Math.cos(a)];
    const half = 0.34;
    const at3 = (r: number, h: number, w: number): V3 => [rad[0] * r + tan[0] * w, rad[1] * r + tan[1] * w, z0 + h];
    for (const side of [-1, 1]) {
      const nr: V3 = [tan[0] * side, tan[1] * side, 0];
      const hub = m.add(at3(5.2, 1.4, side * half), nr, 5.2, 1.4, MAT.FIN, k);
      const ring = prof.map(([r, h]) => m.add(at3(r, h, side * half), nr, r, h, MAT.FIN, k));
      for (let i = 0; i < ring.length; i++) m.i.push(hub, ring[i], ring[(i + 1) % ring.length]);
    }
    // its edge: up the pier's face, over the cap and the scrolls
    let run = 0;
    for (let i = 0; i + 2 < prof.length; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1];
      const dl = Math.hypot(r1 - r0, h1 - h0);
      const nr: V3 = [(rad[0] * (h1 - h0)) / dl, (rad[1] * (h1 - h0)) / dl, -(r1 - r0) / dl];
      m.quad(at3(r0, h0, -half), at3(r0, h0, half), at3(r1, h1, half), at3(r1, h1, -half), MAT.MARBLE, 210 + (i === 0 ? 1 : 0), nr, 0, run);
      run += dl;
    }
  }
  // the entablature: architrave and frieze, the cornice standing well out, its underside, its top
  octBand(CORE_R + 0.28, z0 + LANT.cap, CORE_R + 0.28, z0 + LANT.cap + 0.5, MAT.MARBLE, () => 220);
  octBand(CORE_R + 0.2, z0 + LANT.cap + 0.5, CORE_R + 0.2, z0 + LANT.core, MAT.MARBLE, () => 221);
  octRing(CORE_R + 0.2, CORNICE_R, z0 + LANT.core, false, MAT.MARBLE, 222);
  octBand(CORNICE_R, z0 + LANT.core, CORNICE_R + 0.22, z0 + LANT.core + 0.42, MAT.MARBLE, () => 223);
  octBand(CORNICE_R + 0.22, z0 + LANT.core + 0.42, CORNICE_R + 0.22, z0 + LANT.corniceTop, MAT.MARBLE, () => 224);
  octRing(ATTIC_R - 0.05, CORNICE_R + 0.22, z0 + LANT.corniceTop, true, MAT.MARBLE, 225);
  // the finials: turned, a ball on each
  const FINIAL: P2[] = [[0.33, 0], [0.33, 0.6], [0.15, 0.7], [0.15, 0.84], [0.27, 0.98], [0.32, 1.2], [0.26, 1.48], [0.13, 1.72], [0.11, 1.82], [0.23, 1.88], [0.23, 1.98], [0.11, 2.04], [0.11, 2.16], [0.2, 2.26], [0.27, 2.46], [0.2, 2.68], [0.08, 2.8], [0.05, 2.96], [0, 3.02]];
  const turned = (cx: number, cy: number, zf: number, pr: P2[], mat: number, aux: number, seg: number) => {
    m.patch(seg, pr.length - 1, (a, b) => {
      const q = along(pr, b), an = a * 2 * Math.PI;
      return [cx + Math.cos(an) * q[0], cy + Math.sin(an) * q[0], zf + q[1]];
    }, (a, b) => [a * 2, along(pr, b)[1]], mat, aux, (p) => [p[0] - cx, p[1] - cy, 0.05]);
  };
  for (let k = 0; k < 8; k++) {
    const c = corner(k, CORNICE_R - 0.25);
    turned(c[0], c[1], z0 + LANT.corniceTop, FINIAL, MAT.MARBLE, 230, 8);
  }
  // the attic: a shell-headed niche in each side; its band; the cone, eight-sided
  octBand(ATTIC_R, z0 + LANT.corniceTop, ATTIC_R, z0 + LANT.attic - 0.28, MAT.LATTIC, (k) => k, true);
  octBand(ATTIC_R + 0.16, z0 + LANT.attic - 0.28, ATTIC_R + 0.16, z0 + LANT.attic, MAT.MARBLE, () => 240);
  octRing(CONE_R - 0.1, ATTIC_R + 0.16, z0 + LANT.attic, true, MAT.MARBLE, 241);
  octBand(CONE_R, z0 + LANT.attic, 0.5, z0 + LANT.cone, MAT.MARBLE, (k) => 250 + k, true);
  // the collar, the gilt ball and the cross (its arms across the nave's axis)
  turned(0, 0, z0 + LANT.cone - 0.1, [[0.56, 0], [0.56, 0.12], [0.8, 0.2], [0.8, 0.32], [0.5, 0.45], [0.42, 0.62], [0.3, 0.7]], MAT.GILT, 1, 12);
  m.patch(20, 12, (a, b) => {
    const an = a * 2 * Math.PI, el = (b - 0.5) * Math.PI;
    return [Math.cos(an) * Math.cos(el) * LANT.ballR, Math.sin(an) * Math.cos(el) * LANT.ballR, z0 + LANT.ball + Math.sin(el) * LANT.ballR];
  }, (a, b) => [a * 7.5, b * 3.7], MAT.GILT, 0, (p) => [p[0], p[1], p[2] - (z0 + LANT.ball)]);
  m.box(-0.12, -0.12, z0 + LANT.crossFoot - 0.3, 0.12, 0.12, z0 + LANT.crossTop, MAT.GILT, 2);
  m.box(-0.12, -0.88, z0 + LANT.crossArm - 0.12, 0.12, 0.88, z0 + LANT.crossArm + 0.12, MAT.GILT, 2);

  // --- the nave: its roof to the drum, its clerestory, the aisle's roof under it ------------------------------------------
  {
    const { west: xw, east: xe, half: h, eave, ridge, wallFoot, aisle, aisleTop } = NAVE;
    const slope = Math.hypot(h + 0.45, ridge - eave);
    for (const s of [-1, 1]) {
      m.patch(24, 4, (a, b) => [lerp(xw, xe + 0.3, a), s * lerp(h + 0.45, 0, b), lerp(eave - 0.12, ridge, b)], (a, b) => [a * (xe - xw), b * slope], MAT.PAN, s < 0 ? 0 : 1, () => [0, s * 0.3, 1]);
      m.patch(24, 4, (a, b) => [lerp(xw, xe, a), s * h, lerp(wallFoot, eave, b)], (a, b) => [a * (xe - xw), lerp(wallFoot, eave, b)], s < 0 ? MAT.NAVE : MAT.CLAD, 1, () => [0, s, 0]);
    }
    // --- the south clerestory's head, as built (the header): the round windows' mouldings, the cornice --------------------
    {
      const C = CLERESTORY;
      const nh: V3 = [0, -1, 0];
      // (u m east of the façade, z up, `out` m out from the wall's face)
      const fp = (u: number, z: number, out = 0): V3 => [xw + u, -(h + out), z];
      for (const bay of C.eyes) {
        const rp = (rad: number, an: number, out: number): V3 => fp(bay + Math.cos(an) * rad, C.eyeZ + Math.sin(an) * rad, out);
        const centre = fp(bay, C.eyeZ, 0);
        const steps: [number, number, number, number, number][] = [[C.eyeR, 0, 2.52, -0.16, 40], [2.52, -0.16, 2.36, -0.36, 40], [2.36, -0.36, 2.15, -1.3, 41]];
        for (const [r0, o0, r1, o1, ax] of steps)
          m.patch(40, 1, (a, b) => rp(lerp(r0, r1, b), a * 2 * Math.PI, lerp(o0, o1, b)), (a, b) => [a * 2 * Math.PI * r0, b * Math.hypot(r0 - r1, o0 - o1)], MAT.MARBLE, ax, (p) => {
            const c = sub(centre, p);
            return [c[0] + nh[0] * 0.5, c[1] + nh[1] * 0.5, c[2]];
          });
        m.patch(24, 1, (a, b) => rp(2.15 * b, a * 2 * Math.PI, -1.3), (a, b) => [Math.cos(a * 2 * Math.PI) * 2.15 * b, Math.sin(a * 2 * Math.PI) * 2.15 * b], MAT.GLASS, 1, () => nh);
      }
      const u0 = C.from, u1 = xe - xw;
      // a level band of the cornice's section between two of its points [out, z], drawn out along the wall
      const band = (pa: P2, pb: P2, aux: number, hint: V3, v0 = 0) => m.quad(fp(u0, pa[1], pa[0]), fp(u1, pa[1], pa[0]), fp(u1, pb[1], pb[0]), fp(u0, pb[1], pb[0]), MAT.MARBLE, aux, hint, u0, v0);
      // the string under the brackets: its weathering, its face, its underside
      band([0, 41.27], [0.07, 41.22], 300, [0, -0.5, 1]);
      band([0.07, 41.22], [0.07, 41.02], 300, [0, -1, 0], 0.09);
      band([0.07, 41.02], [0, 41.0], 300, [0, 0, -1], 0.29);
      // the corona on the brackets: its soffit, its face, the ogee over it, the fillet, its top under the tiles' edge
      band([0.02, C.head], [C.corona, C.head], 303, [0, 0, -1], 0.02);
      band([C.corona, C.head], [C.corona, 42.16], 304, [0, -1, 0]);
      m.patch(1, 6, (a, b) => fp(lerp(u0, u1, a), lerp(42.16, 42.44, b), lerp(C.corona, 0.52, b * b * (3 - 2 * b))), (a, b) => [lerp(u0, u1, a), 0.36 + 0.3 * b], MAT.MARBLE, 305, () => [0, -1, -0.35]);
      band([0.52, 42.44], [0.52, 42.6], 304, [0, -1, 0], 0.66);
      band([0.52, 42.6], [0.4, 42.72], 304, [0, 0, 1], 0.82);
      // the brackets: the underside, the rounded foot, the face; a cheek each side
      const r = 0.24, D = C.out, zf = C.foot, zt = C.head, w = C.bracket;
      const turn = r * Math.PI / 2;
      for (let n = Math.ceil(u0 / C.pitch); n * C.pitch + C.lead + w < u1; n++) {
        const ub = n * C.pitch + C.lead;
        m.quad(fp(ub, zf, 0), fp(ub + w, zf, 0), fp(ub + w, zf, D - r), fp(ub, zf, D - r), MAT.MARBLE, 301, [0, 0, -1]);
        m.patch(1, 6, (a, b) => fp(ub + a * w, zf + r - r * Math.cos((b * Math.PI) / 2), D - r + r * Math.sin((b * Math.PI) / 2)), (a, b) => [a * w, D - r + b * turn], MAT.MARBLE, 301, (p) => [0, -(-p[1] - h - (D - r)), p[2] - (zf + r)]);
        m.quad(fp(ub, zf + r, D), fp(ub + w, zf + r, D), fp(ub + w, zt, D), fp(ub, zt, D), MAT.MARBLE, 301, [0, -1, 0], 0, D - r + turn);
        const side: P2[] = [[0, zf], [D - r, zf]];
        for (let q = 1; q <= 6; q++) side.push([D - r + r * Math.sin((q * Math.PI) / 12), zf + r - r * Math.cos((q * Math.PI) / 12)]);
        side.push([D, zt], [0, zt]);
        for (const [x, sx] of [[ub, -1], [ub + w, 1]]) {
          const ids = side.map(([o, z]) => m.add([xw + x, -(h + o), z], [sx, 0, 0], o, z, MAT.MARBLE, 302));
          for (let q = 1; q + 1 < ids.length; q++) m.i.push(ids[0], ids[q], ids[q + 1]);
        }
      }
    }
    // the ridge's cap
    m.patch(24, 2, (a, b) => [lerp(xw, xe + 0.3, a), lerp(-0.22, 0.22, b), ridge + 0.1 - 0.12 * Math.abs(2 * b - 1)], (a, b) => [a * (xe - xw), b * 0.5], MAT.PAN, 2, () => [0, 0, 1]);
    m.patch(20, 3, (a, b) => [lerp(xw, -27.6, a), -lerp(aisle, h, b), lerp(aisleTop, wallFoot, b)], (a, b) => [a * (-27.6 - xw), b * (aisle - h)], MAT.PAN, 3, () => [0, -0.2, 1]);
    m.quad([xw, -aisle, aisleTop - 12], [-27.6, -aisle, aisleTop - 12], [-27.6, -aisle, aisleTop], [xw, -aisle, aisleTop], MAT.CLAD, 4, [0, -1, 0]);
  }

  // --- the south tribune: five sides, the gallery round their top, the half-dome ------------------------------------------
  {
    const { cx, cy, apothem: ap, spring, top, foot } = TRIBUNE;
    const rise = top - spring;
    for (let j = 0; j < 5; j++) {
      const an = Math.PI + (j * Math.PI) / 4;
      const nh: V3 = [Math.cos(an), Math.sin(an), 0], th: P2 = [-Math.sin(an), Math.cos(an)];
      const hw = ap * Math.tan(Math.PI / 8);
      const wp = (u: number, z: number, out = 0): V3 => [cx + nh[0] * (ap + out) + th[0] * u, cy + nh[1] * (ap + out) + th[1] * u, z];
      m.quad(wp(-hw, foot), wp(hw, foot), wp(hw, spring - 2.2), wp(-hw, spring - 2.2), MAT.CLAD, 2, nh, j * 9, foot);
      // the gallery: its face (pierced), its floor
      m.quad(wp(-hw - 0.25, spring - 2.2, 0.6), wp(hw + 0.25, spring - 2.2, 0.6), wp(hw + 0.25, spring, 0.6), wp(-hw - 0.25, spring, 0.6), MAT.CLAD, 5, nh, j * 9, 0);
      m.quad(wp(-hw, spring, 0), wp(hw, spring, 0), wp(hw + 0.25, spring, 0.6), wp(-hw - 0.25, spring, 0.6), MAT.MARBLE, 260, [0, 0, 1]);
      m.quad(wp(-hw, spring - 2.2, 0), wp(hw, spring - 2.2, 0), wp(hw + 0.25, spring - 2.2, 0.6), wp(-hw - 0.25, spring - 2.2, 0.6), MAT.MARBLE, 260, [0, 0, -1]);
      // the half-dome's field over this side
      m.patch(6, 16, (a, b) => {
        const t = b * (Math.PI / 2) * 0.985, mm = ap * Math.cos(t);
        const u = (2 * a - 1) * mm * Math.tan(Math.PI / 8);
        return [cx + nh[0] * mm + th[0] * u, cy + nh[1] * mm + th[1] * u, spring + rise * Math.sin(t)];
      }, (a, b) => [(2 * a - 1) * ap * Math.cos(b * (Math.PI / 2) * 0.985) * Math.tan(Math.PI / 8), b * 16.2], MAT.TILE, 8 + j, (p) => [nh[0], nh[1], 0.3 + 0.1 * (p[2] - spring)]);
    }
  }

  // --- the exedra on the octagon's south-west side: its drum and its roof ---------------------------------------------------
  {
    const c1 = corner(1, R0), c2 = corner(2, R0);
    const mid: P2 = [(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2];
    const an = faceAngle(1);
    const n1: P2 = [Math.cos(an), Math.sin(an)], t1: P2 = [-Math.sin(an), Math.cos(an)];
    const { radius: R, foot, eave, top } = EXEDRA;
    const at = (a: number, r: number, z: number): V3 => [mid[0] + n1[0] * r * Math.sin(Math.PI * a) - t1[0] * r * Math.cos(Math.PI * a), mid[1] + n1[1] * r * Math.sin(Math.PI * a) - t1[1] * r * Math.cos(Math.PI * a), z];
    const outw = (p: V3): V3 => [p[0] - mid[0], p[1] - mid[1], 0.2];
    m.patch(24, 2, (a, b) => at(a, R, lerp(foot, eave, b)), (a, b) => [a * Math.PI * R, lerp(foot, eave, b)], MAT.CLAD, 3, outw);
    m.patch(24, 1, (a, b) => at(a, lerp(R, R + 0.35, b), eave + 0.3 * b), (a, b) => [a * Math.PI * R, b * 0.4], MAT.MARBLE, 270, (p) => [p[0] - mid[0], p[1] - mid[1], -2]);
    m.patch(24, 8, (a, b) => at(a, (R + 0.35) * (1 - b), lerp(eave + 0.3, top, b ** 0.8)), (a, b) => [(a - 0.5) * Math.PI * (R + 0.35) * (1 - b), b * 6.8], MAT.TILE, 14, (p) => [p[0] - mid[0], p[1] - mid[1], 4]);
  }

  // Every triangle wound so that its face looks the way its normals do (the far sides are then not drawn at all), and
  // what is solid all over put before what has openings (the rail, the buttresses' ways through, the drum's walls).
  const solidI: number[] = [], cutI: number[] = [];
  for (let t = 0; t < m.i.length; t += 3) {
    let a = m.i[t], b = m.i[t + 1], c = m.i[t + 2];
    const P = (k: number): V3 => [m.v[k * STRIDE], m.v[k * STRIDE + 1], m.v[k * STRIDE + 2]];
    const N = (k: number): V3 => [m.v[k * STRIDE + 3], m.v[k * STRIDE + 4], m.v[k * STRIDE + 5]];
    const g = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    const na = N(a), nb = N(b), nc = N(c);
    if (dot(g, [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]) < 0) [b, c] = [c, b];
    const mat = m.v[a * STRIDE + 8];
    (mat === MAT.RAIL || mat === MAT.FIN || mat === MAT.DRUM || mat === MAT.NAVE ? cutI : solidI).push(a, b, c);
  }
  m.i = [...solidI, ...cutI];
  const solid = solidI.length;
  const drawn = m.i.length;
  // --- the bell tower: only its shadow --------------------------------------------------------------------------------------
  m.box(TOWER_BOX.x0, TOWER_BOX.y0, 0, TOWER_BOX.x1, TOWER_BOX.y1, TOWER_BOX.top, MAT.MARBLE, 0);

  const vertices = new Float32Array(m.v), indices = new Uint32Array(m.i);
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vertices.length; i += STRIDE) for (let c = 0; c < 3; c++) {
    min[c] = Math.min(min[c], vertices[i + c]);
    max[c] = Math.max(max[c], vertices[i + c]);
  }
  return { vertices, indices, solid, drawn, min, max };
}

/** The gallery round the lantern's foot: where a visitor stands at angle a (radians from the axis). */
export function galleryAt(a: number): V3 {
  const r = PLATFORM_R - 0.3;
  return [Math.cos(a) * r, Math.sin(a) * r, PLATFORM + 0.1];
}
