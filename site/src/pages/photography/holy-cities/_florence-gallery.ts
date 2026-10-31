// Florence, near: the gallery ("ballatoio", Sgrilli's "ringhiera") that crowns the south aisle's wall, as triangles in
// metres for _florence-view.ts to render through the room's own camera (WebGL, a depth buffer, a shadow map from the
// same sun as the far view's). Second round, October 7, 2026: the first round's slab on stepped boxes is gone.
//
// WHAT IT IS BUILT FROM
//   Sailko's photograph of this gallery taken level with it from the bell tower, "Santa maria del fiore, doccione 01"
//     (its page offers GFDL, CC BY-SA 3.0 or CC BY 2.5, the reuser's choice; taken under CC BY 2.5 and credited so in
//     the colophon, which names the use: none of the photograph's pixels are shown, the gallery is modelled after what
//     it shows), https://commons.wikimedia.org/wiki/File:Santa_maria_del_fiore,_doccione_01.JPG : the corbels in
//     three tiers, each ending in a rolled nose and standing farther out than the one under it, their cheeks cut with
//     two sunk squares to a tier; a red marble abacus on each; on the abaci a white arcade, one pointed arch with a
//     cusp each side to a bay, sunk triangles of the green in its spandrels and cusps, the vault behind each arch as
//     deep as the corbels stand out; behind the arches the wall in the green with a red course; between the corbels a
//     white slab in a green border with a roundel inlaid in it, each bay's its own; a white moulded sill under the
//     corbels' feet.
//   Sgrilli's engraved profile of it, "C. Ringhiera di Marmi", on plate XIII of B. S. Sgrilli, Descrizione e studj
//     dell'insigne fabbrica di S. Maria del Fiore (Florence, 1733), after G. B. Nelli (Rijksmuseum RP-P-OB-39.197,
//     "Fig. XIII A", https://hdl.handle.net/10934/RM0001.COLLECT.65839, public domain), https://commons.wikimedia.org/wiki/File:Dwarsdoorsnede_van_gewelf_en_zijbeuk_van_de_Santa_Maria_del_Fiore_te_Florence,_RP-P-OB-39.197.jpg :
//     the order of the parts from the sill to the coping and their shares of the height.
//   Its height: the builders' own figure for the tribunes' gallery of corbels and parapet, 4 3/4 braccia (2.77 m),
//     November 1404, in C. Guasti, Santa Maria del Fiore (Florence, 1887), document 425,
//     https://archive.org/details/santamariadelfio00guas .
//
// WHAT IS ESTIMATED, AND WHAT IS LEFT OUT (said in _duomo.ts's header too)
//   No source gives a bay's width or a corbel's size. They are scaled from the photograph's own proportions (a
//     corbel's height is 0.86 of a bay; the arcade's 0.71) with the bay at 0.62 m, the first round's figure. Sgrilli's
//     shares of 2.77 m would make the corbels about 0.63 m high and the bay nearer 0.72 m: the gallery here is drawn
//     at about seven eighths of that, because the page gives it 1.31 m between its top and the first photograph and
//     its top is where the descent's arithmetic has it (_florence-view.ts).
//   Left out: the parapet that stands on the walk's edge (square panels, each a circle pierced with a quatrefoil,
//     under a flat coping: 0.9 m more) and the frieze of small quatrefoils under it, which would bring the gallery
//     into the window a third of a screen sooner and over the drum and the roof; the leaf carved under each nose; the
//     gargoyles on their colonnettes under the sill; the roundels' figures that are not plain geometry (a lamb, a
//     lily, the Medici arms). The moulding of the cornice at the walk's edge and of the sill are drawn as an ogee
//     under a fillet: their true sections are not in either source at a size to measure.
//
// THE END BAYS (fourth round, October 7, 2026). The rail's words lie over the gallery's first bays as it passes, and
//   they need every painted pixel behind them light. Those bays are built for it, not veiled: `blind` bays from the
//   gallery's start have their arches closed, each by one slab of the white set BLIND_BACK behind the arcade's face
//   (the arch's own edge throws its shadow on it), solid behind it to the wall (its underside shows from below, where
//   an open bay shows its vault); and every stone from the start to the first
//   open arch's jamb is marked an end stone (its material's number is 8 more), which the shader reads: the inlay and
//   the red members there are of paler marble and the shade is held up by the light thrown back into it
//   (_florence-glsl.ts GAL_FS). The cornice, the string, the sill and the floor are jointed at that jamb. The open
//   bays' stones keep their own numbers, so each looks as it did.
//
// The frame: x metres along the wall from the gallery's start (off the window's left: _florence-view.ts FLANK), y metres up from the walk's floor
// (so everything is under 0), z metres into the wall from the wall plane (so everything stands at z <= 0). A vertex
// is thirteen numbers: its place, its normal, two surface coordinates in metres, its material, its stone's own number,
// how open the place is to the sky (1: wholly), and how far it is from the stone's two nearest joints.
import type { P2, V3 } from './_duomo-model';

