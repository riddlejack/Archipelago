// Sand to sea island: its one toy, behind `?worm=1`. One click on the dunes plants a thumper and a sandworm comes to
// it, once, then the sand settles. Inspired by Denis Villeneuve's Dune films (the thumper and the sandworm are theirs,
// by name; Jack's ruling, docs/photography-run/rooms/sand-to-sea-status.md).
//
// One authored sequence on the island's clock (worm-path.ts SEQ, the room's 18 s). Clicks during it are ignored and
// nothing follows the pointer.
//   approach  the thumper plants and pumps, each stroke knocking a ring of dust off the sand; the wormsign comes down
//             the wind to it: the sand lifted over the body as it passes under, its flanks slumping, levees left
//   sink      the sand sags over the rising maw, then drains into it as it opens under the thumper: the funnel caves
//             in by itself, its rim letting go in sectors; the floor opens onto the teeth
//   breach    the worm comes up out of the funnel on its rail, sand pouring off it, its curve climbing through the hole
//   hold      it stands bent over like a rearing snake, the head canted to the sun, swaying a little
//   dive      it goes on over and down into the sand at B, a hundred metres on; the crown and the billow there; the
//             arch settles into the sand behind it and the sand closes over
//   heal      the holes fill, the ripples come back, the ground is the ground again (exactly)
// The pieces: worm-path.ts (the clock and the rail), worm-sim.ts (the sand, simulated), worm-sand.ts (that sand,
// drawn), worm-body.ts (the worm, the thumper), worm-dust.ts (sand in the air), worm-shape.ts (the measures).
//
// Where it can happen (round three, October 8: Jack could not raise it). A click anywhere on the erg's sand brings it.
// The sand that moves is the shape the sequence needs (the wormsign's road, the hole at A, the arch's line, the hole
// at B) cut down to the ground the toy may let go of: the erg's sand with sand all round it (SAND_AT, MARGIN), inside
// the slab's edge. Only the holes and the arch need clear sand round them (CLEAR); the thumper stands at the click,
// or at the nearest place the funnel fits (on the narrow tail and along the slab's edge, tens of metres in). The arch
// turns to stand across the camera's line of sight (beyond 55 degrees off the wind's way only where it must), B a
// rail's span on (99 m); the wormsign comes down the wind where the road fits, else turned, and shorter (to 30 m).
// So the run fits as clicked on half the erg, within 42 m of the click on nine tenths of it, and at most about 100 m
// off (the tail's tip). A click off the erg (the cove's beach, the stone, a cut face) does nothing. After the heal
// the next click raises it again.
//
// The shadow map is the island's dearest redraw, so the toy asks for it by the frame (SHADOW_EVERY).
//
// Switches, for looking: `?wormX=<slab x>&wormZ=<slab z>` names a place; with `?wormAt=<seconds>` the sequence is
// held there at that moment (the sand simulated up to it at once), with `?wormAuto=1` it plays there once without a
// click; `?wormBench=1` makes a held moment carry a playing frame's simulation passes, for timing.
import * as THREE from 'three/webgpu';
import type { IslandContext, PickEvent } from '../types';
import { type Layout, worldToSlab } from './ground';
import { HEAD_AT, SEQ, SIGN_RUN, THUMP, archAt, placeWorm, RAIL_B, spineAt, spinePoint, type Spine, type WormPlace } from './worm-path';
import { WORM, coreR } from './worm-shape';
import { FOOT_MAX, SIM_DT, createSandSim } from './worm-sim';
import { createSandPatch, cutGround, patchUniforms } from './worm-sand';
import { createThumper, createWorm, wormUniforms } from './worm-body';
import { createWormDust } from './worm-dust';

export { SEQ, WORM };

export interface WormToyOptions {
  ctx: IslandContext;
  layout: Layout;
  L: number;
  W: number;
  /** the composed slab's x where the dune field ends */
  duneToX: number;
  toWorld: (xs: number, zs: number) => [number, number];
  /** the ground mesh's material (ground.ts), whose vertices the toy drops inside its rectangle */
  groundMaterial: THREE.Material & { positionNode?: unknown; sandUniforms?: any };
  normal: THREE.Texture;
  ripples: THREE.Texture;
  noise: THREE.Texture;
  windTo: [number, number];
  windMs: number;
  /** the ground's height as a texture, for the dust */
  ground: { tex: THREE.Texture; min: [number, number]; size: [number, number] };
  q: URLSearchParams;
}

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Frames between redraws of the shadow map, by what is moving (0: none). */
const SHADOW_EVERY = { thumper: 0, sink: 3, moving: 1, standing: 2, heal: 3 };
/** The wormsign's mound, metres high. */
const SIGN_H = 4.6;
/** Nodes a side the simulation takes at most. */
const MAX_NODES = 700;
/** The node spacing aimed at, metres. */
const CELL_AIM = 0.5;
/** The bake's sand mask from which the ground is the dunes' sand (of 255). ground.ts lays all sand from about 0.66
 *  (its ragged edge moves that by a few hundredths either way), and the erg's interdune floors are 197, drawn as sand;
 *  the old 250 left a fifth of the erg out and the run fitted on a patch 20 m by 5. */
const SAND_AT = 190;
/** Ground vertices of sand kept round any the toy lets go of (the patch is all sand, and the ground's mask is read
 *  through its mip levels). */
const MARGIN = 3;
/** Ground vertices kept off the slab's edge. */
const EDGE = 4;
/** Clear sand needed, metres from the place to the nearest ground the toy may not let go of: round A (the funnel's
 *  rim stands 32 to 34 m out; at 36 a ledge of 1.3 m was left where the held ground cut it), round B (the body is 19 m), along the arch's line, along the wormsign's road. */
