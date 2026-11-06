// The lookout where he stood (November 6; Jack, November 5: "there's a little guard railing, and there's definitely a
// like a tourist path ... even if it's just kind of a boardwalk that goes out to like here ... the path with the
// little fence, even if there's just a little viewer area there"; "there's no path from where I was standing. I
// wasn't in the brush"; "it would be cool if we made this more lively, like having the exact spot where people
// actually take pictures here"). The timber boardwalk from the foot of the steps along the brink to the viewpoint
// and on east past the cut, its two viewing bays, the steps down to it from the clifftop's path, their balustrades,
// and eight tourists. Where everything lies and why is pipeline/australia_lookout.py (its docstring is the manual),
// from OpenStreetMap's ways and the cut's own heights, into lookout-walk.json; here it is built. Lookout cut only.
//
// WHAT IS DRAWN, in four draws (and three into the shadow map):
//   - the decks ("lookout deck"): every deck as a closed slab 0.22 m deep (its top, its fascia round it, its
//     underside: the shadow map is drawn from back faces, light.ts), the treads of the steps as blocks set into the
//     bank, a timber kerb on every edge with no balustrade, and under any deck standing off the ground its piles and
//     bearers. One plain mesh with its positions on the CPU (a session standing a figure of him on it raycasts it:
//     userData.stand). The boards are in the material, not the geometry: boards 140 mm wide with 5 mm gaps, across the
//     walk (along the arc of its centreline), each board its own tone of weathered timber, a faint grain along it; the
//     gaps box-filtered over the pixel's footprint (tsl-helpers filteredPulsePeriodic), so far off the deck runs to its
//     mean, not to a moire. Albedos: silvered timber (SILVER, BROWN: a board in ten less weathered), each board's
//     lightness its own within 7%, the gaps a fifth of it; set against the island's exposure (1.5, the neutral curve)
//     so the sunlit deck shows as the mid grey of a weathered boardwalk, well under his sand (a first pass at 0xa59e92
//     read as pale concrete from the steps).
//   - the balustrades ("australia walk railings"): the Twelve Apostles' lookouts' kind, steel posts with a timber
//     handrail at 1.05 m and tensioned wires between (the wires are their own draw, below); the steps' handrails 0.9 m
//     over the nosings with a steel mid rail. Posts dark powder-coated steel (0x34373b), the handrail timber (0x9a9284).
//   - the wires ("australia walk wires"): seven stainless wires, 6 mm, no shadow.
//   - the people ("australia tourists"): below.
// THIN THINGS AT A DISTANCE. A post is 50 mm, a wire 6 mm: past a few tens of metres they are under a device pixel and
// would shimmer as the camera moves. So every rail, post and wire is widened about its own axis (its `axis`
// attribute: the point on its centreline and its true half-thickness) to at least WIDEN device pixels, and its
// opacity is its true share of that width, drawn through the frame's alpha to coverage (renderer.ts: four samples a
// pixel under MSAA, the frame's coverage threshold without): a line a pixel wide at its true weight, not a dashed
// one. The wires fade out between WIRE_FADE metres (gone, they cost nothing: collapsed to their axis); the posts and
// rails between RAIL_FADE metres, so from the opening orbit (837 m and more) none of it is drawn. The width is worked
// out from the main camera (`eye`, set every frame), so the shadow pass, which runs the same position node, casts
// the same posts.
//
// THE PEOPLE. Eight of the Holy Cities crowd's MakeHuman figures (CC0; pipeline/holy_cities_people.py makes them,
// pipeline/australia_lookout.py copies the eight into /_islands/australia/people.bin), dressed for a 21-degree March
// afternoon on the clifftop (t-shirts and light jackets, jeans and chinos, a pair of shorts, caps, sunglasses: their
// `look` in the JSON), standing where people stand to take this picture: two at the rail of his bay south of his spot
// (none within 1.3 m of it: another session stands him there with his camera), four at the viewpoint's seaward rails,
// one coming down the steps, one at the rail of the eastward leg. The crowd's `phone` pose (a phone up to film) for
// four of them, `rest` for the other four; the crowd's sprigs and fronds are its own meshes and are not drawn here, so a
// hand that held one is a hand at rest. Each figure is placed, turned and coloured on the CPU into one mesh a level of detail (near
// about 1,500 triangles a figure, mid 400, low 150; one draw at a time, the level by the camera's distance to the
// nearest of them), with the crowd's two idle motions as offsets (probe-crowd.ts's `moves`: the head turning and the
// weight shifting, each on a rate of its own, no two in step), a cap where they wear one. Under the governor's
// tiers 3 and 4 the levels come nearer.
//
// THE GROUND (def.ts): the clifftop's paths are drawn into the ground, pale gravel and asphalt, from footprint()'s
// raster (the mainland texture's blue); and the heath keeps off the decks, the steps and the paths (keepOff, used by
// heath/field.ts as it places and heath/kit.ts as it splits): shrubs with 0.25 m to spare, grass and mats brushing the
// edges as real heath does.
//
// THE INTRO'S HAND-OVER. The film's last pose (australia 329.03,11.75,-107.11 h120.6 p-6.4 f32) stands in the cove
// below the cliff looking west-north-west at the stacks; everything built here lies on the clifftop 36 m above it and
// behind the camera (nearest the view, the viewpoint's bay: 44 m off, 108 degrees from where it looks, the frame's edge
// 26 degrees out), so nothing new shows at the hand-over and nothing fades in (photographed headless at that pose, with
// and without ?lookout=0). Everything is built in def.build, before the island is up.
//
// Lab: ?lookout=0 leaves it all out (decks, people, the paths in the ground and the heath's keep-off); ?tourists=0 the
// people only. window.__lookout: what was built and its triangles, feet() (each person's feet against the deck under
// them, by a ray down) and vantage() (the deck's top under his eye, by the same ray the photographer's figure uses).
import { BufferAttribute, BufferGeometry, ClippingGroup, Color, Mesh, MeshStandardNodeMaterial, Raycaster, Vector2, Vector3 } from 'three/webgpu';
import { attribute, clamp, float, floor, fract, fwidth, hash, length, max, mix, mx_noise_float, positionLocal, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import type { IslandContext, TslNode } from '../types';
import { filteredPulsePeriodic } from '../tsl-helpers';
import { loadPeople, PART, type Figure } from '../holy-cities/people';
import walkFile from './lookout-walk.json';
import metaLookout from './lookout/heights.json';

type V2 = [number, number];
type V3 = [number, number, number];
interface DeckRec {
  name: string;
  kind: 'bay' | 'walk' | 'steps';
  way: number | null;
  pts: V2[];
  y: number[];
  le: V2[];
  re: V2[];
  treads?: [number, number, number][];
}
interface PersonRec {
  fig: string;
  where: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  look: { top: string; shirt: string; hem: 'legs' | 'top'; legs: string; shoes: string; hair: number; skin: number; glasses?: boolean; cap?: string; shorts?: boolean };
}
interface WalkFile {
  vantage: V3;
  decks: DeckRec[];
  rails: { kind: 'balustrade' | 'handrail'; pts: [number, number, number, number][] }[];
  kerbs: { pts: V3[] }[];
  piles: [number, number, number, number][];
  bearers: [number, number, number, number, number][];
  paths: { way: number; surface: string; width: number; pts: V2[] }[];
  people: PersonRec[];
}
const WALK = walkFile as unknown as WalkFile;

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia`;
const PEOPLE_URL = `${BASE}/people.bin`;

/** The boards' albedos (sRGB): silvered and, a board in ten, less weathered (the head: WHAT IS DRAWN). */
const SILVER = 0x8d8679;
const BROWN = 0x857360;
/** A deck's depth under its top: boards, joists and the fascia that hides them. */
const DECK_T = 0.22;
/** Boards: their pitch and the gap between them, metres. */
const BOARD = 0.145;
const GAP = 0.005;
/** Thin things are drawn at least this many device pixels wide (THIN THINGS AT A DISTANCE). */
const WIDEN = 1.25;
const WIRE_FADE: [number, number] = [45, 110];
const RAIL_FADE: [number, number] = [380, 650];
/** The people's levels by the camera's distance to the nearest of them: near within, mid within, low within, else none. */
const LEVELS = [40, 140, 520];
const LEVELS_LOW_TIER = [20, 80, 320];

// ---- which cut, and the switch

function here(ctx: IslandContext): boolean {
  // (the lookout cut's own heights: def.ts hands the engine this very object for ?cut=lookout)
  return (ctx.def.heights?.meta as unknown) === metaLookout && ctx.query.get('lookout') !== '0';
}

// ---- the footprint: the paths for the ground, the keep-off for the heath

export interface Footprint {
  /** coverage of the paths at each sample of the heightfield, 0..255 (row 0 at -z), for the ground's blue */
  paths: Uint8Array;
}
interface Keep {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  res: number;
  /** metres from each cell to the nearest deck, step or path cell */
  dist: Float32Array;
}
const footprints = new WeakMap<IslandContext, { paths: Uint8Array; keep: Keep } | null>();

/** Point to segment distance. */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
/** Inside a convex quad given in order (either winding). */
function inQuad(px: number, pz: number, q: V2[]): boolean {
  let sign = 0;
  for (let k = 0; k < 4; k++) {
    const a = q[k], b = q[(k + 1) % 4];
    const c = (b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0]);
    if (Math.abs(c) < 1e-12) continue;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

function makeFootprint(ctx: IslandContext): { paths: Uint8Array; keep: Keep } | null {
  if (!here(ctx) || !ctx.heightfield) return null;
  const hf = ctx.heightfield;
  // ---- the keep-off: decks, steps and paths rasterised at 0.25 m over their extent, then metres to the nearest
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const grow = (x: number, z: number, m: number) => {
    x0 = Math.min(x0, x - m); x1 = Math.max(x1, x + m); z0 = Math.min(z0, z - m); z1 = Math.max(z1, z + m);
  };
  for (const d of WALK.decks) for (const p of [...d.le, ...d.re]) grow(p[0], p[1], 4);
  for (const p of WALK.paths) for (const q of p.pts) grow(q[0], q[1], p.width / 2 + 4);
  x0 = Math.max(x0, -hf.width / 2); x1 = Math.min(x1, hf.width / 2); z0 = Math.max(z0, -hf.depth / 2); z1 = Math.min(z1, hf.depth / 2);
  const res = 0.25;
  const nx = Math.ceil((x1 - x0) / res) + 1, nz = Math.ceil((z1 - z0) / res) + 1;
  const INF = 1e9;
  const dist = new Float32Array(nx * nz).fill(INF);
  const cellOf = (x: number, z: number): [number, number] => [Math.round((x - x0) / res), Math.round((z - z0) / res)];
  for (const d of WALK.decks) {
    for (let i = 0; i + 1 < d.pts.length; i++) {
      const q: V2[] = [d.le[i], d.le[i + 1], d.re[i + 1], d.re[i]];
      const [a0, b0] = cellOf(Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1])));
      const [a1, b1] = cellOf(Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1])));
      for (let j = Math.max(0, b0); j <= Math.min(nz - 1, b1); j++)
        for (let k = Math.max(0, a0); k <= Math.min(nx - 1, a1); k++) if (inQuad(x0 + k * res, z0 + j * res, q)) dist[j * nx + k] = 0;
    }
  }
  for (const p of WALK.paths) {
    const hw = p.width / 2;
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
      const [a0, b0] = cellOf(Math.min(ax, bx) - hw, Math.min(az, bz) - hw);
      const [a1, b1] = cellOf(Math.max(ax, bx) + hw, Math.max(az, bz) + hw);
      for (let j = Math.max(0, b0); j <= Math.min(nz - 1, b1); j++)
        for (let k = Math.max(0, a0); k <= Math.min(nx - 1, a1); k++) if (segDist(x0 + k * res, z0 + j * res, ax, az, bx, bz) <= hw) dist[j * nx + k] = 0;
    }
  }
  // two-pass chamfer (1, sqrt 2), in metres
  const a = res, dg = res * Math.SQRT2;
  for (let j = 0; j < nz; j++)
    for (let k = 0; k < nx; k++) {
      const c = j * nx + k;
      let v = dist[c];
      if (k > 0) v = Math.min(v, dist[c - 1] + a);
      if (j > 0) {
        v = Math.min(v, dist[c - nx] + a);
        if (k > 0) v = Math.min(v, dist[c - nx - 1] + dg);
        if (k < nx - 1) v = Math.min(v, dist[c - nx + 1] + dg);
      }
      dist[c] = v;
    }
  for (let j = nz - 1; j >= 0; j--)
    for (let k = nx - 1; k >= 0; k--) {
      const c = j * nx + k;
      let v = dist[c];
      if (k < nx - 1) v = Math.min(v, dist[c + 1] + a);
      if (j < nz - 1) {
        v = Math.min(v, dist[c + nx] + a);
        if (k < nx - 1) v = Math.min(v, dist[c + nx + 1] + dg);
        if (k > 0) v = Math.min(v, dist[c + nx - 1] + dg);
      }
      dist[c] = v;
    }

  // ---- the paths in the ground: coverage at the heightfield's samples, the edge soft over 0.6 m and wandering a
  // little (a path's verge is trodden unevenly), so the linear filter between 0.5 m samples draws a soft, uneven edge
  const paths = new Uint8Array(hf.nx * hf.nz);
  const sx = hf.width / (hf.nx - 1), sz = hf.depth / (hf.nz - 1);
  const wander = (x: number, z: number) => Math.sin(x * 0.73 + Math.sin(z * 0.41) * 2.1) * 0.5 + Math.sin(z * 1.37 + x * 0.29) * 0.5;
  for (const p of WALK.paths) {
    const hw = p.width / 2;
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw - 1 + hf.width / 2) / sx));
      const i1 = Math.min(hf.nx - 1, Math.ceil((Math.max(ax, bx) + hw + 1 + hf.width / 2) / sx));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw - 1 + hf.depth / 2) / sz));
      const j1 = Math.min(hf.nz - 1, Math.ceil((Math.max(az, bz) + hw + 1 + hf.depth / 2) / sz));
      for (let j = j0; j <= j1; j++)
        for (let k = i0; k <= i1; k++) {
          const x = k * sx - hf.width / 2, z = j * sz - hf.depth / 2;
          const d = segDist(x, z, ax, az, bx, bz) + 0.12 * wander(x, z);
          const t = Math.min(1, Math.max(0, (hw + 0.3 - d) / 0.6));
          const v = Math.round(255 * t * t * (3 - 2 * t));
          const c = j * hf.nx + k;
          if (v > paths[c]) paths[c] = v;
        }
    }
  }
  return { paths, keep: { x0, z0, nx, nz, res, dist } };
}

function footprintOf(ctx: IslandContext): { paths: Uint8Array; keep: Keep } | null {
  if (!footprints.has(ctx)) footprints.set(ctx, makeFootprint(ctx));
  return footprints.get(ctx) ?? null;
}

/** The paths for the ground (def.ts), or null off the lookout cut or under ?lookout=0. */
export function footprint(ctx: IslandContext): Footprint | null {
  const f = footprintOf(ctx);
  return f ? { paths: f.paths } : null;
}

/** For the heath (heath/field.ts KeepOff): true when a plant of crown radius r at (x, z) would reach onto a deck, the
 *  steps or a path: a shrub with 0.25 m to spare; a low plant (`low`: grass, mats, cushions) may lean 0.4 of its
 *  radius over an edge. Null off the lookout cut. */
export function keepOff(ctx: IslandContext): ((x: number, z: number, r: number, low: boolean) => boolean) | null {
  const f = footprintOf(ctx);
  if (!f) return null;
  const { x0, z0, nx, nz, res, dist } = f.keep;
  return (x, z, r, low) => {
    const k = Math.round((x - x0) / res), j = Math.round((z - z0) / res);
    if (k < 0 || j < 0 || k >= nx || j >= nz) return false;
    const d = dist[j * nx + k];
    return low ? d < r * 0.6 : d < r + 0.25;
  };
}

// ---- geometry

class Geo {
  pos: number[] = [];
  nor: number[] = [];
  idx: number[] = [];
  att: Record<string, { size: number; data: number[] }> = {};
  constructor(attrs: Record<string, number>) {
    for (const [k, n] of Object.entries(attrs)) this.att[k] = { size: n, data: [] };
  }
  get vertices(): number {
    return this.pos.length / 3;
  }
  /** A planar quad, corners in order round it, its normal turned to face `out`; `at(corner)` gives each corner's
   *  attributes. */
  quad(p: V3[], out: V3, at: (c: number) => Record<string, number[]>): void {
    const u = sub(p[1], p[0]), v = sub(p[3], p[0]);
    let n = norm(cross(u, v));
    let order = [0, 1, 2, 3];
    if (dot(n, out) < 0) {
      n = [-n[0], -n[1], -n[2]];
      order = [0, 3, 2, 1];
    }
    const i0 = this.vertices;
    for (const c of order) {
      this.pos.push(...p[c]);
      this.nor.push(...n);
      const a = at(c);
      for (const [k, t] of Object.entries(this.att)) t.data.push(...(a[k] ?? new Array(t.size).fill(0)));
    }
    this.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /** A box round the segment a to b: half-width hw along h, half-height hv along v (both square to a-b); its six
   *  faces (or the four sides only), each facing out. */
  prism(a: V3, b: V3, h: V3, v: V3, hw: number, hv: number, at: (end: 0 | 1, corner: V3) => Record<string, number[]>, caps = true): void {
    const corner = (e: V3, sh: number, sv: number): V3 => add(add(e, scale(h, sh * hw)), scale(v, sv * hv));
    const A = [corner(a, -1, -1), corner(a, 1, -1), corner(a, 1, 1), corner(a, -1, 1)];
    const B = [corner(b, -1, -1), corner(b, 1, -1), corner(b, 1, 1), corner(b, -1, 1)];
    const mid = scale(add(a, b), 0.5);
    for (let k = 0; k < 4; k++) {
      const q = [A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]];
      const c = scale(add(add(q[0], q[1]), add(q[2], q[3])), 0.25);
      this.quad(q, sub(c, mid), (i) => at(i < 2 ? 0 : 1, q[i]));
    }
    if (caps) {
      const d = norm(sub(b, a));
      this.quad(A, scale(d, -1), (i) => at(0, A[i]));
      this.quad(B, d, (i) => at(1, B[i]));
    }
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    for (const [k, t] of Object.entries(this.att)) g.setAttribute(k, new BufferAttribute(new Float32Array(t.data), t.size));
    g.setIndex(new BufferAttribute(new Uint32Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const UP: V3 = [0, 1, 0];
/** The horizontal square to a direction (for a post or a rail's width). */
const across = (d: V3): V3 => norm([-d[2], 0, d[0]]);

/** Arc length along a polyline. */
function arcs(P: V2[]): number[] {
  const s = [0];
  for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return s;
}
/** A polyline's point at arc length t (s its arc lengths). */
function along(P: V2[], s: number[], t: number): V2 {
  let i = 1;
  while (i < s.length - 1 && s[i] < t) i++;
  const f = Math.max(0, Math.min(1, (t - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1])));
  return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f];
}

/** The decks' mesh: tops, fascias, undersides and end caps, the treads, the kerbs, piles and bearers. Its `wood`
 *  attribute: x, metres along the boards' run (across the boards: their number is x / BOARD); y, metres along a
 *  board (its grain); z, 0 a deck's top (boards and gaps), 1 a face with its grain along x (fascia, riser, kerb,
 *  bearer), 2 a pile (grain up y); w, each piece's own number. */
function deckGeometry(ctx: IslandContext): BufferGeometry {
  const G = new Geo({ wood: 4 });
  let seed = 0;
  for (const d of WALK.decks) {
    seed += 1;
    const s = arcs(d.pts);
    const w = (z: number, x: number, y: number) => ({ wood: [x, y, z, seed] });
    if (d.kind !== 'steps') {
      const n = d.pts.length;
      const L = (i: number, dy = 0): V3 => [d.le[i][0], d.y[i] + dy, d.le[i][1]];
      const R = (i: number, dy = 0): V3 => [d.re[i][0], d.y[i] + dy, d.re[i][1]];
      const width = (i: number) => Math.hypot(d.le[i][0] - d.re[i][0], d.le[i][1] - d.re[i][1]);
      for (let i = 0; i + 1 < n; i++) {
        // the top: boards across the run
        G.quad([L(i), L(i + 1), R(i + 1), R(i)], UP, (c) => w(0, c === 0 || c === 3 ? s[i] : s[i + 1], c < 2 ? 0 : c === 2 ? width(i + 1) : width(i)));
        // the underside
        G.quad([L(i, -DECK_T), L(i + 1, -DECK_T), R(i + 1, -DECK_T), R(i, -DECK_T)], [0, -1, 0], (c) => w(1, c === 0 || c === 3 ? s[i] : s[i + 1], 0));
        // the fascias, facing out
        const mid: V3 = [(d.le[i][0] + d.re[i][0]) / 2, d.y[i], (d.le[i][1] + d.re[i][1]) / 2];
        G.quad([L(i), L(i + 1), L(i + 1, -DECK_T), L(i, -DECK_T)], sub(L(i), mid), (c) => w(1, c === 0 || c === 3 ? s[i] : s[i + 1], c < 2 ? 0 : DECK_T));
        G.quad([R(i), R(i + 1), R(i + 1, -DECK_T), R(i, -DECK_T)], sub(R(i), mid), (c) => w(1, c === 0 || c === 3 ? s[i] : s[i + 1], c < 2 ? 0 : DECK_T));
      }
      // its two ends
      for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
        const out = sub(L(i), L(j));
        G.quad([L(i), R(i), R(i, -DECK_T), L(i, -DECK_T)], out, (c) => w(1, c === 0 || c === 3 ? 0 : width(i), c < 2 ? 0 : DECK_T));
      }
    } else {
      // the steps: each tread a block from its top down into the bank (its foot 0.15 m under the lowest ground under it)
      const edge = (P: V2[], t: number): V2 => along(P, s, t);
      for (const [s0, s1, y] of d.treads ?? []) {
        const ts = [s0, ...s.filter((v) => v > s0 + 0.02 && v < s1 - 0.02), s1];
        const Ls = ts.map((t) => edge(d.le, t)), Rs = ts.map((t) => edge(d.re, t));
        let low = Infinity;
        for (const p of [...Ls, ...Rs]) low = Math.min(low, ctx.heightAt(p[0], p[1]));
        const foot = Math.min(y - 0.2, low - 0.15);
        const P = (q: V2, yy: number): V3 => [q[0], yy, q[1]];
        const wid = Math.hypot(Ls[0][0] - Rs[0][0], Ls[0][1] - Rs[0][1]);
        for (let k = 0; k + 1 < ts.length; k++) {
          G.quad([P(Ls[k], y), P(Ls[k + 1], y), P(Rs[k + 1], y), P(Rs[k], y)], UP, (c) => w(0, c === 0 || c === 3 ? ts[k] : ts[k + 1], c < 2 ? 0 : wid));
          G.quad([P(Ls[k], foot), P(Ls[k + 1], foot), P(Rs[k + 1], foot), P(Rs[k], foot)], [0, -1, 0], (c) => w(1, ts[k], 0));
          const mid: V3 = [(Ls[k][0] + Rs[k][0]) / 2, y, (Ls[k][1] + Rs[k][1]) / 2];
          G.quad([P(Ls[k], y), P(Ls[k + 1], y), P(Ls[k + 1], foot), P(Ls[k], foot)], sub(P(Ls[k], y), mid), (c) => w(1, c === 0 || c === 3 ? ts[k] : ts[k + 1], c < 2 ? 0 : y - foot));
          G.quad([P(Rs[k], y), P(Rs[k + 1], y), P(Rs[k + 1], foot), P(Rs[k], foot)], sub(P(Rs[k], y), mid), (c) => w(1, c === 0 || c === 3 ? ts[k] : ts[k + 1], c < 2 ? 0 : y - foot));
        }
        // the riser (the front, down the flight) and the back
        const m = ts.length - 1;
        const fwd: V3 = [Ls[1][0] - Ls[0][0], 0, Ls[1][1] - Ls[0][1]];
        G.quad([P(Ls[0], y), P(Rs[0], y), P(Rs[0], foot), P(Ls[0], foot)], scale(fwd, -1), (c) => w(1, c === 0 || c === 3 ? 0 : wid, c < 2 ? 0 : y - foot));
        G.quad([P(Ls[m], y), P(Rs[m], y), P(Rs[m], foot), P(Ls[m], foot)], fwd, (c) => w(1, c === 0 || c === 3 ? 0 : wid, c < 2 ? 0 : y - foot));
      }
    }
  }
  // kerbs: a timber edge 0.09 wide and 0.1 over the deck, on every edge with no balustrade
  for (const k of WALK.kerbs) {
    seed += 1;
    let run = 0;
    for (let i = 0; i + 1 < k.pts.length; i++) {
      const a = k.pts[i], b = k.pts[i + 1];
      const dir = norm(sub(b, a));
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const h = across(dir);
      const v = norm(cross(h, dir));
      const lift: V3 = [0, 0.05, 0];
      const r0 = run;
      G.prism(add(a, lift), add(b, lift), h, v, 0.045, 0.05, (e) => ({ wood: [e ? r0 + len : r0, 0, 1, seed] }));
      run += len;
    }
  }
  // piles and bearers under the decks that stand off the ground
  for (const [x, z, top, bottom] of WALK.piles) {
    G.prism([x, bottom, z], [x, top, z], [1, 0, 0], [0, 0, 1], 0.055, 0.055, (e) => ({ wood: [0, e ? top - bottom : 0, 2, 7] }));
  }
  for (const [ax, az, bx, bz, y] of WALK.bearers) {
    const a: V3 = [ax, y - 0.07, az], b: V3 = [bx, y - 0.07, bz];
    const dir = norm(sub(b, a));
    G.prism(a, b, across(dir), [0, 1, 0], 0.045, 0.07, (e) => ({ wood: [e ? Math.hypot(bx - ax, bz - az) : 0, 0, 1, 9] }));
  }
  return G.geometry();
}

/** Linear albedo of an sRGB hex. */
const lin = (hex: number | string): [number, number, number] => {
  const c = new Color(typeof hex === 'string' ? hex : hex);
  return [c.r, c.g, c.b];
};

/** The balustrades and handrails (and, apart, their wires): each vertex's `axis` (the point on its piece's centreline
 *  and its half-thickness) and `tint` (linear albedo, roughness). */
function railGeometry(): { rails: BufferGeometry; wires: BufferGeometry } {
  const R = new Geo({ axis: 4, tint: 4 });
  const W = new Geo({ axis: 4, tint: 4 });
  const steel = [...lin(0x34373b), 0.5];
  const timber = [...lin(0x9a9284), 0.78];
  const wire = [...lin(0xb5babf), 0.35];
  for (const r of WALK.rails) {
    const P = r.pts;
    const hand = r.kind === 'handrail';
    // the posts, square to the run
    for (let i = 0; i < P.length; i++) {
      const [x, base, z, top] = P[i];
      // (a run that closes on itself ends on its first post)
      if (i === P.length - 1 && i > 1 && Math.hypot(x - P[0][0], z - P[0][2]) < 0.05) continue;
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      const d = norm([b[0] - a[0], 0, b[2] - a[2]]);
      const half = hand ? 0.022 : 0.025;
      const y0 = base - 0.12, y1 = top - (hand ? 0.03 : 0.045);
      R.prism([x, y0, z], [x, y1, z], d, across(d), half, half, (e) => ({ axis: [x, e ? y1 : y0, z, half], tint: steel }));
    }
    for (let i = 0; i + 1 < P.length; i++) {
      const A = P[i], B = P[i + 1];
      const d = norm([B[0] - A[0], B[3] - A[3], B[2] - A[2]]);
      const h = across(d);
      const v = norm(cross(h, d));
      // the handrail on top, past each post by half its width so runs meet at a corner
      const hw = hand ? 0.03 : 0.045, hh = hand ? 0.027 : 0.0225;
      const a: V3 = add([A[0], A[3] - hh, A[2]], scale(d, -hw)), b: V3 = add([B[0], B[3] - hh, B[2]], scale(d, hw));
      R.prism(a, b, h, v, hw, hh, (e) => ({ axis: [...(e ? b : a), 0.03], tint: timber }));
      if (hand) {
        // a steel mid rail half way up
        const ma: V3 = [A[0], (A[1] + A[3]) / 2, A[2]], mb: V3 = [B[0], (B[1] + B[3]) / 2, B[2]];
        const md = norm(sub(mb, ma));
        R.prism(ma, mb, across(md), norm(cross(across(md), md)), 0.017, 0.017, (e) => ({ axis: [...(e ? mb : ma), 0.017], tint: steel }));
      } else {
        // seven wires from 0.15 m over the deck, 0.13 m apart
        for (let k = 0; k < 7; k++) {
          const off = 0.15 + 0.13 * k;
          const wa: V3 = [A[0], A[1] + off, A[2]], wb: V3 = [B[0], B[1] + off, B[2]];
          const wd = norm(sub(wb, wa));
          W.prism(wa, wb, across(wd), norm(cross(across(wd), wd)), 0.003, 0.003, (e) => ({ axis: [...(e ? wb : wa), 0.003], tint: wire }), false);
        }
      }
    }
  }
  return { rails: R.geometry(), wires: W.geometry() };
}

// ---- materials

/** The decks' timber (the head: WHAT IS DRAWN). */
function deckMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0 });
  const wood: TslNode = attribute('wood', 'vec4');
  const kind = wood.z;
  const top = float(1).sub(smoothstep(0.5, 0.6, kind));
  const pile = smoothstep(1.5, 1.6, kind);
  // the board a pixel is on (the deck's tops; on a face, a 3.6 m length of fascia), the gaps box-filtered
  const id = floor(wood.x.div(mix(float(3.6), float(BOARD), top)));
  const gap = filteredPulsePeriodic(0, GAP, wood.x, BOARD).mul(top);
  const h1 = hash(id.add(wood.w.mul(101)));
  const h2 = hash(id.mul(1.71).add(wood.w.mul(17)).add(3.3));
  // silvered timber, a board in ten less weathered and browner; each its own lightness, a little
  const silver = vec3(...lin(SILVER));
  const brown = vec3(...lin(BROWN));
  let tone: TslNode = mix(silver, brown, smoothstep(0.86, 0.98, h2).mul(0.7)).mul(mix(0.92, 1.06, h1));
  // the grain: streaks along a board (along y on a top, along x on a face, along y on a pile), faded where they are
  // finer than a pixel
  const gx = mix(mix(wood.y.mul(0.8), wood.x.mul(0.8), float(1).sub(top)), wood.y.mul(0.8), pile);
  const gy = mix(mix(fract(wood.x.div(BOARD)).mul(7).add(id.mul(3.1)), wood.y.mul(9), float(1).sub(top)), wood.x.mul(9).add(wood.w), pile);
  const g = vec2(gx, gy);
  const fine = clamp(float(1).sub(max(fwidth(gy), fwidth(gx).mul(4)).mul(1.2)), 0, 1);
  const streak = mx_noise_float(g.mul(vec2(1, 1))).mul(0.09).mul(fine);
  tone = tone.mul(float(1).add(streak));
  // faces a little darker than the tops (end-on to the sky), piles darker still (damp, in shade)
  tone = tone.mul(mix(mix(1, 0.88, float(1).sub(top)), 0.72, pile));
  m.colorNode = tone.mul(float(1).sub(gap.mul(0.8)));
  m.aoNode = float(1).sub(gap.mul(0.6));
  return m;
}

/** The camera, for the thin things' width: its world position and metres a device pixel covers at a metre. */
const eye = uniform(new Vector3());
const pxAt1m = uniform(0.0003);

/** Posts, rails, wires (THIN THINGS AT A DISTANCE): widened about their axis to at least WIDEN device pixels, their
 *  opacity their true share, faded out between `fade` metres. */
function thinMaterial(fade: [number, number]): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0 });
  const axis: TslNode = attribute('axis', 'vec4');
  const tint: TslNode = attribute('tint', 'vec4');
  const d = length(axis.xyz.sub(eye));
  const want = d.mul(pxAt1m).mul(0.5 * WIDEN);
  const k = max(want.div(axis.w), 1);
  const gone = smoothstep(fade[1], fade[0], d);
  // gone: collapsed onto its axis, so it draws nothing
  m.positionNode = axis.xyz.add(positionLocal.sub(axis.xyz).mul(k.mul(step(0.001, gone))));
  m.opacityNode = clamp(gone.div(k), 0, 1);
  m.alphaToCoverage = true;
  m.colorNode = tint.xyz;
  m.roughnessNode = tint.w;
  return m;
}

// ---- the people

/** sRGB hex as linear rgb. */
function linHex(h: string): [number, number, number] {
  return lin(h);
}

/** A cap in the figure's frame on its crown (`crown`, `up`, `fwd`): a dome and a peak. */
function capInto(out: { pos: number[]; nor: number[]; col: number[] }, f: Figure, colour: [number, number, number], seg: number): void {
  const C = f.crown, U = norm(f.up), F0 = norm(f.fwd);
  const R = norm(cross(U, F0));
  const F = norm(cross(R, U));
  const base = add(C, scale(U, -0.07));
  const rx = 0.098, ry = 0.085;
  const dark: [number, number, number] = [colour[0] * 0.55, colour[1] * 0.55, colour[2] * 0.55];
  const tri = (a: V3, b: V3, c: V3, col: [number, number, number], outward: V3) => {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let pts = [a, b, c];
    if (dot(n, outward) < 0) {
      n = scale(n, -1);
      pts = [a, c, b];
    }
    for (const p of pts) {
      out.pos.push(...p);
      out.nor.push(...n);
      out.col.push(...col);
    }
  };
  const rings = 4;
  const pt = (i: number, j: number): V3 => {
    const a = (i / seg) * Math.PI * 2, b = (j / rings) * (Math.PI / 2);
    const h = Math.cos(b) * rx;
    return add(add(base, scale(U, Math.sin(b) * ry)), add(scale(R, Math.cos(a) * h), scale(F, Math.sin(a) * h)));
  };
  for (let j = 0; j < rings; j++)
    for (let i = 0; i < seg; i++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p01 = pt(i, j + 1), p11 = pt(i + 1, j + 1);
      const mid = scale(add(p00, p11), 0.5);
      const outward = sub(mid, base);
      tri(p00, p10, p11, colour, outward);
      if (j < rings - 1) tri(p00, p11, p01, colour, outward);
    }
  // the peak: a flat half-disc forward from the brow, a little down, both sides
  const peakC = add(base, scale(F, rx * 0.6));
  for (let i = 0; i < seg / 2; i++) {
    const a0 = -Math.PI / 2 + (i / (seg / 2)) * Math.PI, a1 = -Math.PI / 2 + ((i + 1) / (seg / 2)) * Math.PI;
    const e = (a: number): V3 => add(add(base, scale(U, -0.012)), add(scale(R, Math.sin(a) * rx * 0.95), scale(F, Math.cos(a) * rx * 1.65)));
    const p0 = e(a0), p1 = e(a1);
    tri(peakC, p0, p1, colour, U);
    tri(peakC, p1, p0, dark, scale(U, -1));
  }
}

/** One level of every person, placed, turned and coloured into one geometry (THE PEOPLE). */
function peopleLevel(people: PersonRec[], figs: Map<string, Figure>, level: 'near' | 'mid' | 'low'): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], mT: number[] = [], mS: number[] = [], lk: number[] = [];
  const idx: number[] = [];
  let phase = 0.137;
  for (const p of people) {
    const f = figs.get(p.fig);
    if (!f) continue;
    const g = f[level];
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), k = p.scale;
    // (three's makeRotationY: +z forward turns to (sin yaw, cos yaw))
    const turn = (x: number, y: number, z: number, sc: number): V3 => [(x * c + z * s) * sc, y * sc, (-x * s + z * c) * sc];
    const L = p.look;
    const skin = [0, 1, 2].map((i) => lin(0xe0bca6)[i] * (1 - L.skin) + lin(0x6b4636)[i] * L.skin) as [number, number, number];
    const hc = L.hair;
    const mixc = (a: number, b: number, t: number) => [0, 1, 2].map((i) => lin(a)[i] * (1 - t) + lin(b)[i] * t) as [number, number, number];
    const sm = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const hair = hc > 1.5 ? (skin.map((v) => v * 0.92) as [number, number, number]) : hc < 0.66 ? (() => {
      const dark = mixc(0x120f0d, 0x3b2a20, sm(0, 0.33, hc));
      const fair = lin(0x8a6c48);
      const t = sm(0.4, 0.66, hc);
      return [0, 1, 2].map((i) => dark[i] * (1 - t) + fair[i] * t) as [number, number, number];
    })() : mixc(0x6c6965, 0xb4b0a8, sm(0.66, 1, hc));
    const topC = linHex(L.top), shirtC = linHex(L.shirt), legsC = linHex(L.legs), shoesC = linHex(L.shoes);
    const eyes = L.glasses ? lin(0x0b0b0c) : (skin.map((v) => v * 0.8) as [number, number, number]);
    const knee = 0.3 * f.top;
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), PA = g.getAttribute('pa');
    const MT = g.getAttribute('mT'), MS = g.getAttribute('mS');
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = turn(P.getX(i), P.getY(i), P.getZ(i), k);
      pos.push(x + p.x, y + p.y, z + p.z);
      const [nx, ny, nz] = turn(N.getX(i), N.getY(i), N.getZ(i), 1);
      nor.push(nx, ny, nz);
      const part = Math.round(PA.getX(i));
      const occ = PA.getY(i) * 0.8 + 0.2;
      let cc: [number, number, number];
      if (part === PART.skin) cc = skin;
      else if (part === PART.hair) cc = hair;
      else if (part === PART.top) cc = topC;
      else if (part === PART.legs) cc = L.shorts && P.getY(i) < knee ? skin : legsC;
      else if (part === PART.shoes) cc = shoesC;
      else if (part === PART.shirt) cc = shirtC;
      else if (part === PART.hem) cc = L.hem === 'top' ? topC : legsC;
      else if (part === PART.eyes) cc = eyes;
      else cc = lin(0x232327);
      const ao = occ * 0.35 + 0.65;
      col.push(cc[0] * ao, cc[1] * ao, cc[2] * ao);
      mT.push(...turn(MT.getX(i), MT.getY(i), MT.getZ(i), k));
      mS.push(...turn(MS.getX(i), MS.getY(i), MS.getZ(i), k));
      lk.push(phase, occ);
    }
    const I = g.getIndex()!;
    for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i));
    // a cap, near and mid
    if (L.cap && level !== 'low') {
      const cap = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
      capInto(cap, f, linHex(L.cap), level === 'near' ? 12 : 6);
      const mv = f.moves.crown;
      const t = turn(mv[3], mv[4], mv[5], k), sh = turn(mv[6], mv[7], mv[8], k);
      const b0 = pos.length / 3;
      for (let i = 0; i < cap.pos.length / 3; i++) {
        const [x, y, z] = turn(cap.pos[3 * i], cap.pos[3 * i + 1], cap.pos[3 * i + 2], k);
        pos.push(x + p.x, y + p.y, z + p.z);
        nor.push(...turn(cap.nor[3 * i], cap.nor[3 * i + 1], cap.nor[3 * i + 2], 1));
        col.push(cap.col[3 * i], cap.col[3 * i + 1], cap.col[3 * i + 2]);
        mT.push(...t);
        mS.push(...sh);
        lk.push(phase, 1);
        idx.push(b0 + i);
      }
    }
    phase = (phase + 0.618034) % 1;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  geo.setAttribute('mT', new BufferAttribute(new Float32Array(mT), 3));
  geo.setAttribute('mS', new BufferAttribute(new Float32Array(mS), 3));
  geo.setAttribute('lk', new BufferAttribute(new Float32Array(lk), 2));
  geo.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  geo.computeBoundingSphere();
  return geo;
}

/** The people's material: each vertex's own colour; the head's turn and the weight's shift on each person's own
 *  rates (probe-crowd.ts `moves`, the same rates, the turn held to 0.6 of the crowd's: they are looking at the view). */
function peopleMaterial(t: TslNode): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  const lk: TslNode = attribute('lk', 'vec2');
  const ph = lk.x;
  const turn = clamp(
    sin(t.mul(ph.mul(0.17).add(0.19)).add(ph.mul(40))).mul(0.62).add(sin(t.mul(fract(ph.mul(7.3)).mul(0.06).add(0.07)).add(ph.mul(91))).mul(0.45)),
    -1,
    1,
  ).mul(0.6);
  const shift = sin(t.mul(fract(ph.mul(13.1)).mul(0.05).add(0.05)).add(ph.mul(57)));
  m.positionNode = positionLocal.add(attribute('mT', 'vec3').mul(turn)).add(attribute('mS', 'vec3').mul(shift));
  m.colorNode = attribute('color', 'vec3');
  m.aoNode = lk.y;
  return m;
}

// ---- the build

export async function build(ctx: IslandContext): Promise<void> {
  if (!here(ctx) || !ctx.heightfield) return;
  const t0 = performance.now();
  const group = new ClippingGroup();
  group.name = 'australia lookout';
  group.clippingPlanes = ctx.cutPlanes;
  ctx.world.add(group);

  // the decks
  const deckGeo = deckGeometry(ctx);
  const deck = new Mesh(deckGeo, deckMaterial());
  deck.name = 'lookout deck';
  deck.userData.stand = true;
  deck.castShadow = true;
  deck.receiveShadow = true;
  deck.renderOrder = ctx.order.ground;
  group.add(deck);

  // the rails and the wires
  const { rails: railGeo, wires: wireGeo } = railGeometry();
  const rails = new Mesh(railGeo, thinMaterial(RAIL_FADE));
  rails.name = 'australia walk railings';
  rails.castShadow = true;
  rails.receiveShadow = true;
  rails.renderOrder = ctx.order.ground;
  const wires = new Mesh(wireGeo, thinMaterial(WIRE_FADE));
  wires.name = 'australia walk wires';
  wires.castShadow = false;
  wires.receiveShadow = true;
  wires.renderOrder = ctx.order.ground;
  // (their widening moves a vertex by centimetres at most: their bounds at rest hold them, so they are culled as any mesh)
  group.add(rails, wires);
  const size = new Vector2();
  const cam = new Vector3();
  ctx.onFrame(() => {
    const c = ctx.camera;
    c.getWorldPosition(cam);
    eye.value.copy(cam);
    ctx.renderer.getDrawingBufferSize(size);
    pxAt1m.value = (2 * Math.tan((c.fov * Math.PI) / 360)) / Math.max(1, size.y);
  });

  // the people
  const people = ctx.query.get('tourists') === '0' ? [] : WALK.people;
  const levels: Mesh[] = [];
  let lib = 0;
  if (people.length) {
    try {
      const file = await loadPeople(PEOPLE_URL);
      lib = file.bytes;
      const figs = new Map(file.figures.map((f) => [f.name, f]));
      const time = uniform(0);
      const mat = peopleMaterial(time);
      for (const lv of ['near', 'mid', 'low'] as const) {
        const m = new Mesh(peopleLevel(people, figs, lv), mat);
        m.name = `australia tourists (${lv})`;
        m.castShadow = true;
        m.receiveShadow = true;
        m.renderOrder = ctx.order.ground;
        m.visible = false;
        levels.push(m);
        group.add(m);
      }
      for (const f of file.figures) for (const g of [f.near, f.mid, f.low]) g.dispose();
      for (const g of Object.values(file.far)) g.dispose();
      const spots = people.map((p) => new Vector3(p.x, p.y + 0.9, p.z));
      let reach = ctx.detailMax ? [200, 800, 1e9] : LEVELS;
      if (ctx.detailMax) ctx.lifted('australia lookout tourists: the near figures within 200 m, the mid to 800 m, the low beyond (was 40, 140 and 520 m)');
      const onTier = (t: number) => {
        if (!ctx.detailMax) reach = t >= 3 ? LEVELS_LOW_TIER : LEVELS;
      };
      onTier(ctx.governor.tier);
      ctx.onDispose(ctx.governor.onChange((t) => onTier(t)));
      let shown = -1;
      ctx.onFrame((_dt, t) => {
        time.value = t;
        let d = Infinity;
        for (const s of spots) d = Math.min(d, s.distanceTo(cam));
        // (the level shown keeps a tenth's give past its bound, so a camera resting on one does not flicker)
        let want = reach.findIndex((r, i) => d < r * (i === shown ? 1.1 : 1));
        if (want < 0) want = 3;
        if (want !== shown) {
          shown = want;
          levels.forEach((m, i) => (m.visible = i === shown));
        }
      });
      // the levels hidden until first sight are drawn once in the reveal's compile (MOUNTING)
      ctx.forCompile(() => {
        const was = levels.map((m) => m.visible);
        for (const m of levels) m.visible = true;
        return () => levels.forEach((m, i) => (m.visible = was[i]));
      });
    } catch (e) {
      console.warn('australia lookout: the tourists did not load', e);
    }
  }
  ctx.shadows.invalidate();

  const tris = (g: BufferGeometry) => (g.getIndex()?.count ?? 0) / 3;
  if (typeof window !== 'undefined') {
    (window as unknown as { __lookout: unknown }).__lookout = {
      mountMs: Math.round(performance.now() - t0),
      triangles: { deck: tris(deckGeo), rails: tris(railGeo), wires: tris(wireGeo), people: levels.map((m) => tris(m.geometry as BufferGeometry)) },
      peopleBytes: lib,
      decks: WALK.decks.map((d) => d.name),
      /** each person's feet against the deck under them: the JSON's y, and the deck's top there by a ray down (the
       *  way the photographer's figure is stood on it) */
      feet: () => {
        const ray = new Raycaster();
        deck.updateMatrixWorld(true);
        return WALK.people.map((p) => {
          ray.set(new Vector3(p.x, p.y + 2, p.z), new Vector3(0, -1, 0));
          const hit = ray.intersectObject(deck, false)[0];
          return { fig: p.fig, where: p.where, feet: p.y, deck: hit ? +hit.point.y.toFixed(3) : null };
        });
      },
      /** the deck's top under his vantage, by the same ray */
      vantage: () => {
        const ray = new Raycaster();
        ray.set(new Vector3(WALK.vantage[0], WALK.vantage[1], WALK.vantage[2]), new Vector3(0, -1, 0));
        const hit = ray.intersectObject(deck, false)[0];
        return hit ? { deck: +hit.point.y.toFixed(3), eyeOver: +(WALK.vantage[1] - hit.point.y).toFixed(3) } : null;
      },
    };
  }
}