/** Levels in metres under the walk's floor, the bay, the corbels' width and how far the cornice stands out. */
export const GAL = { out: 0.62, pitch: 0.62, lead: -0.185, corbelW: 0.19, arch: 0.12, abacus: 0.56, corbel: 0.645, sill: 1.175, foot: 1.26, face: 0.54, jamb: 0.21 } as const;
/** An end stone's material is its own plus this (the shader's `endS`). */
export const GEND = 8;
/** Materials (the fragment shader's branches). */
export const GMAT = { WHITE: 0, RED: 1, CHEEK: 2, ARCADE: 3, FLOOR: 4 } as const;
export const GSTRIDE = 13;

export interface GalleryMesh {
  vertices: Float32Array;
  indices: Uint32Array;
  min: V3;
  max: V3;
  length: number;
}

const FRONT = GAL.face;   // the arcade's face, out from the wall
const BACK = 0.455;       // its back
const JAMB = GAL.jamb;    // an arch's half width
const BLIND_BACK = 0.045; // a blind arch's slab stands this far behind the face
const SPRING = 0.1;       // where it springs, over the abaci's tops
const TIER_OUT = [0.5, 0.36, 0.215];

type Occ = number | ((d: number, y: number) => number);
interface Run { pts: P2[]; smooth: boolean; mat: number; occ: Occ; joints?: boolean }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bez = (p: P2[], n: number): P2[] => {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u ** 3 * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t ** 3 * p[3][0], u ** 3 * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t ** 3 * p[3][1]]);
  }
  return out;
};