const CLEAR = { a: 40, b: 28, arch: 16, road: 8 };
/** How far a click's thumper may stand from it, metres (the erg's farthest point from a place that fits is ~103 m). */
const SNAP_MAX = 130;
/** The wormsign's road at its shortest, metres. */
const ROAD_MIN = 30;

/** The ground mesh's own surface at (x, z): its triangles, not the heightfield's bilinear patch (slab.ts's split). */
export function groundTriangles(hf: { nx: number; nz: number; width: number; depth: number; y: Float32Array }) {
  const { nx, nz, width, depth, y } = hf;
  return (x: number, z: number) => {
    const fx = Math.min(nx - 1.001, Math.max(0, (x / width + 0.5) * (nx - 1)));
    const fz = Math.min(nz - 1.001, Math.max(0, (z / depth + 0.5) * (nz - 1)));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = y[j * nx + i], b = y[j * nx + i + 1], c = y[(j + 1) * nx + i], d = y[(j + 1) * nx + i + 1];
    if (Math.abs(a - d) <= Math.abs(b - c)) return v >= u ? a + (d - c) * u + (c - a) * v : a + (b - a) * u + (d - b) * v;
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

/** The bake's sand mask (R of masks.png) for this cut, fetched once; null if it cannot be had. */
async function sandMask(q: URLSearchParams) {
  const folder = q.get('layout') === 'b' ? 'b' : q.get('layout') === 'a' ? 'a' : 't';
  const url = `${(((import.meta as any).env?.BASE_URL as string | undefined) ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea/${folder}/masks.png`;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cv = new OffscreenCanvas(bmp.width, bmp.height);
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    const w = bmp.width, h = bmp.height;
    const sand = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) sand[k] = d[k * 4];
    bmp.close();
    return { w, h, sand };
  } catch {
    return null;
  }
}

/** For each cell of a grid, the distance to the nearest cell that is 0, in cells times `step`: the exact transform of
 *  Felzenszwalb and Huttenlocher ("Distance transforms of sampled functions", 2012), along rows, then columns. */