class G {
  v: number[] = [];
  i: number[] = [];
  n = 0;
  stone = 1;
  /** what is added now is an end stone; and where along the wall the end stones stop (a profile drawn out across it is jointed there) */
  end = false;
  endX = -Infinity;
  /** a vertex: x, y, d (out from the wall), its normal in the same three, then the rest */
  add(x: number, y: number, d: number, nx: number, ny: number, nd: number, u: number, w: number, mat: number, seed: number, occ: number, ja = 1, jb = 1): number {
    const l = Math.hypot(nx, ny, nd) || 1;
    this.v.push(x, y, -d, nx / l, ny / l, -nd / l, u, w, mat + (this.end ? GEND : 0), seed, occ, ja, jb);
    return this.n++;
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.i.push(a, b, c, a, c, d);
  }
  /**
   * A profile (runs of points [d, y], walked so that the stone is on the right hand: out along a top, down a face, back
   * along an underside) drawn out along the wall from x0 to x1, cut into stones `len` long.
   */
  extrude(runs: Run[], x0: number, x1: number, len: number, phase: number): void {
    const cuts: number[] = [x0];
    for (let x = x0 - phase + len; x < x1 - 0.05; x += len) if (x > x0 + 0.05) cuts.push(x);
    cuts.push(x1);
    const was = this.end;
    for (let s = 0; s + 1 < cuts.length; s++) {
      const seed = this.stone++;
      // (a stone the end stones' line crosses is two stones there, of the one number: every other stone is as it was)
      const split = this.endX > cuts[s] + 1e-4 && this.endX < cuts[s + 1] - 1e-4;
      for (const [xa, xb] of split ? [[cuts[s], this.endX], [this.endX, cuts[s + 1]]] : [[cuts[s], cuts[s + 1]]]) {
      this.end = xb <= this.endX + 1e-4;
      for (const r of runs) {
        const P = r.pts;
        const occ = (p: P2) => (typeof r.occ === 'number' ? r.occ : r.occ(p[0], p[1]));
        const seg = P.slice(1).map((p, k) => {
          const dd = p[0] - P[k][0], dy = p[1] - P[k][1], l = Math.hypot(dd, dy) || 1;
          return { n: [-dy / l, dd / l] as P2, l };
        });
        const run: number[] = [0];
        seg.forEach((g) => run.push(run[run.length - 1] + g.l));
        const j = r.joints === false ? [1, 1, 1, 1] : [0, xb - xa, xb - xa, 0];
        const u0 = r.joints === false ? xa - x0 : 0;
        const put = (p: P2, n: P2, w: number): [number, number] => [
          this.add(xa, p[1], p[0], 0, n[1], n[0], u0, w, r.mat, seed, occ(p), j[0], j[1]),
          this.add(xb, p[1], p[0], 0, n[1], n[0], u0 + xb - xa, w, r.mat, seed, occ(p), j[2], j[3]),
        ];
        if (r.smooth) {
          const ring = P.map((p, k) => {
            const a = seg[Math.max(0, k - 1)].n, b = seg[Math.min(seg.length - 1, k)].n;
            return put(p, [a[0] + b[0], a[1] + b[1]], run[k]);
          });
          for (let k = 0; k + 1 < ring.length; k++) this.quad(ring[k][0], ring[k][1], ring[k + 1][1], ring[k + 1][0]);
        } else {
          for (let k = 0; k < seg.length; k++) {
            const a = put(P[k], seg[k].n, run[k]), b = put(P[k + 1], seg[k].n, run[k + 1]);
            this.quad(a[0], a[1], b[1], b[0]);
          }
        }
      }
      }
    }
    this.end = was;
  }
  /** A flat piece in a plane of constant x: corners [d, y] in order round it; the normal is +x or -x. */
  cheek(x: number, pts: P2[], side: number, mat: number, seed: number, occ: (d: number, y: number) => number, uv: (d: number, y: number) => P2, ja = 1, jb = 1): void {
    const ids = pts.map((p) => {
      const t = uv(p[0], p[1]);
      return this.add(x, p[1], p[0], side, 0, 0, t[0], t[1], mat, seed, occ(p[0], p[1]), ja, jb);
    });
    for (let k = 1; k + 1 < ids.length; k++) this.i.push(ids[0], ids[k], ids[k + 1]);
  }
}

/** A corbel tier's face, top to foot: the fillet, the quirk under it, the rolled nose, the hollow back to the next tier. [d, y from the tier's head] */
function tierProfile(out: number, next: number, h: number): { fillet: P2[]; quirk: P2[]; nose: P2[] } {
  const r = 0.05, cd = out - 0.006, cy = -0.022 - r;
  const nose: P2[] = [];
  for (let k = 0; k <= 12; k++) {
    const a = ((90 - (180 * k) / 12) * Math.PI) / 180;
    nose.push([cd + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  const y0 = cy - r, A = cd - next, B = h + y0;
  for (let k = 1; k <= 10; k++) {
    const s = ((k / 10) * Math.PI) / 2;
    nose.push([next + A * (1 - Math.sin(s)), y0 - B * (1 - Math.cos(s))]);
  }
  return { fillet: [[out, 0], [out, -0.022]], quirk: [[out, -0.022], [cd, -0.022]], nose };
}

/** An arch's outline, the right half, from the jamb's foot to the apex: [x from the bay's middle, y over the abaci's tops]; `tip` is the cusp's place in it. */
function archOutline(): { pts: P2[]; spring: number; tip: number } {
  const side = bez([[JAMB, SPRING], [0.225, 0.17], [0.19, 0.245], [0.118, 0.25]], 12);
  const top = bez([[0.118, 0.25], [0.165, 0.285], [0.09, 0.36], [0, 0.4]], 14);
  const pts: P2[] = [[JAMB, 0], ...side, ...top.slice(1)];
  return { pts, spring: 1, tip: 1 + 12 };
}

/**
 * The gallery from its start to `length` metres along the wall (the bays that fit, the last one whole). Its first
 * `blind` bays are the end bays: their arches closed, their stones marked (the header).
 */
export function buildGallery(length: number, blind = 0): GalleryMesh {
  const g = new G();
  const { pitch: P, corbelW: CW } = GAL;
  const bays = Math.max(1, Math.ceil((length - GAL.lead) / P));
  const L = GAL.lead + (bays + 0.5) * P;
  const centre = (k: number) => GAL.lead + (k + 0.5) * P;
  // the end stones stop at the first open arch's jamb
  g.endX = blind > 0 ? centre(blind) + P / 2 - JAMB : -Infinity;
  const H = (GAL.sill - GAL.corbel) / 3;
  const top = GAL.abacus - GAL.arch;       // the arcade's height

  // --- the walk's floor, the cornice at its edge, the string under it ---------------------------------------------------
  const ogee = (d0: number, y0: number, d1: number, y1: number, n = 10): P2[] => {
    const out: P2[] = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = t * t * (3 - 2 * t);
      out.push([lerp(d0, d1, s), lerp(y0, y1, t)]);
    }
    return out;
  };
  g.extrude([{ pts: [[0, 0], [GAL.out, 0]], smooth: false, mat: GMAT.FLOOR, occ: 1, joints: false }], 0, L, 99, 0);
  g.extrude([
    { pts: [[GAL.out, 0], [GAL.out, -0.022]], smooth: false, mat: GMAT.RED, occ: 1 },
    { pts: [[GAL.out, -0.022], [GAL.out - 0.004, -0.022]], smooth: false, mat: GMAT.RED, occ: 0.7 },
    { pts: ogee(GAL.out - 0.004, -0.022, 0.572, -0.075), smooth: true, mat: GMAT.RED, occ: (_d, y) => 0.95 - 0.25 * ((-y - 0.022) / 0.053) },
    { pts: [[0.572, -0.075], [0.548, -0.075]], smooth: false, mat: GMAT.RED, occ: 0.55 },
  ], 0, L, 2 * P, 0.37);
  const roll: P2[] = [];
  for (let k = 0; k <= 10; k++) {
    const a = ((90 - 18 * k) * Math.PI) / 180;
    roll.push([0.548 + 0.0225 * Math.cos(a), -0.0975 + 0.0225 * Math.sin(a)]);
  }
  g.extrude([
    { pts: roll, smooth: true, mat: GMAT.WHITE, occ: (_d, y) => 0.6 + 0.3 * Math.min(1, Math.max(0, (-0.0975 - y) / 0.0225 * 0.5 + 0.5)) },
    { pts: [[0.548, -GAL.arch], [FRONT, -GAL.arch]], smooth: false, mat: GMAT.WHITE, occ: 0.55 },
  ], 0, L, 1.5 * P, 0.61);

  // --- the sill under the corbels' feet -----------------------------------------------------------------------------------
  g.extrude([
    { pts: [[0, -GAL.sill], [0.07, -GAL.sill]], smooth: false, mat: GMAT.WHITE, occ: 0.8 },
    { pts: [[0.07, -GAL.sill], [0.07, -GAL.sill - 0.02]], smooth: false, mat: GMAT.WHITE, occ: 1 },
    { pts: [[0.07, -GAL.sill - 0.02], [0.066, -GAL.sill - 0.02]], smooth: false, mat: GMAT.WHITE, occ: 0.7 },
    { pts: ogee(0.066, -GAL.sill - 0.02, 0.012, -GAL.foot), smooth: true, mat: GMAT.WHITE, occ: (_d, y) => 0.95 - 0.2 * ((-y - GAL.sill - 0.02) / 0.065) },
    { pts: [[0.012, -GAL.foot], [0, -GAL.foot]], smooth: false, mat: GMAT.WHITE, occ: 0.6 },
  ], 0, L, 2.5 * P, 0.83);

  // --- what closes the gallery's end at its start, off the window (it throws shadow; the eye never stands left of it) ---
  const endSeed = g.stone++;
  g.end = blind > 0;
  g.cheek(0, [[0, 0], [GAL.out, 0], [GAL.out, -GAL.arch], [0, -GAL.arch]], -1, GMAT.WHITE, endSeed, () => 1, (d, y) => [d, -y]);
  g.cheek(0, [[0, -GAL.arch], [FRONT, -GAL.arch], [FRONT, -GAL.abacus], [0, -GAL.abacus]], -1, GMAT.WHITE, endSeed, () => 1, (d, y) => [d, -y]);

  const outline = archOutline();
  for (let k = 0; k <= bays; k++) {
    const xc = centre(k);
    // (the corbel under the last end bay's pier is an end stone, and its abacus)
    g.end = blind > 0 && k <= blind;
    // --- a corbel: three tiers, each one stone ------------------------------------------------------------------------------
    for (let j = 0; j < 3; j++) {
      // (the tier's face is drawn out across the corbel as one stone: its number is the next one, and its cheeks share it)
      const seed = g.stone;
      const y0 = -GAL.corbel - j * H;
      const out = TIER_OUT[j], next = j < 2 ? TIER_OUT[j + 1] : 0.045;
      const pr = tierProfile(out, next, H);
      const at = (p: P2): P2 => [p[0], y0 + p[1]];
      const hollow = (_d: number, y: number) => {
        const t = (y0 - y) / H;
        return t < 0.4 ? 0.95 : 0.95 - 0.42 * Math.min(1, (t - 0.4) / 0.45);
      };
      g.extrude([
        { pts: pr.fillet.map(at), smooth: false, mat: GMAT.WHITE, occ: 0.96, joints: false },
        { pts: pr.quirk.map(at), smooth: false, mat: GMAT.WHITE, occ: 0.6, joints: false },
        { pts: pr.nose.map(at), smooth: true, mat: GMAT.WHITE, occ: hollow, joints: false },
      ], xc - CW / 2, xc + CW / 2, 99, 0);
      // its two cheeks: from the wall out to the face, in strips down the profile
      const face: P2[] = [...pr.fillet, ...pr.nose].map(at);
      for (const side of [-1, 1]) {
        const x = xc + (side * CW) / 2;
        const occ = (d: number, y: number) => (0.5 + 0.38 * Math.min(1, d / out)) * (0.8 + 0.2 * Math.min(1, (y0 - y) / 0.08));
        const uv = (d: number, y: number): P2 => [d, y0 - y];
        for (let q = 0; q + 1 < face.length; q++) {
          const a = face[q], b = face[q + 1];
          if (Math.abs(a[1] - b[1]) < 1e-6) continue;
          g.cheek(x, [[0, a[1]], [a[0], a[1]], [b[0], b[1]], [0, b[1]]], side, GMAT.CHEEK, seed, occ, uv, out, 1);
        }
      }
    }
    // --- its abacus: a slab of the red, its corners canted, hollowed under ---------------------------------------------------
    {
      const seed = g.stone++;
      const yT = -GAL.abacus, yM = yT - 0.03, yB = -GAL.corbel;
      const plan = (a: number, D: number, c: number): P2[] => [[-a, 0], [-a, D - c], [-a + c, D], [a - c, D], [a, D - c], [a, 0]];
      const outer = plan(0.125, 0.575, 0.03), inner = plan(0.1, 0.515, 0.02);
      const rings: { pts: P2[]; y: number }[] = [{ pts: outer, y: yT }, { pts: outer, y: yM }];
      for (let q = 1; q <= 5; q++) {
        const t = q / 5, s = Math.sin((t * Math.PI) / 2);
        rings.push({ pts: outer.map((p, n) => [lerp(p[0], inner[n][0], s), lerp(p[1], inner[n][1], s)] as P2), y: lerp(yM, yB, t) });
      }
      for (let n = 0; n + 1 < outer.length; n++) {
        // one upright strip of the abacus's side between two corners of its plan, flat across, smooth down the hollow
        const col: [number, number][] = [];
        for (let q = 0; q < rings.length; q++) {
          const a = rings[q].pts[n], b = rings[q].pts[n + 1];
          // the strip's normal: across its plan edge, tilted by how the ring below draws in
          const ex = b[0] - a[0], ed = b[1] - a[1];
          let nx = ed, nd = -ex;
          const m = Math.hypot(nx, nd) || 1;
          nx /= m; nd /= m;
          let ny = 0;
          if (q >= 1) {
            const lo = rings[Math.min(rings.length - 1, q + 1)], hi = rings[Math.max(1, q - 1)];
            const mid = (r: { pts: P2[] }) => [(r.pts[n][0] + r.pts[n + 1][0]) / 2, (r.pts[n][1] + r.pts[n + 1][1]) / 2];
            const dIn = (mid(hi)[0] - mid(lo)[0]) * nx + (mid(hi)[1] - mid(lo)[1]) * nd;
            const dy = hi.y - lo.y;
            if (dy > 1e-6) ny = -dIn / dy;
            if (q === 1) ny = 0;
          }
          const occ = q <= 1 ? 0.92 : 0.9 - 0.35 * ((q - 1) / 5);
          const w = yT - rings[q].y;
          // (the top band's foot is a hard edge: its vertices are not shared with the hollow's)
          col.push([g.add(xc + a[0], rings[q].y, a[1], nx, ny, nd, a[0] + a[1], w, GMAT.RED, seed, occ), g.add(xc + b[0], rings[q].y, b[1], nx, ny, nd, b[0] + b[1], w, GMAT.RED, seed, occ)]);
          if (q === 1) {
            const lo = rings[2];
            const mid = (r: { pts: P2[] }) => [(r.pts[n][0] + r.pts[n + 1][0]) / 2, (r.pts[n][1] + r.pts[n + 1][1]) / 2];
            const dIn = (mid(rings[1])[0] - mid(lo)[0]) * nx + (mid(rings[1])[1] - mid(lo)[1]) * nd;
            const ny2 = -dIn / (rings[1].y - lo.y);
            col.push([g.add(xc + a[0], rings[q].y, a[1], nx, ny2, nd, a[0] + a[1], w, GMAT.RED, seed, 0.8), g.add(xc + b[0], rings[q].y, b[1], nx, ny2, nd, b[0] + b[1], w, GMAT.RED, seed, 0.8)]);
          }
        }
        g.quad(col[0][0], col[0][1], col[1][1], col[1][0]);
        for (let q = 2; q + 1 < col.length; q++) g.quad(col[q][0], col[q][1], col[q + 1][1], col[q + 1][0]);
      }
      // its top, round the arcade's pier
      const hub = g.add(xc, yT, 0.3, 0, 1, 0, 0, 0.3, GMAT.RED, seed, 0.7);
      const rim = outer.map((p) => g.add(xc + p[0], yT, p[1], 0, 1, 0, p[0], p[1], GMAT.RED, seed, 0.75));
      for (let n = 0; n < rim.length; n++) g.i.push(hub, rim[n], rim[(n + 1) % rim.length]);
      // its underside, round the corbel's head
      const hub2 = g.add(xc, yB, 0.3, 0, -1, 0, 0, 0.3, GMAT.RED, seed, 0.5);
      const rim2 = inner.map((p) => g.add(xc + p[0], yB, p[1], 0, -1, 0, p[0], p[1], GMAT.RED, seed, 0.5));
      for (let n = 0; n < rim2.length; n++) g.i.push(hub2, rim2[n], rim2[(n + 1) % rim2.length]);
    }
    if (k === bays) break;

    // --- the bay to this corbel's right: the arcade's face with its arch, the arch's reveal, the vault behind it -------------
    const xm = xc + P / 2, yb = -GAL.abacus;
    const pierSeed = [100000 + k, 100000 + k + 1];
    const shut = k < blind;
    g.end = shut;
    let slabSeed = 0;
    for (const side of [-1, 1]) {
      const archSeed = g.stone++;
      const pSeed = pierSeed[side < 0 ? 0 : 1];
      const X = (x: number) => xm + side * x, Y = (y: number) => yb + y;
      const fv = (x: number, y: number, seed: number, ja: number, jb: number) => g.add(X(x), Y(y), FRONT, 0, 0, 1, side * x, y, GMAT.ARCADE, seed, 0.78 + 0.18 * Math.min(1, (top - y) / 0.05), ja, jb);
      // the pier's block, under the springing
      g.quad(fv(JAMB, 0, pSeed, 1, SPRING), fv(P / 2, 0, pSeed, 1, SPRING), fv(P / 2, SPRING, pSeed, 1, 0), fv(JAMB, SPRING, pSeed, 1, 0));
      // the arch's stone: from the outline out to the bay's edge and its top
      const O = outline.pts;
      const border: P2[] = [];
      for (let q = outline.spring; q < O.length; q++) {
        const t = (q - outline.spring) / (O.length - 1 - outline.spring);
        // (the outline's points are paired with places along the bay's edge and then its top, in step)
        const along = t * (top - SPRING + P / 2);
        border.push(along <= top - SPRING ? [P / 2, SPRING + along] : [P / 2 - (along - (top - SPRING)), top]);
      }
      // (its joints: at the apex, over the pier's middle, and along the springing)
      const jo = (x: number, y: number): [number, number] => [Math.min(x, P / 2 - x), y - SPRING];
      let prev: [number, number] | null = null;
      let prevB: P2 | null = null;
      for (let q = outline.spring; q < O.length; q++) {
        const o = O[q], b = border[q - outline.spring];
        const cur: [number, number] = [fv(o[0], o[1], archSeed, ...jo(o[0], o[1])), fv(b[0], b[1], archSeed, ...jo(b[0], b[1]))];
        if (prev && prevB) {
          g.quad(prev[0], prev[1], cur[1], cur[0]);
          if (prevB[0] === P / 2 && b[1] === top && b[0] < P / 2) {
            // round the bay's upper corner
            const c = fv(P / 2, top, archSeed, ...jo(P / 2, top));
            g.i.push(prev[1], c, cur[1]);
          }
        }
        prev = cur;
        prevB = b;
      }
      // the reveal: the arch's edge, from the face back to the arcade's back
      const pieces: [number, number][] = [[0, outline.spring], [outline.spring, outline.tip], [outline.tip, O.length - 1]];
      for (const [a, b] of pieces) {
        let run = 0;
        const ring: [number, number][] = [];
        for (let q = a; q <= b; q++) {
          const p0 = O[Math.max(a, q - 1)], p1 = O[Math.min(b, q + 1)];
          const tx = p1[0] - p0[0], ty = p1[1] - p0[1];
          if (q > a) run += Math.hypot(O[q][0] - O[q - 1][0], O[q][1] - O[q - 1][1]);
          const seed = q <= outline.spring && a === 0 ? pSeed : archSeed;
          // (a blind arch's reveal goes back to its slab and no farther)
          const back = shut ? FRONT - BLIND_BACK : BACK;
          ring.push([
            g.add(X(O[q][0]), Y(O[q][1]), FRONT, side * -ty, tx, 0, run, 0, GMAT.WHITE, seed, shut ? 0.9 : 0.8),
            g.add(X(O[q][0]), Y(O[q][1]), back, side * -ty, tx, 0, run, FRONT - back, GMAT.WHITE, seed, shut ? 0.78 : 0.5),
          ]);
        }
        for (let q = 0; q + 1 < ring.length; q++) g.quad(ring[q][0], ring[q][1], ring[q + 1][1], ring[q + 1][0]);
      }
      // the vault behind: a plain pointed barrel back to the wall, a little wider than the arch
      const vaultSeed = g.stone++;
      if (side < 0) slabSeed = vaultSeed;
      if (!shut) {
        const seed = vaultSeed;
        const hw = JAMB + 0.012, rise = 0.315, e = (rise * rise - hw * hw) / (2 * hw), R = hw + e;
        const sec: { p: P2; n: P2 }[] = [{ p: [hw, 0], n: [-1, 0] }];
        const amax = Math.acos(e / R);
        for (let q = 0; q <= 14; q++) {
          const a = (amax * q) / 14;
          sec.push({ p: [-e + R * Math.cos(a), SPRING + R * Math.sin(a)], n: [-Math.cos(a), -Math.sin(a)] });
        }
        let run = 0;
        const ring: [number, number][] = [];
        sec.forEach((s, q) => {
          if (q > 0) run += Math.hypot(s.p[0] - sec[q - 1].p[0], s.p[1] - sec[q - 1].p[1]);
          ring.push([
            g.add(X(s.p[0]), Y(s.p[1]), BACK, side * s.n[0], s.n[1], 0, run, 0, GMAT.WHITE, seed, 0.5),
            g.add(X(s.p[0]), Y(s.p[1]), 0, side * s.n[0], s.n[1], 0, run, BACK, GMAT.WHITE, seed, 0.26),
          ]);
        });
        for (let q = 0; q + 1 < ring.length; q++) g.quad(ring[q][0], ring[q][1], ring[q + 1][1], ring[q + 1][0]);
      }
    }
    if (shut) {
      // the slab that closes the arch: one stone of the white behind the whole opening (the face hides what of it is
      // not in the arch), a little open to the sky's light (its coordinates begin well under a face's head: nothing
      // drips on it from a ledge)
      const d = FRONT - BLIND_BACK, hw = JAMB + 0.03, hi = top + 0.01;
      const sv = (x: number, y: number) => g.add(xm + x, yb + y, d, 0, 0, 1, x, 0.5 + hi - y, GMAT.WHITE, slabSeed, 0.88 - 0.1 * Math.min(1, Math.max(0, (y - 0.2) / 0.2)));
      g.quad(sv(-hw, 0), sv(hw, 0), sv(hw, hi), sv(-hw, hi));
    }
  }
  g.end = blind > 0;
  if (blind > 0) {
    // what is behind the blind arches is stone to the wall: its underside at the arcade's foot, from the gallery's
    // start to the first open bay's vault, seen from below between the abaci (where an open bay shows its vault)
    const x1 = centre(blind) + P / 2 - JAMB - 0.012, yb = -GAL.abacus;
    const uv = (x: number, d: number) => g.add(x, yb, d, 0, -1, 0, x, d, GMAT.WHITE, 200000, 0.62 + 0.25 * (d / FRONT));
    g.quad(uv(0, 0), uv(x1, 0), uv(x1, FRONT), uv(0, FRONT));
  }
  // the arcade's face over the first corbel's left half, to the gallery's start
  {
    const seed = g.stone++;
    const x1 = centre(0), yb = -GAL.abacus;
    const fv = (x: number, y: number) => g.add(x, yb + y, FRONT, 0, 0, 1, x - x1 - P / 2, y, GMAT.ARCADE, seed, 0.9, x, 1);
    if (x1 > 0.01) g.quad(fv(0, 0), fv(x1, 0), fv(x1, top), fv(0, top));
  }
  g.end = false;

  // Every triangle wound so that its face looks the way its normals do.
  const idx = g.i;
  const S = GSTRIDE;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const P3 = (k: number): V3 => [g.v[k * S], g.v[k * S + 1], g.v[k * S + 2]];
    const N3 = (k: number): V3 => [g.v[k * S + 3], g.v[k * S + 4], g.v[k * S + 5]];
    const pa = P3(a), pb = P3(b), pc = P3(c);
    const e1: V3 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], e2: V3 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const gn: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const na = N3(a), nb = N3(b), nc = N3(c);
    if (gn[0] * (na[0] + nb[0] + nc[0]) + gn[1] * (na[1] + nb[1] + nc[1]) + gn[2] * (na[2] + nb[2] + nc[2]) < 0) {
      idx[t + 1] = c;
      idx[t + 2] = b;
    }
  }
  const vertices = new Float32Array(g.v), indices = new Uint32Array(idx);
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let q = 0; q < vertices.length; q += S) for (let c = 0; c < 3; c++) {
    min[c] = Math.min(min[c], vertices[q + c]);
    max[c] = Math.max(max[c], vertices[q + c]);
  }
  return { vertices, indices, min, max, length: L };
}