function distanceToZero(on: Uint8Array, nx: number, nz: number, step: number): Float32Array {
  const INF = 1e20;
  const f = new Float64Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) f[k] = on[k] ? INF : 0;
  const n = Math.max(nx, nz);
  const g = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), zz = new Float64Array(n + 1);
  const pass = (len: number, at: (q: number) => number) => {
    for (let q = 0; q < len; q++) g[q] = f[at(q)];
    let k = 0;
    v[0] = 0; zz[0] = -INF; zz[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= zz[k]) { k--; s = (g[q] + q * q - (g[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; zz[k] = s; zz[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (zz[k + 1] < q) k++; const r = q - v[k]; d[q] = r * r + g[v[k]]; }
    for (let q = 0; q < len; q++) f[at(q)] = d[q];
  };
  for (let j = 0; j < nz; j++) pass(nx, (q) => j * nx + q);
  for (let i = 0; i < nx; i++) pass(nz, (q) => q * nx + i);
  const out = new Float32Array(nx * nz);
  for (let k = 0; k < nx * nz; k++) out[k] = Math.sqrt(f[k]) * step;
  return out;
}

export function createWormToy(o: WormToyOptions) {
  const { ctx, q } = o;
  const hf = ctx.heightfield!;
  const sunDir = ctx.sunDirection.toArray() as [number, number, number];
  const surface = groundTriangles(hf);
  const gx = hf.width / (hf.nx - 1), gz = hf.depth / (hf.nz - 1);
  const sub = Math.max(1, Math.round(gx / CELL_AIM));
  const cell = gx / sub;

  const P = patchUniforms();
  const dropTex = new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat, THREE.UnsignedByteType);
  dropTex.minFilter = dropTex.magFilter = THREE.NearestFilter;
  dropTex.unpackAlignment = 1;
  dropTex.generateMipmaps = false;
  dropTex.needsUpdate = true;
  const sim = createSandSim({ renderer: ctx.renderer, backend: ctx.backend, nx: 8, nz: 8, x0: 0, z0: 0, cell, base: new Float32Array(64) });
  cutGround(o.groundMaterial, P, dropTex, sim);
  const patch = createSandPatch({
    P, sim, layout: o.layout, L: o.L, W: o.W, normal: o.normal, noise: o.noise, ripples: o.ripples, windTo: o.windTo, windMs: o.windMs, sunDir,
  });
  const BU = wormUniforms();
  const worm = createWorm({ U: BU, noise: o.noise, sim, origin: P.origin, size: P.size, sunDir });
  const thumper = createThumper();
  const dust = createWormDust({ sunDir, windTo: o.windTo, windMs: o.windMs, sim, origin: P.origin, size: P.size });
  dust.sprite.renderOrder = ctx.order.afterWater;
  const clip = new THREE.ClippingGroup();
  clip.clippingPlanes = ctx.cutPlanes;
  clip.add(worm.mesh);
  const all = new THREE.Group();
  all.name = 'worm toy';
  all.add(patch.mesh, clip, thumper.group, dust.sprite);
  // Everything a run draws is in the scene, shown, while the engine compiles it before the reveal and through the
  // island's first frame, which is drawn unseen (its pipelines made with the island's, the shadow map's included: B1's
  // first click was a 133 ms frame of pipelines); with nothing placed it has no area. It is put away on the second
  // frame, and the shadow map drawn again without it.
  all.visible = true;
  ctx.world.add(all);
  {
    let n = 0;
    const off = ctx.onFrame(() => {
      if (++n < 2) return;
      off();
      if (start === null) {
        all.visible = false;
        ctx.shadows.invalidate();
      }
    });
  }
  ctx.onDispose(() => { sim.dispose(); worm.dispose(); dropTex.dispose(); });
  // the sand's passes, run once into the spare target with nothing changed, so their pipelines are made now, while the
  // island loads, and not on the first click
  sim.idle();

  let mask: Awaited<ReturnType<typeof sandMask>> = null;
  /** Is the ground at (x, z) the dunes' loose sand? */
  const isSand = (x: number, z: number) => {
    const [xs, zs] = worldToSlab(o.layout, o.L, o.W, x, z);
    if (!mask) return xs < o.duneToX - 20;
    const px = Math.round((xs / o.L) * (mask.w - 1)), py = Math.round((zs / o.W) * (mask.h - 1));
    if (px < 0 || py < 0 || px >= mask.w || py >= mask.h) return false;
    return mask.sand[py * mask.w + px] >= SAND_AT;
  };

  // ---- where it can happen, on the ground's own grid (a vertex every 2 m), worked out once when the mask is in:
  // which vertices are the erg's sand, which of them the toy may let go of, and how far each is from one it may not
  const NX = hf.nx, NZ = hf.nz, NV = NX * NZ;
  const gvx = (gi: number) => (gi / (NX - 1) - 0.5) * hf.width;
  const gvz = (gj: number) => (gj / (NZ - 1) - 0.5) * hf.depth;
  interface Field { dunes: Uint8Array; free: Uint8Array; clear: Float32Array }
  let field: Field | null = null;
  const buildField = (): Field => {
    const sand = new Uint8Array(NV);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) sand[j * NX + i] = isSand(gvx(i), gvz(j)) ? 1 : 0;
    // the erg: of the sand's pieces (four-connected), the one with most vertices short of the dune field's end (the
    // cove's beach is a piece of its own)
    const label = new Int32Array(NV), stack = new Int32Array(NV);
    let pieces = 0, erg = 0, most = -1;
    for (let s = 0; s < NV; s++) {
      if (!sand[s] || label[s]) continue;
      pieces++;
      let top = 0, count = 0;
      stack[top++] = s; label[s] = pieces;
      while (top > 0) {
        const k = stack[--top], i = k % NX, j = (k - i) / NX;
        if (worldToSlab(o.layout, o.L, o.W, gvx(i), gvz(j))[0] < o.duneToX) count++;
        for (const n of [i > 0 ? k - 1 : -1, i < NX - 1 ? k + 1 : -1, j > 0 ? k - NX : -1, j < NZ - 1 ? k + NX : -1]) {
          if (n >= 0 && sand[n] && !label[n]) { label[n] = pieces; stack[top++] = n; }
        }
      }
      if (count > most) { most = count; erg = pieces; }
    }
    // a click counts on the erg only: the cove's beach is sand too, but its places are 100 to 190 m from any the run
    // fits, too far for the worm to read as coming to the click
    const dunes = new Uint8Array(NV);
    for (let k = 0; k < NV; k++) dunes[k] = label[k] === erg ? 1 : 0;
    const inErg = dunes;
    // the toy may let go of an erg vertex with sand MARGIN vertices all round it (past the slab counts as sand) that
    // stands EDGE vertices in from the slab's edge: a minimum along rows, then columns
    const rows = new Uint8Array(NV);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      let v = 1;
      for (let d = -MARGIN; d <= MARGIN && v; d++) { const ii = i + d; if (ii >= 0 && ii < NX && !sand[j * NX + ii]) v = 0; }
      rows[j * NX + i] = v;
    }
    const free = new Uint8Array(NV);
    for (let j = EDGE; j < NZ - EDGE; j++) for (let i = EDGE; i < NX - EDGE; i++) {
      const k = j * NX + i;
      if (!inErg[k]) continue;
      let v = 1;
      for (let d = -MARGIN; d <= MARGIN && v; d++) { const jj = j + d; if (jj >= 0 && jj < NZ && !rows[jj * NX + i]) v = 0; }
      free[k] = v;
    }
    return { dunes, free, clear: distanceToZero(free, NX, NZ, gx) };
  };
  // (built once, 20 to 50 ms: in an idle moment after the mask is in, or at the first click if that comes first)
  let maskIn = false;
  const fieldNow = () => (field ??= maskIn ? buildField() : null);
  const maskReady = sandMask(q).then((m) => {
    mask = m; maskIn = true;
    const idle = (globalThis as any).requestIdleCallback as ((fn: () => void, o: { timeout: number }) => number) | undefined;
    if (idle) idle(() => { fieldNow(); }, { timeout: 3000 }); else setTimeout(() => { fieldNow(); }, 0);
  });
  // (the reveal waits for the mask, so a click as the island appears is answered as any other)
  ctx.hold(maskReady);

  // ---- the place: the shape the sequence needs (the road, A's funnel and pour, B's crown, the arch's line between),
  // the rectangle round it, the plane of the arch
  interface Plan {
    place: WormPlace;
    /** the wormsign's road: where it sets out, how long, its mound's height, and the way it travels (towards A) */
    road: { from: [number, number]; length: number; height: number; dir: [number, number] };
    b: [number, number];
    /** metres from the click to the thumper */
    moved: number;
    /** the ground's vertices of the rectangle (first and last, across and along) */
    gi0: number; gj0: number; gi1: number; gj1: number;
    /** the simulation's nodes: the first one in the world, how many */
    x0: number; z0: number; nx: number; nz: number;
    /** ground vertices dropped (one byte a vertex of the rectangle), ground squares the patch covers, nodes that move */
    drop: Uint8Array; covered: Uint8Array;
  }
  /** The ground vertex nearest (x, z), or -1 off the grid. */
  const vertexAt = (x: number, z: number) => {
    const i = Math.round((x / hf.width + 0.5) * (NX - 1)), j = Math.round((z / hf.depth + 0.5) * (NZ - 1));
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
  };
  const clearAt = (x: number, z: number) => { const k = vertexAt(x, z); return k < 0 ? 0 : field!.clear[k]; };
  /** How far from (x, z) along (dx, dz) the sand stays clear by `r`, metres (to `upTo`, in steps of 4). */
  const clearFor = (x: number, z: number, dx: number, dz: number, r: number, upTo: number) => {
    let reach = 0;
    for (let t = 4; t <= upTo; t += 4) { if (clearAt(x + dx * t, z + dz * t) < r) break; reach = t; }
    return reach;
  };
  /** Headings every 15 degrees from the wind's way, and how far each is turned from it. */
  const HEADS = Array.from({ length: 24 }, (_, k) => {
    const a = (k / 24) * 2 * Math.PI, [ux, uz] = o.windTo;
    return { h: [ux * Math.cos(a) - uz * Math.sin(a), ux * Math.sin(a) + uz * Math.cos(a)] as [number, number], turn: Math.min(k, 24 - k) * 15 };
  });
  /** The arch's way and the wormsign's road for a thumper at A, or null if the run does not fit there. */
  const runAt = (ax: number, az: number) => {
    // the line of sight at A, on the ground, and how much it lies along the ground (none looking straight down)
    const cam = ctx.camera.position;
    let vx = ax - cam.x, vz = az - cam.z;
    const flat = Math.hypot(vx, vz), side = flat / (Math.hypot(flat, cam.y - surface(ax, az)) || 1);
    vx /= flat || 1; vz /= flat || 1;
    // the arch across the line of sight, as near the wind's way as that allows; past 55 degrees only where it must
    const arches = HEADS.map(({ h, turn }) => ({
      h, score: side * Math.abs(h[0] * vz - h[1] * vx) - (0.12 * turn) / 55 - (turn > 55 ? (0.5 * (turn - 55)) / 125 : 0),
    })).sort((a, b) => b.score - a.score);
    for (const { h } of arches) {
      if (clearAt(ax + h[0] * RAIL_B.h, az + h[1] * RAIL_B.h) < CLEAR.b) continue;
      if (clearFor(ax, az, h[0], h[1], CLEAR.arch, RAIL_B.h) < RAIL_B.h - 4) continue;
      // the wormsign down the wind and long where it fits, never back from where the worm goes on to
      let road: { dir: [number, number]; length: number } | null = null, best = -Infinity;
      for (const { h: r } of HEADS) {
        const on = r[0] * h[0] + r[1] * h[1];
        if (on < -0.2) continue;
        const length = Math.min(SIGN_RUN.length, Math.floor((clearFor(ax, az, -r[0], -r[1], CLEAR.road, SIGN_RUN.length + 18) - 18) / 10) * 10);
        if (length < ROAD_MIN) continue;
        const score = length / SIGN_RUN.length + 0.6 * (r[0] * o.windTo[0] + r[1] * o.windTo[1]) + 0.3 * on;
        if (score > best) { best = score; road = { dir: r, length }; }
      }
      if (road) return { h, road };
    }
    return null;
  };
  const planAt = (wx: number, wz: number): Plan | null => {
    const field = fieldNow();
    if (!field) return null;
    const kc = vertexAt(wx, wz);
    if (kc < 0 || !field.dunes[kc]) return null; // off the dunes: nothing
    // A: the click, or the nearest place the funnel fits
    let ax = wx, az = wz, run = clearAt(wx, wz) >= CLEAR.a ? runAt(wx, wz) : null;
    if (!run) {
      const ci = kc % NX, cj = (kc - ci) / NX, R = Math.ceil(SNAP_MAX / gx);
      const near: [number, number][] = [];
      for (let j = Math.max(0, cj - R); j <= Math.min(NZ - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(NX - 1, ci + R); i++) {
        const d = Math.hypot(gvx(i) - wx, gvz(j) - wz);
        if (d <= SNAP_MAX && field.clear[j * NX + i] >= CLEAR.a) near.push([d, j * NX + i]);
      }
      near.sort((a, b) => a[0] - b[0]);
      for (let n = 0; n < near.length && n < 60 && !run; n++) {
        const k = near[n][1];
        ax = gvx(k % NX); az = gvz(Math.floor(k / NX));
        run = runAt(ax, az);
      }
      if (!run) return null;
    }
    const { h, road } = run;
    const [ux, uz] = road.dir, len = road.length;
    const ay = surface(ax, az);
    const bx = ax + h[0] * RAIL_B.h, bz = az + h[1] * RAIL_B.h;
    const fx = ax - ux * len, fz = az - uz * len;
    // the shape, cut down to the ground the toy may let go of. Capsules: [x0, z0, x1, z1, radius]
    const caps: number[][] = [[fx - ux * 18, fz - uz * 18, ax, az, 28], [ax, az, ax, az, 56], [bx, bz, bx, bz, 42], [ax, az, bx, bz, 30]];
    const inside = (x: number, z: number) => {
      let d = Infinity;
      for (const [x0, z0, x1, z1, r] of caps) {
        const ex = x1 - x0, ez = z1 - z0, l2 = ex * ex + ez * ez;
        const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - x0) * ex + (z - z0) * ez) / l2)) : 0;
        d = Math.min(d, Math.hypot(x - x0 - ex * t, z - z0 - ez * t) - r);
      }
      return d;
    };
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [cx0, cz0, cx1, cz1, r] of caps) {
      x0 = Math.min(x0, cx0 - r, cx1 - r); x1 = Math.max(x1, cx0 + r, cx1 + r);
      z0 = Math.min(z0, cz0 - r, cz1 - r); z1 = Math.max(z1, cz0 + r, cz1 + r);
    }
    // (the toy never lets go of a vertex within EDGE of the slab's edge, so the rectangle may reach past that)
    const gi0 = Math.max(1, Math.floor((x0 / hf.width + 0.5) * (NX - 1)) - 2), gi1 = Math.min(NX - 2, Math.ceil((x1 / hf.width + 0.5) * (NX - 1)) + 2);
    const gj0 = Math.max(1, Math.floor((z0 / hf.depth + 0.5) * (NZ - 1)) - 2), gj1 = Math.min(NZ - 2, Math.ceil((z1 / hf.depth + 0.5) * (NZ - 1)) + 2);
    const nx = (gi1 - gi0) * sub + 1, nz = (gj1 - gj0) * sub + 1;
    if (nx > MAX_NODES || nz > MAX_NODES) return null;
    const vw = gi1 - gi0 + 1, vh = gj1 - gj0 + 1;
    const drop = new Uint8Array(vw * vh);
    for (let j = 1; j < vh - 1; j++) for (let i = 1; i < vw - 1; i++) {
      if (field.free[(gj0 + j) * NX + gi0 + i] && inside(gvx(gi0 + i), gvz(gj0 + j)) < -gx * 0.5) drop[j * vw + i] = 255;
    }
    const sw = vw - 1, sh = vh - 1;
    const covered = new Uint8Array(sw * sh);
    for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
      if (drop[j * vw + i] || drop[j * vw + i + 1] || drop[(j + 1) * vw + i] || drop[(j + 1) * vw + i + 1]) covered[j * sw + i] = 1;
    }
    return {
      place: placeWorm(ax, az, ay, h, sunDir),
      road: { from: [fx, fz], length: len, height: SIGN_H, dir: [ux, uz] },
      b: [bx, bz], moved: Math.hypot(ax - wx, az - wz),
      gi0, gj0, gi1, gj1, x0: gvx(gi0), z0: gvz(gj0), nx, nz, drop, covered,
    };
  };

  // ---- the sequence
  let plan: Plan | null = null;
  let base = new Float32Array(0);
  let lastFree: Float32Array | null = null;
  let baseMin = 0, baseMax = 0;
  let start: number | null = null;
  let held = q.has('wormAt') ? Number(q.get('wormAt')) : null;
  let frame = 0, cadence = -1;
  const spine: Spine = spineAt(placeWorm(0, 0, 0, [1, 0], sunDir), 0);
  const foot = new Float32Array(FOOT_MAX * 4);

  /** Where the wormsign's mound is at a moment: centre x, z, direction, and its height. */
  const signAt = (tau: number): [[number, number, number, number], number] => {
    const pl = plan!;
    const run = Math.min(1, Math.max(0, (tau - SIGN_RUN.from) / (SIGN_RUN.to - SIGN_RUN.from)));
    const d = pl.road.length * (1 - run);
    const [ux, uz] = pl.road.dir;
    // a shallow bow on its way in, as the room's had
    const bow = 5 * Math.sin((Math.PI * d) / pl.road.length);
    const dBow = (5 * Math.PI / pl.road.length) * Math.cos((Math.PI * d) / pl.road.length);
    const cx = pl.place.ax - ux * d - uz * bow, cz = pl.place.az - uz * d + ux * bow;
    let tx = ux + uz * dBow, tz = uz - ux * dBow;
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const h = SIGN_H * ss(SIGN_RUN.from, SIGN_RUN.from + 0.7, tau) * (1 - ss(SIGN_RUN.to - 0.3, SIGN_RUN.to + 0.35, tau));
    return [[cx, cz, tx, tz], h];
  };
  /** The spine near the sand, as the footprint pass reads it. */
  const footFrom = (sp: Spine) => {
    let n = 0, gap = true;
    const lo = baseMin - WORM.push - 12, hi = baseMax + 4;
    for (let k = 0; k < 160 && n < FOOT_MAX - 1; k++) {
      const s = -6 + k * 2.25;
      const y = sp.pos[k * 4 + 1], taper = sp.pos[k * 4 + 3];
      const r = (coreR(Math.max(0, s)) + 0.3) * taper;
      const near = s >= 0.5 && taper > 0.02 && y - r < hi && y + r > lo;
      if (near) {
        foot.set([sp.pos[k * 4], y, sp.pos[k * 4 + 2], r], n * 4); n++; gap = false;
      } else if (!gap) { foot.set([0, 0, 0, -1], n * 4); n++; gap = true; }
    }
    return n;
  };
  const healLeft = (tau: number) => 1 - ss(SEQ.dive + 0.3, SEQ.heal - 0.5, tau);
  /** One step of the simulation ending at `tau`. */
  const simStep = (tau: number) => {
    const pl = plan!;
    const [sNow, hNow] = signAt(tau), [sPrev, hPrev] = signAt(tau - SIM_DT);
    spineAt(pl.place, tau, spine);
    const lip = spinePoint(spine, 0, [0, 0, 0, 0]);
    const open = ss(HEAD_AT, HEAD_AT + 0.5, tau) * (1 - ss(SEQ.sink + 0.2, SEQ.sink + 0.6, tau));
    const k0 = healLeft(tau - SIM_DT), k1 = healLeft(tau);
    sim.step({
      tau,
      signNow: sNow, signHeightNow: hNow, signPrev: sPrev, signHeightPrev: hPrev,
      a: [pl.place.ax, pl.place.ay, pl.place.az],
      sag: 2.4 / (HEAD_AT - 2.0) * ss(2.0, 2.6, tau) * (1 - ss(HEAD_AT - 0.3, HEAD_AT + 0.1, tau)),
      mouth: [lip[0], lip[1], lip[2]], mouthR: WORM.mouthR * 0.94 * open, drain: open > 0.01 ? 14 : 0,
      wake: 7 * ss(SEQ.sink - 0.2, SEQ.sink + 0.3, tau) * (1 - ss(SEQ.breach + 0.6, SEQ.hold - 0.4, tau)), wakeDepth: 14,
      source: 3.2 * ss(SEQ.hold + 1.2, SEQ.hold + 2.2, tau), b: pl.b, sourceR: 46,
      keep: k0 > 1e-6 ? k1 / k0 : 0,
      foot, footCount: footFrom(spine),
      lip: [lip[0], lip[1], lip[2]], lipDir: [spine.tan[12], spine.tan[13], spine.tan[14]],
      // the head going in at B shoulders the sand aside; the arch settling under it slides in, the sand closing over it
      push: WORM.push * (0.2 + 0.8 * ss(0.05, 0.4, archAt(tau))),
    });
  };

  // the page's hook: how many times the worm has been raised, and word as each run starts and ends (worm.onRun)
  let runs = 0;
  const runFns = new Set<(phase: 'start' | 'end', runs: number) => void>();
  const tell = (phase: 'start' | 'end') => runFns.forEach((fn) => fn(phase, runs));
  const rest = () => {
    const was = start !== null;
    start = null;
    if (was) tell('end');
    all.visible = false;
    P.rect.value.w = 0;
    ctx.shadows.invalidate();
    ctx.requestFrame();
  };
  let readyResolve: () => void = () => {};
  const ready = new Promise<void>((r) => { readyResolve = r; });

  /** Everything at second `tau` of the sequence (the simulation already brought up to it). */
  const pose = (tau: number) => {
    const pl = plan!;
    P.tau.value = tau;
    BU.tau.value = tau;
    dust.tau.value = tau;
    const { approach: A, sink: K, breach: Bk, hold: H, dive: V } = SEQ;
    // the thumper's buzz and rings
    P.tremble.value = 0.05 * ss(0.4, 2.2, tau) * (1 - ss(K - 0.8, K, tau)) + 0.06 * ss(K, K + 0.3, tau) * (1 - ss(Bk - 0.6, Bk, tau));
    const rings = ringsNow(tau);
    [P.ring0, P.ring1, P.ring2].forEach((u, k) => { const g = rings[k]; if (g) u.value.set(g[0], g[1], g[2]); else u.value.set(0, 0, 1); });
    // the open maw under the floor
    spineAt(pl.place, tau, spine);
    worm.setSpine(spine.pos, spine.tan, spine.nrm, spine.bin);
    const lip = spinePoint(spine, 0, [0, 0, 0, 0]);
    const open = ss(HEAD_AT, HEAD_AT + 0.5, tau) * (1 - ss(K + 0.2, K + 0.6, tau));
    P.mouth.value.set(lip[0], lip[2], 0, WORM.mouthR * 0.9 * open);
    worm.mesh.visible = tau > HEAD_AT - 0.1 && archAt(tau) > -1.25 && tau < V + 0.2;
    BU.dusted.value = 1 - 0.8 * ss(K + 0.4, Bk + 0.4, tau);
    BU.haze.value = 0.8 * ss(K, K + 0.8, tau) * (1 - ss(H, V, tau)) + 0.3;
    // the thumper: pushed in, pumping, riding the sand down, and gone into the maw when the floor opens
    const fallen = Math.max(0, tau - HEAD_AT - 0.2);
    const phase = (((tau - THUMP.first) / THUMP.period) % 1 + 1) % 1;
    thumper.pump(tau < THUMP.first ? 0 : phase < 0.7 ? ss(0, 0.7, phase) : 1 - ss(0.7, THUMP.fall, phase));
    const sag = 2.4 * ss(2.0, HEAD_AT, tau);
    const ty = pl.place.ay - Math.min(sag, 2.4) * 0.9 + 0.55 * (1 - ss(0, 0.3, tau)) - 4.9 * fallen * fallen;
    thumper.group.position.set(pl.place.ax, ty, pl.place.az);
    thumper.group.rotation.set(fallen * 0.9 + 0.05 * ss(A + 0.6, HEAD_AT, tau), 0, fallen * 0.5);
    thumper.group.visible = fallen < 2.2;
    P.thump.value.set(pl.place.ax, ty, pl.place.az);
    P.thumpK.value = ss(0.05, 0.3, tau) * (1 - ss(HEAD_AT + 0.1, HEAD_AT + 0.4, tau));
    // the patch's sand keeps the ground's own clock and settings
    const g = o.groundMaterial.sandUniforms;
    if (g) for (const k of ['time', 'blow', 'ripple', 'swell', 'sparkle', 'forms'] as const) if (g[k] && (patch.sandUniforms as any)[k]) (patch.sandUniforms as any)[k].value = g[k].value;
    // the shadow map, by the frame
    const every = tau < A ? SHADOW_EVERY.thumper : tau < Bk - (Bk - K) ? SHADOW_EVERY.sink : tau < Bk + 0.3 ? SHADOW_EVERY.moving
      : tau < H - 0.2 ? SHADOW_EVERY.standing : tau < V + 0.2 ? SHADOW_EVERY.moving : SHADOW_EVERY.heal;
    if (every !== cadence || (every > 0 && ++frame % every === 0)) ctx.shadows.invalidate();
    cadence = every;
  };

  /** Plant the thumper at a world point. False when nothing happens: a sequence is running, or the place cannot hold
   *  the sequence. (At every tier: on the still tier, 4, the run asks for its own frames; round three, B4.) */
  const plant = (wx: number, wz: number): boolean => {
    if (start !== null) return false;
    const pl = planAt(wx, wz);
    if (!pl) return false;
    plan = pl;
    base = new Float32Array(pl.nx * pl.nz);
    baseMin = Infinity; baseMax = -Infinity;
    for (let j = 0; j < pl.nz; j++) {
      for (let i = 0; i < pl.nx; i++) {
        const y = surface(pl.x0 + i * cell, pl.z0 + j * cell);
        base[j * pl.nx + i] = y;
        baseMin = Math.min(baseMin, y); baseMax = Math.max(baseMax, y);
      }
    }
    // the patch's triangles: the ground's own, cut finer, wherever a ground triangle has a dropped corner; a node moves
    // only if every small triangle round it is drawn (the rest hold the ground's surface, where they meet its triangles)
    const vw = pl.gi1 - pl.gi0 + 1;
    const dropped = (vi: number, vj: number) => pl.drop[vj * vw + vi] > 0;
    const y = hf.y;
    const fixed = new Uint8Array(pl.nx * pl.nz);
    const tris: number[] = [];
    for (let j = 0; j < pl.nz - 1; j++) {
      for (let i = 0; i < pl.nx - 1; i++) {
        const si = Math.floor(i / sub), sj = Math.floor(j / sub), li = i - si * sub, lj = j - sj * sub;
        const gi = pl.gi0 + si, gj = pl.gj0 + sj;
        const ga = y[gj * hf.nx + gi], gb = y[gj * hf.nx + gi + 1], gc = y[(gj + 1) * hf.nx + gi], gd = y[(gj + 1) * hf.nx + gi + 1];
        const A = dropped(si, sj), B = dropped(si + 1, sj), C = dropped(si, sj + 1), Dd = dropped(si + 1, sj + 1);
        const a = j * pl.nx + i, b = a + 1, c = a + pl.nx, d = c + 1;
        let t1: number[], t2: number[], in1: boolean, in2: boolean;
        if (Math.abs(ga - gd) <= Math.abs(gb - gc)) {
          // the ground's square split a-d: its triangles ACD (above the diagonal) and ADB
          t1 = [a, c, d]; t2 = [a, d, b];
          const acd = A || C || Dd, adb = A || Dd || B;
          in1 = lj >= li ? acd : adb; in2 = lj > li ? acd : adb;
        } else {
          // split b-c: ACB (towards a) and BCD
          t1 = [a, c, b]; t2 = [b, c, d];
          const acb = A || C || B, bcd = B || C || Dd;
          in1 = li + lj + 1 <= sub ? acb : bcd;
          in2 = li + lj + 2 <= sub ? acb : bcd;
        }
        if (in1) tris.push(...t1); else for (const v of t1) fixed[v] = 1;
        if (in2) tris.push(...t2); else for (const v of t2) fixed[v] = 1;
      }
    }
    const free = new Float32Array(pl.nx * pl.nz);
    for (let j = 0; j < pl.nz; j++) for (let i = 0; i < pl.nx; i++) {
      const k = j * pl.nx + i;
      free[k] = fixed[k] || i === 0 || j === 0 || i === pl.nx - 1 || j === pl.nz - 1 ? 0 : 1;
    }
    sim.place(pl.nx, pl.nz, pl.x0, pl.z0, base, free);
    lastFree = free;
    patch.place(pl.x0, pl.z0, cell, pl.nx, pl.nz, base, new Uint32Array(tris));
    const dep = dust.plan({
      place: pl.place, ground: surface, road: pl.road, x0: pl.x0, z0: pl.z0, cell, nx: pl.nx, nz: pl.nz,
    });
    sim.setPour(dep);
    P.c.value.set(pl.place.ax, pl.place.az);
    dropTex.dispose();
    dropTex.image = { data: pl.drop, width: pl.gi1 - pl.gi0 + 1, height: pl.gj1 - pl.gj0 + 1 } as any;
    dropTex.needsUpdate = true;
    P.rect.value.set(pl.x0, pl.z0, gx, 1);
    P.rectSize.value.set(pl.gi1 - pl.gi0 + 1, pl.gj1 - pl.gj0 + 1);
    all.visible = true;
    cadence = -1;
    start = NaN; // the next frame's time
    ctx.requestFrame();
    runs++;
    tell('start');
    return true;
  };
  const pick = (e: PickEvent) => {
    if (e.type !== 'up' || !e.point) return;
    if (Math.abs(e.point.y - surface(e.point.x, e.point.z)) > 2) return; // a cut face, not the dunes
    plant(e.point.x, e.point.z);
  };

  const bench = q.has('wormBench');
  ctx.onFrame((_dt, t) => {
    if (start === null) return;
    if (Number.isNaN(start)) start = t;
    const tau = held ?? t - start;
    if (tau >= SEQ.heal || tau < 0) { rest(); return; }
    // bring the sand up to this moment, a fixed step at a time (all at once for a held moment; a playing frame takes
    // at most eight, and the sand lags rather than the frame)
    const want = Math.floor(tau / SIM_DT + 1e-6);
    if (want < sim.steps) sim.reset();
    let n = 0;
    while (sim.steps < want && (held !== null || n < 8)) { simStep((sim.steps + 1) * SIM_DT); n++; }
    if (bench && held !== null) { sim.idle(); sim.idle(); }
    pose(tau);
    // the still tier draws only when asked: a run asks for each of its frames, so a click still raises the worm there
    if (held === null && ctx.governor.tier >= 4) ctx.requestFrame();
    if (held !== null) {
      ctx.requestFrame();
      if (sim.steps >= want) readyResolve();
    }
  });
  // (an island that becomes a still mid-sequence lets the run finish: it asks for its own frames, above)

  if (q.has('wormX') && (held !== null || q.has('wormAuto'))) {
    maskReady.then(() => {
      const [wx, wz] = o.toWorld(Number(q.get('wormX')), Number(q.get('wormZ') ?? o.W / 2));
      if ((held === null || held < SEQ.heal) && !plant(wx, wz)) { console.warn(`worm: the sequence does not fit at ${q.get('wormX')}, ${q.get('wormZ')}`); readyResolve(); }
      if (held !== null && held >= SEQ.heal) readyResolve();
      if (held === null) readyResolve();
    });
  } else readyResolve();

  /** For checking: hold the sequence at a moment (null lets it run). */
  const hold = (sec: number | null) => {
    held = sec;
    ctx.requestFrame();
  };
  /** For checking: the simulated sand's sums (metres cubed) and extremes against the untouched surface. */
  const stats = async () => {
    if (!plan) return null;
    const s = await sim.read();
    let vol = 0, carry = 0, maxUp = 0, maxDown = 0, moving = 0, turned = 0, off = 0, at = 0;
    for (let k = 0; k < plan.nx * plan.nz; k++) {
      const d = s[k * 4] - base[k];
      vol += d; carry += s[k * 4 + 2];
      if (d > maxUp) { maxUp = d; at = k; }
      maxDown = Math.min(maxDown, d);
      if (s[k * 4 + 1] > 0.5) moving++;
      if (s[k * 4 + 3] > 0.5) turned++;
      if (d !== 0) off++;
    }
    const a = cell * cell;
    const ux = plan.x0 + (at % plan.nx) * cell - plan.place.ax, uz = plan.z0 + Math.floor(at / plan.nx) * cell - plan.place.az;
    return { maxAt: [+(ux * plan.place.hx + uz * plan.place.hz).toFixed(1), +(uz * plan.place.hx - ux * plan.place.hz).toFixed(1), +s[at * 4 + 1].toFixed(2), lastFree ? lastFree[at] : -1], nodes: [plan.nx, plan.nz], cell, volume: vol * a, carried: carry * a, maxUp, maxDown, movingM2: moving * a, turnedM2: turned * a, nodesOff: off, steps: sim.steps };
  };
  /** For checking: a profile of the simulated sand along a line through A (metres from A, surface less untouched, flowing,
   *  carried, turned over), every `step` metres. */
  const profile = async (dirX = 1, dirZ = 0, reach = 60, step = 2) => {
    if (!plan) return null;
    const s = await sim.read();
    const out: number[][] = [];
    for (let r = -reach; r <= reach; r += step) {
      const x = plan.place.ax + dirX * r, z = plan.place.az + dirZ * r;
      const i = Math.round((x - plan.x0) / cell), j = Math.round((z - plan.z0) / cell);
      if (i < 0 || j < 0 || i >= plan.nx || j >= plan.nz) continue;
      const k = j * plan.nx + i;
      out.push([r, +(s[k * 4] - base[k]).toFixed(2), +s[k * 4 + 1].toFixed(2), +s[k * 4 + 2].toFixed(2), +s[k * 4 + 3].toFixed(2), lastFree ? lastFree[k] : -1]);
    }
    return out;
  };
  return {
    pick, plant, hold, active: () => start !== null, ready,
    /** For the page (a prompt that goes once it has played): the runs so far, and `onRun(fn)`, fn('start' | 'end',
     *  runs) as each run starts (on the click) and ends (the sand healed); returns its unsubscribe. */
    runs: () => runs,
    onRun: (fn: (phase: 'start' | 'end', runs: number) => void) => { runFns.add(fn); return () => { runFns.delete(fn); }; },
    debug: { stats, profile, plan: () => plan, sim, planAt, field: () => field },
  };
}
export type WormToy = ReturnType<typeof createWormToy>;

/** The moments sand jumps round the thumper: its foot going in, then each time the weight lands, until the hole takes it. */
const LANDS = (() => {
  const out = [THUMP.plant];
  for (let k = 0; THUMP.first + (k + THUMP.fall) * THUMP.period < HEAD_AT; k++) out.push(THUMP.first + (k + THUMP.fall) * THUMP.period);
  return out;
})();
/** The rings on the sand at a moment, newest first, three at most: [radius, strength, width]. */
function ringsNow(tau: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let k = LANDS.length - 1; k >= 0 && out.length < 3; k--) {
    const age = tau - LANDS[k];
    if (age > 0 && age < 2) out.push([24 * (1 - Math.exp(-age / 0.7)), ss(0, 0.06, age) * (1 - ss(0.7, 2, age)) * (k === 0 ? 0.8 : 1), 1.3 + age * 1.5]);
  }
  return out;
}
