// Wyoming island, the bend's bar: its stones stood up (October 30, 2026). Jack, October 29, at the shore (-157.42,-41.07,-174.73 h126.8 p-15.6): the rocks looked like a flat picture laid on the bank, their shadows off in some light, with no real depth; October 30: real 3D stones, so long as they cost nothing visible in graphics speed. ?stones3d=0 the painted bar alone, as before; ?stones3d=check the comparison below.
//
// WHERE. bar.ts paints every stone of the bar as an ellipse with a dome's light and the shadow a dome would cast, in
// five jittered lattices. Here they are worked out again, cell by cell, with the shader's own numbers (its hash in
// single precision, its noise, bar.png and the masks read as the GPU reads them, bilinear between texel centres;
// cobbles-field.ts, in a worker), so each stone stands exactly over its painted one: the same place, size, axis,
// turn, colour and presence (?stones3d=check: flat magenta discs over their paint in green, every one agreeing). The
// paint stays under it; the stone covers it (its outline at the ground a twentieth wider than the painted ellipse,
// over its soft edge), and the painted shadow beside it is the shadow it casts. A stone the paint lays under a larger
// one is laid low (cobbles-field.ts coveredAt), and one the paint cuts along its share's edge is stood up whole.
// THE RING. A stone stands in relief while its radius is more than FADE_PX[1] device pixels on screen (the pebbles
// PEB_FADE times that, nearer: they are many); it sinks back into its painted self by FADE_PX[0] (its height eased to
// nothing, the paint showing round it), so nothing pops as the eye comes and goes (?stonesWatch=1 counts any), and the
// large cobbles stand farther out than the small ones. The bar is kept in 4 m tiles, made once each in the worker as
// the eye comes within AHEAD metres of their reach; the stones in reach and in the view (widened, so a turn never
// shows one coming in) are drawn, with the finer of four stones (LOD_PX) the larger it is on screen.
// THE STONE. A rounded cobble: a superellipse in profile (each its own exponent, from domed to flat-topped), its
// outline the painted ellipse with two low lumps outward, sitting on the slab's own triangle (its slope), sunk a
// little; 30 to 288 triangles. Its normal is worked out exactly from the same numbers, so it is smooth whatever the
// triangles. Lit as the bar is (bar.ts shade: the engine's sun and fill and the hour's deck), its foot shut from the
// sky (the contact shade), its face mottled (and, near, its grains); the shade of the cobbles near it (stoneShade) and
// of the sage (shadeRaster) on it.
// THE COST. The stones are drawn before the ground, so the bar's paint under them, its costliest pixels near the eye,
// is not drawn at all: at his close views the frame is far cheaper than the paint alone (the bench:
// docs/photography-run/islands/wyoming-stones-2026-10-30.md).
import { DataTexture, Float32BufferAttribute, Frustum, InstancedBufferGeometry, LinearFilter, Matrix4, Mesh, MeshBasicNodeMaterial, NoColorSpace, RedFormat, UnsignedByteType, Vector3, Vector4, type Camera, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { setInstances } from '../kit/plants/batch';
import { shade } from './bar';
import { driftShadeAt, type DriftShade } from './drift-shade';
import { R_SET, SOLID, STRIDE, TILE, groundAt, makeSet, shadeRaster, tileHasBar, type CobbleSource, type ShadeCasters, type ShadeRaster, type TileSet } from './cobbles-field';
import { hash, type Light } from './creek';

export type { CobbleSource, ShadeCasters };

/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, attribute, clamp, cos, dFdx, dFdy, dot, float, floor, fract, length, max, mix, normalize, positionGeometry, pow, sin, smoothstep, step, texture, uniform, vec2, vec3 } = TSL as any;
type N = any;

/** A stone stands in relief down to FADE_PX[1] device px of radius on screen, and is flat at FADE_PX[0]. */
export const FADE_PX: [number, number] = [16, 32];
/** The pebbles' relief at these times the cobbles' sizes: they are many, and stand up only nearer. */
export const PEB_FADE = 1.4;
/** max detail: the same at these sizes (the stones stand about twice as far out) */
export const MAX_FADE_PX: [number, number] = [8, 16];
/** Metres past a set's reach that its tiles are made ahead of the eye. */
const AHEAD = 6;
/** The base ring's radius over the painted ellipse's, and how far it reaches under the ground (shares of the height). */
const RHO_BASE = 1.1;
const SKIRT = -0.3;
const SINK = 0.08;
/** The stones' levels of detail by their radius on screen (device px): over each of these, the next finer stone
 *  (its outline's corners under about a pixel). */
const LOD_PX = [18, 45, 120];
const NAMES = ['iA', 'iB', 'iC', 'iD', 'iE'];

/** A tile: whether any of it is bar, and its sets (worked out as the eye comes within their reach). */
interface Tile {
  i: number;
  j: number;
  bar: boolean;
  sets: (TileSet | null)[];
}

// ---------------------------------------------------------------------------------------------------------
// the stone's geometry and material

/** The unit stone: rings of `seg` vertices at the heights `levels` (shares of the stone's height; the first under
 *  the ground, the base ring), and the top. position = (turn round the stone, height share, 0). */
function unitStone(seg: number, levels: number[]): { position: Float32BufferAttribute; index: number[] } {
  const pos: number[] = [];
  for (const z of levels) for (let k = 0; k < seg; k++) pos.push((k / seg) * Math.PI * 2, z, 0);
  const top = pos.length / 3;
  pos.push(0, 1, 0);
  const idx: number[] = [];
  for (let l = 0; l < levels.length - 1; l++)
    for (let k = 0; k < seg; k++) {
      const a = l * seg + k, b = l * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, b, c, b, d, c);
    }
  const last = (levels.length - 1) * seg;
  for (let k = 0; k < seg; k++) idx.push(last + k, last + ((k + 1) % seg), top);
  return { position: new Float32BufferAttribute(pos, 3), index: idx };
}

export interface CobbleUniforms {
  /** the eye (real: east, north, up), and device px a radian (ground.ts) */
  camReal: N;
  pxPerRad: N;
}

function cobbleMaterial(L: Light, Uc: CobbleUniforms, noise: Texture, e0: number, n0: number, mid: [number, number], fade: { lo: N; hi: N }, check: boolean, shaded: boolean, plants: { tex: Texture; geo: N; node?: N } | null, drift: DriftShade | null = null): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming bend bar stones';
  const iA = attribute('iA', 'vec4'), iB = attribute('iB', 'vec4'), iC = attribute('iC', 'vec4'), iD = attribute('iD', 'vec4');
  const th = positionGeometry.x, z = positionGeometry.y;
  const p = iB.w, seed = iC.z;
  // the profile: a superellipse, |rho|^p + z^p = 1 (the base ring straight down under the ground)
  const zc = clamp(z, 1e-5, 1);
  const rhoTop = pow(max(float(1).sub(pow(zc, p)), 1e-6), float(1).div(p));
  const under = step(z, 0);
  const rho = mix(rhoTop, float(RHO_BASE), under);
  // the outline's lumps, outward only (it covers its painted ellipse): two low harmonics, each stone its own
  const a2 = float(0.015).add(fract(seed.mul(3.7)).mul(0.05)), a3 = fract(seed.mul(11.3)).mul(0.035);
  const t2 = th.sub(seed.mul(6.2832)).mul(2), t3 = th.sub(fract(seed.mul(7.31)).mul(6.2832)).mul(3);
  const lump = float(1).add(a2.mul(cos(t2).add(1).mul(0.5))).add(a3.mul(cos(t3).add(1).mul(0.5)));
  const dLump = a2.mul(sin(t2)).add(a3.mul(1.5).mul(sin(t3))).negate();
  const ct = cos(th), st = sin(th);
  const lx = rho.mul(lump).mul(ct), ly = rho.mul(lump).mul(st);
  // the normal of the unit stone: the gradient of (r / lump)^p + z^p, r along the turn, its lumps across it
  const k = dLump.div(lump);
  const radial = vec2(ct.add(k.mul(st)), st.sub(k.mul(ct)));
  const wr = mix(pow(max(rhoTop, 1e-4), p.sub(1)), float(1), under).div(lump);
  const wz = mix(pow(zc, p.sub(1)), float(0), under);
  // scaled to the stone (its long and short radius, its height): the normal by the inverse
  // (the check: a flat disc a centimetre over its paint at three quarters of its size)
  const shrink = check ? 0.75 : 1;
  const rx = iB.x, ry = iB.y, ht = iB.z;
  const X = lx.mul(rx).mul(shrink), Y = ly.mul(ry).mul(shrink);
  const nx = radial.x.mul(wr).div(rx), ny = radial.y.mul(wr).div(ry), nzl = wz.div(ht);
  // turned to its axis (east, north), on the slab's slope
  const ca = cos(iA.w), sa = sin(iA.w);
  const de = X.mul(ca).sub(Y.mul(sa)), dn = X.mul(sa).add(Y.mul(ca));
  const ne = nx.mul(ca).sub(ny.mul(sa)), nn = nx.mul(sa).add(ny.mul(ca));
  const slopeE = iC.x, slopeN = iC.y;
  // the relief by its size on screen: whole over FADE_PX[1], none under FADE_PX[0] (sunk into its paint)
  const centre = vec3(iA.z.add(e0), iA.x.add(n0), iA.y);
  const dist = max(length(centre.sub(Uc.camReal)), 0.05);
  const rPx = rx.mul(Uc.pxPerRad).div(dist);
  const relief = smoothstep(fade.lo.mul(iC.w), fade.hi.mul(iC.w), rPx);
  // (device px a millimetre of it)
  const sizePx = rPx.div(rx.mul(1000)).toVarying('vWyStonePx');
  const ground = iA.y.add(slopeE.mul(de)).add(slopeN.mul(dn));
  const up = check ? ground.add(0.01) : ground.add(z.mul(ht).mul(relief)).sub(ht.mul(SINK));
  m.positionNode = vec3(iA.x.add(dn), up, iA.z.add(de));
  if (check) {
    m.colorNode = vec3(1, 0, 1);
    return m;
  }
  const nReal = normalize(vec3(ne.sub(slopeE.mul(nzl)), nn.sub(slopeN.mul(nzl)), nzl)).toVarying('vWyStoneN');
  const P = vec3(iA.z.add(de).add(e0), iA.x.add(dn).add(n0), up).toVarying('vWyStoneP');
  const hz = zc.toVarying('vWyStoneZ');
  const over = z.mul(ht).mul(relief).sub(ht.mul(SINK)).toVarying('vWyStoneOver');
  const local = vec2(X, Y).add(vec2(seed.mul(53.1), seed.mul(17.9))).toVarying('vWyStoneUv');
  const alb = iD.xyz.toVarying('vWyStoneAlb');
  // its face: a mottle at about a third of a cobble and a finer grain (the bar's stones are granite, quartzite and
  // the range's gneiss: speckled, not plain), and near the eye the dark grains themselves, a millimetre or two (faded
  // out as a millimetre comes under about two pixels, so they do not sparkle); the mean is about the paint's colour
  const mot = texture(noise, local.div(0.19)).r;
  const grain = texture(noise, local.div(0.041).add(vec2(0.37, 0.71))).g;
  // (granite and gneiss, about three stones in five; the grains' size on screen: over 1.2 px a millimetre)
  const grainy = step(fract(seed.mul(5.13)), 0.6).mul(fract(seed.mul(9.7)).mul(0.6).add(0.4));
  const speck = smoothstep(0.58, 0.7, texture(noise, local.div(0.014).add(vec2(0.11, 0.53))).g).mul(smoothstep(1.2, 2.4, sizePx)).mul(grainy);
  const face = float(0.78).add(mot.mul(0.32)).add(grain.mul(0.16)).mul(float(1).sub(speck.mul(0.3)));
  // the contact shade: the sky shut out toward its foot (the paint darkens the ground round it the same way)
  const ao = mix(float(0.5), float(1), smoothstep(0.0, 0.55, hz)).mul(0.97);
  const deck = L.air.deck(P);
  const stonesLit = shaded ? stoneShade(L, P, over, mid, iD.w, attribute('iE', 'vec4')) : float(1);
  if (plants) plants.node = texture(plants.tex, P.xy.sub(plants.geo.xy).mul(plants.geo.zw));
  const plantsLit = plants ? float(1).sub(plants.node.r) : float(1);
  // (site-mjek) the drift wood's shadow and contact shade, as the paint under them has it (drift-shade.ts)
  const dS = drift ? driftShadeAt(drift, P.xy, dFdx(P.xy), dFdy(P.xy)) : null;
  m.colorNode = alb.mul(face).mul(dS ? shade(L, deck, nReal, stonesLit.mul(plantsLit).mul(dS.x), ao.mul(dS.y)) : shade(L, deck, nReal, stonesLit.mul(plantsLit), ao));
  return m;
}

/**
 * The sun's share at a point of a stone `over` metres above its ground at P (real): the shade of the cobbles and
 * large cobbles near it (three lattices), each laid as the paint lays a stone's shadow on the ground (bar.ts layer:
 * its ellipse at 0.92 moved toward the anti-sun by its height, here by its height over the point), from the stone in
 * the cell the sun's ray from the point crosses at about that height, of its own lattice or one drawn over it. Their
 * shares are this stone's own (iD.w the cobbles', iE.w the large cobbles'); not itself (iE: lattice, cell).
 */
function stoneShade(L: Light, P: N, over: N, mid: [number, number], shareCob: N, iE: N): N {
  const q = P.xy.sub(vec2(mid[0], mid[1]));
  const toSun = L.U.sun.xy.div(max(L.U.sun.z, 0.15));
  let lit: N = float(1);
  SOLID.forEach(({ lat: o, kind }, li) => {
    if (kind === 'peb') return;
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    const toCell = (v: N): N => vec2(v.x.mul(c).sub(v.y.mul(s)).add(o.off[0]), v.x.mul(s).add(v.y.mul(c)).add(o.off[1])).div(o.cell);
    const guess = 0.25 * (o.r[0] + o.r[1]) * o.cell;
    const id = floor(toCell(q.add(toSun.mul(max(float(guess).sub(over), 0)))));
    const h1 = hash(id, o.seed, o.seed * 1.7);
    const h2 = hash(id, o.seed + 37.2, o.seed + 91.7);
    const h3 = hash(id, o.seed + 11.3, o.seed + 5.9);
    const share = kind === 'large' ? iE.w : shareCob;
    const self = step(abs(iE.x.sub(li)), 0.5).mul(step(length(id.sub(iE.yz)), 0.5));
    const r = mix(float(o.r[0]), float(o.r[1]), h2.x.mul(h2.x));
    const asp = float(0.6).add(h2.y.mul(0.4));
    const cen = h1.sub(0.5).mul(float(1).sub(r.mul(2.05))).add(0.5);
    const hO = r.mul(0.5 * o.cell).mul(float(0.88).add(fract(h1.x.mul(7.31).add(h2.y.mul(3.17)).add(h3.y.mul(5.03))).mul(0.24)));
    const d = toCell(q.add(toSun.mul(max(hO.sub(over), 0)))).sub(id).sub(cen);
    const ang = h3.x.mul(6.2832);
    const ax = vec2(cos(ang), sin(ang));
    const t = length(vec2(dot(d, ax), d.x.mul(ax.y).sub(d.y.mul(ax.x)).div(asp))).div(r.mul(0.95));
    // (only a lattice drawn over this stone's, or its own: a smaller stone under a larger is laid low there, and stood
    // whole it would shade the larger from inside it)
    const sh = float(1).sub(smoothstep(0.88, 1.05, t)).mul(step(h1.y, share)).mul(float(1).sub(self)).mul(step(over, hO)).mul(step(iE.x, li + 0.5));
    lit = lit.mul(float(1).sub(sh));
  });
  return lit;
}

// ---------------------------------------------------------------------------------------------------------

/** One instanced draw of stones over a unit stone. */
class Draw {
  readonly mesh: Mesh;
  readonly geo: InstancedBufferGeometry;
  data: Float32Array;
  count = 0;
  readonly tris: number;
  private cap = 1024;
  constructor(name: string, seg: number, levels: number[], mat: MeshBasicNodeMaterial) {
    const u = unitStone(seg, levels);
    this.geo = new InstancedBufferGeometry();
    this.geo.setAttribute('position', u.position);
    this.geo.setIndex(u.index);
    this.tris = u.index.length / 3;
    this.data = new Float32Array(this.cap * STRIDE);
    setInstances(this.geo, this.data, STRIDE, NAMES);
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.name = `wyoming bend bar stones (${name})`;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  put(src: Float32Array, at: number): void {
    if (this.count === this.cap) {
      this.cap *= 2;
      const d = new Float32Array(this.cap * STRIDE);
      d.set(this.data);
      this.data = d;
      setInstances(this.geo, this.data, STRIDE, NAMES);
    }
    this.data.set(src.subarray(at, at + STRIDE), this.count * STRIDE);
    this.count++;
  }
  done(shown: boolean): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = shown && this.count > 0;
    if (this.count > 0) {
      const buffer = (this.geo.getAttribute('iA') as unknown as { data: { clearUpdateRanges(): void; addUpdateRange(a: number, b: number): void; needsUpdate: boolean } }).data;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, this.count * STRIDE);
      buffer.needsUpdate = true;
    }
  }
  dispose(): void {
    this.geo.dispose();
  }
}

export interface Cobbles {
  /** the draws: the stones by their size on screen, the smallest first (LOD_PX) */
  meshes: Mesh[];
  /** keep the stones about the eye: call once a frame, after the ground's uniforms (the eye, px a radian) are set */
  update(camera: Camera, all?: boolean): void;
  /** tiles near the eye still to work out */
  pending(): number;
  /** take the stones away (the governor's floor) until refresh() */
  hide(): void;
  /** make the drawn set again at the next update */
  refresh(): void;
  stats(): { stones: number; tiles: number; drawn: number[]; pebbles: number; pending: number; pops?: number; lodChanges?: number; popLog?: number[][]; triangles: number; lastMs: number; worstMs: number; composeMs: number; composes: number; worker: boolean; shadeMs: number };
  dispose(): void;
}

export interface CobbleOptions {
  source: CobbleSource;
  L: Light;
  U: CobbleUniforms;
  noise: Texture;
  /** max detail: the stones stand farther out, rounder */
  max?: boolean;
  /** ?stones3d=check: flat magenta stones, a little smaller than their paint, to see the two agree */
  check?: boolean;
  /** the relief's sizes on screen (device px of radius: none, whole), FADE_PX by default */
  fadePx?: [number, number];
  /** the plants whose shade falls on the stones (shadeMap); none: no plant's shade on them */
  plants?: ShadeCasters | null;
  /** for the checks (?stonesWatch=1): count the stones that come into the drawn set already standing (pops) */
  watch?: boolean;
  /** false: no shade from the stones near a stone on it (stoneShade) */
  shade?: boolean;
  /** the pebbles' relief at this many times the cobbles' sizes on screen (PEB_FADE) */
  pebFade?: number;
  /** the stones drawn: 'all' (default), or 'cobbles' (the pebbles left painted) */
  sets?: 'all' | 'cobbles';
  /** a stone is drawn up to this much over its paint's share (the CPU's numbers against the GPU's) */
  generous?: number;
  /** (site-mjek) the drift wood's shade on the bar, laid on the stones in it */
  drift?: DriftShade | null;
  /** (E23) 'old': every frame's tiles looked for over the whole square of the stones' reach, as before */
  scan?: 'old' | null;
}

export function createCobbles(o: CobbleOptions): Cobbles {
  const S = o.source;
  const fadePx = o.fadePx ?? (o.max ? MAX_FADE_PX : FADE_PX);
  const fade = { lo: uniform(fadePx[0]), hi: uniform(fadePx[1]) };
  // the sage's shade (cobbles-field.ts shadeRaster), from the worker: none until it comes (geo 0: the texture's first
  // cell, 0)
  const shadeGeo = uniform(new Vector4(0, 0, 0, 0));
  const blank = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  blank.needsUpdate = true;
  let shadeOwn: DataTexture | null = null;
  let shadeMs = 0, shadeWait = !!o.plants;
  const takeShade = (r: ShadeRaster): void => {
    const t = new DataTexture(r.data, r.W, r.H, RedFormat, UnsignedByteType);
    t.name = 'wyoming bend bar stones: the sage\'s shade';
    t.colorSpace = NoColorSpace;
    t.magFilter = t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    shadeOwn = t;
    if (plants?.node) plants.node.value = t;
    shadeGeo.value.set(...r.geo);
    shadeWait = false;
  };
  const plants: { tex: Texture; geo: N; node?: N } | null = o.plants ? { tex: blank, geo: shadeGeo } : null;
  const mat = cobbleMaterial(o.L, o.U, o.noise, S.e0, S.n0, S.centre, fade, !!o.check, o.shade !== false, plants, o.drift ?? null);
  // four levels of detail by the stone's size on screen (LOD_PX), each with corners of under about a pixel
  const draws = [
    new Draw('small', 10, [SKIRT, 0.5], mat),
    new Draw('mid', 14, [SKIRT, 0.4, 0.78], mat),
    new Draw('near', 20, [SKIRT, 0.3, 0.58, 0.82], mat),
    new Draw('nearest', 32, [SKIRT, 0.25, 0.5, 0.7, 0.87], mat),
  ];
  const lodPx = o.max ? LOD_PX.map((x) => x / 2) : LOD_PX;
  const sets = o.sets === 'cobbles' ? [1] : [0, 1];
  const generous = o.generous ?? 0.004;

  // the tiles, worked out in a worker (cobbles.worker.ts; on the page if there is none)
  const tiles = new Map<number, Tile>();
  const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
  /** tile keys asked of the worker and not yet back, and their sets */
  const asked = new Map<number, number[]>();
  let came = 0;
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL('./cobbles.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage({ job: 'source', source: S });
    if (o.plants) {
      const P = o.plants.shrubs;
      worker.postMessage({ job: 'shade', casters: { sun: o.plants.sun, shrubs: P ? { count: P.count, east: P.east, north: P.north, radius: P.radius, kind: P.kind } : null } });
    }
    worker.onmessage = (ev: MessageEvent<{ i: number; j: number; bar: boolean; sets: (TileSet | null)[]; asked: number[]; shade?: ShadeRaster; ms?: number }>) => {
      if (ev.data.shade) {
        takeShade(ev.data.shade);
        shadeMs = ev.data.ms ?? 0;
        came++;
        return;
      }
      const m = ev.data, k = key(m.i, m.j);
      asked.delete(k);
      let t = tiles.get(k);
      if (!t) tiles.set(k, (t = { i: m.i, j: m.j, bar: m.bar, sets: [null, null] }));
      t.bar = m.bar;
      for (const s of m.asked) t.sets[s] = m.sets[s];
      came++;
    };
  } catch {
    worker = null;
  }
  if (!worker && o.plants) {
    const t0 = performance.now();
    takeShade(shadeRaster(S, o.plants));
    shadeMs = Math.round(performance.now() - t0);
  }
  const IN_FLIGHT = 6;

  const frustum = new Frustum();
  const pv = new Matrix4();
  const inv = new Matrix4();
  const corner = new Vector3();
  const fwd = new Vector3();
  let last = { e: NaN, n: NaN, up: NaN, ppr: 0, fx: 0, fy: 0, fz: 0 };
  let hidden = false;
  let lastMs = 0, worstMs = 0, composeMs = 0, composes = 0, pendingN = 0, pebbles = 0;
  const watch = o.watch ? { was: new Map<number, number>(), now: new Map<number, number>(), pops: 0, lodChanges: 0, log: [] as number[][] } : null;
  // the farthest a stone of radius r stands in any relief, at px a radian ppr
  const reach = (r: number, ppr: number, k = 1): number => (r * ppr) / (fade.lo.value * k);
  // the pebbles stand up nearer than the cobbles (their sizes on screen PEB_FADE times the cobbles')
  const pebFade = o.pebFade ?? PEB_FADE;
  const setFade = [pebFade, 1];
  // the eye may move MARGIN / 2 and turn 2.5 degrees between two makings of the drawn set
  const MARGIN = 1.2, TURN_COS = Math.cos((2.5 * Math.PI) / 180);
  // the view widened by about 5 degrees and the margin (a stone turned or moved into it is drawn already)
  const WIDEN = 0.09;
  /** 1 a box wholly in the widened view, 0 partly, -1 out */
  const boxIn = (b: number[], d: number): number => {
    const tol = MARGIN + WIDEN * d;
    let all = 1;
    for (const pl of frustum.planes) {
      corner.set(pl.normal.x > 0 ? b[3] : b[0], pl.normal.y > 0 ? b[4] : b[1], pl.normal.z > 0 ? b[5] : b[2]);
      if (pl.distanceToPoint(corner) < -tol) return -1;
      corner.set(pl.normal.x > 0 ? b[0] : b[3], pl.normal.y > 0 ? b[1] : b[4], pl.normal.z > 0 ? b[2] : b[5]);
      if (pl.distanceToPoint(corner) < tol) all = 0;
    }
    return all;
  };
  const sphereIn = (x: number, y: number, z: number, r: number): boolean => {
    for (const pl of frustum.planes) if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < -r) return false;
    return true;
  };
  // (E23, November 7) WHERE TO LOOK FOR TILES. Both of the frame's scans (the tiles to make, the stones to draw) went
  // over the whole square of the stones' reach about the eye, every frame the eye moves. On the island that is a few
  // hundred metres; in the Wyoming room its strips are drawn through a lens of about half a degree (_wyoming-room.ts),
  // so a cobble stays over 16 px out to about 2 km and the square held about 1.3 million tiles: 15-25 ms of script a
  // frame while the page scrolled (CPU profile on :4821, 1.3 s of 7.6 s in that loop), which was his "big stutter and
  // a drop-off in performance" scrolling fast toward the ride (E23; ?stones3d=0 took the long frames from 51-58 to
  // 5-8). Now the scans keep to (1) the bar: the lattice's texels that can hold a stone (gravel, or the bar's heights
  // under 0.6 m), found once, a tile round them; a tile outside never had a stone, so on the island nothing changes;
  // and (2) under a lens narrower than 5 degrees, where no hand turns it (the room), the ground the view can see: the
  // window's four corner rays met with the bar's lowest and highest ground, a tile and the margins round them. A ray
  // that does not come down to the ground leaves the reach's square as it was. ?stonescan=old: the square, as before.
  const barSpan = ((): [number, number, number, number] | null => {
    if (o.scan === 'old') return null;
    const L = S.lat, Wl = L.width, Hl = L.height;
    let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (let y = 0; y < Hl; y += 2)
      for (let x = 0; x < Wl; x += 2) {
        const k = y * Wl + x;
        if (S.a[k * 4 + 2] <= 28 && S.hand[k] >= 60) continue;
        const ee = L.rect_en.west + y / 2, nn = L.rect_en.south + x / 2;
        if (ee < e0) e0 = ee;
        if (ee > e1) e1 = ee;
        if (nn < n0) n0 = nn;
        if (nn > n1) n1 = nn;
      }
    if (!(e1 >= e0)) return [1, 0, 1, 0];
    return [Math.floor((e0 - 2) / TILE) - 1, Math.floor((e1 + 2) / TILE) + 1, Math.floor((n0 - 2) / TILE) - 1, Math.floor((n1 + 2) / TILE) + 1];
  })();
  const slabLo = ((): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    for (const h of S.slab.heights) { if (h < lo) lo = h; if (h > hi) hi = h; }
    return [lo - 2, hi + 3];
  })();
  const pA = new Vector3(), pB = new Vector3(), hit = new Vector3();
  const NARROW_FOV = 5;
  /** the tiles (i from, i to, j from, j to) to look at for a reach R about the eye */
  const span = (e: number, n: number, up: number, R: number, camera: Camera): [number, number, number, number] => {
    let ia = Math.floor((e - R) / TILE), ib = Math.floor((e + R) / TILE), ja = Math.floor((n - R) / TILE), jb = Math.floor((n + R) / TILE);
    if (!barSpan) return [ia, ib, ja, jb];
    ia = Math.max(ia, barSpan[0]); ib = Math.min(ib, barSpan[1]); ja = Math.max(ja, barSpan[2]); jb = Math.min(jb, barSpan[3]);
    const fov = (camera as Camera & { fov?: number }).fov;
    if (fov === undefined || !(fov < NARROW_FOV) || ia > ib || ja > jb) return [ia, ib, ja, jb];
    // the view's ground: each corner's line of sight (two points on it, so a parallel lens's too: the room's is an
    // orthographic matrix, _wyoming-room.ts) met with the lowest and the highest ground, in front of the eye
    const de0 = e - camera.matrixWorld.elements[14], dn0 = n - camera.matrixWorld.elements[12];
    let e0 = Infinity, e1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const cx of [-1, 1])
      for (const cy of [-1, 1]) {
        pA.set(cx, cy, 0.25).unproject(camera);
        pB.set(cx, cy, 0.75).unproject(camera);
        const dy = pB.y - pA.y;
        if (!(Math.abs(dy) > 1e-9)) return [ia, ib, ja, jb];
        for (const g of slabLo) {
          const t = (g - pA.y) / dy;
          hit.copy(pB).sub(pA).multiplyScalar(t).add(pA);
          // (in front of the eye: on the camera's side of its own plane)
          const v = hit.clone().applyMatrix4(camera.matrixWorldInverse);
          if (!(v.z < 0)) return [ia, ib, ja, jb];
          const pe = hit.z + de0, pn = hit.x + dn0;
          if (pe < e0) e0 = pe;
          if (pe > e1) e1 = pe;
          if (pn < n0) n0 = pn;
          if (pn > n1) n1 = pn;
        }
      }
    if (!(e1 >= e0)) return [ia, ib, ja, jb];
    const m = AHEAD + MARGIN + TILE;
    return [Math.max(ia, Math.floor((e0 - m) / TILE)), Math.min(ib, Math.floor((e1 + m) / TILE)), Math.max(ja, Math.floor((n0 - m) / TILE)), Math.min(jb, Math.floor((n1 + m) / TILE))];
  };
  // the tile's least distance from the eye
  const tileDist = (i: number, j: number, e: number, n: number, up: number, top: number): number => {
    const dx = Math.max(0, Math.abs(e - (i + 0.5) * TILE) - TILE / 2), dy = Math.max(0, Math.abs(n - (j + 0.5) * TILE) - TILE / 2);
    return Math.hypot(dx, dy, Math.max(0, up - top));
  };
  const box = [0, 0, 0, 0, 0, 0];

  /** the tiles and sets in reach (and AHEAD more) not yet had, nearest first: asked of the worker, or made here */
  const fetchTiles = (e: number, n: number, up: number, ppr: number, all: boolean, t0: number, camera: Camera): number => {
    const todo: [number, number, number, number[]][] = [];
    const Rall = reach(R_SET[1], ppr) + AHEAD;
    const [ia, ib, ja, jb] = span(e, n, up, Rall, camera);
    for (let i = ia; i <= ib; i++)
      for (let j = ja; j <= jb; j++) {
        const k = key(i, j), t = tiles.get(k);
        if ((t && !t.bar) || asked.has(k)) continue;
        const d = tileDist(i, j, e, n, up, groundAt(S, (i + 0.5) * TILE, (j + 0.5) * TILE) + 1);
        const want = sets.filter((s) => !(t && t.sets[s]) && d <= reach(R_SET[s], ppr, setFade[s]) + AHEAD);
        if (want.length) todo.push([d, i, j, want]);
      }
    todo.sort((a, b) => a[0] - b[0]);
    let made = 0;
    for (const [, i, j, want] of todo) {
      const k = key(i, j);
      if (worker) {
        if (asked.size >= IN_FLIGHT) break;
        asked.set(k, want);
        worker.postMessage({ job: 'tile', i, j, sets: want, generous, pebFade });
        made++;
      } else {
        if (!all && performance.now() - t0 > 3) break;
        let t = tiles.get(k);
        if (!t) tiles.set(k, (t = { i, j, bar: tileHasBar(S, i * TILE, j * TILE), sets: [null, null] }));
        for (const s of want) t.sets[s] = t.bar ? makeSet(S, s, i * TILE, j * TILE, generous, pebFade) : null;
        came++;
        made++;
      }
    }
    return todo.length - made + asked.size;
  };

  return {
    meshes: draws.map((d) => d.mesh),
    update(camera: Camera, all = false): void {
      if (hidden) return;
      const t0 = performance.now();
      const ppr = o.U.pxPerRad.value as number;
      const cam = o.U.camReal.value as Vector3;
      const e = cam.x, n = cam.y, up = cam.z;
      pendingN = fetchTiles(e, n, up, ppr, all, t0, camera);
      // the drawn set, made again when the eye has moved or turned enough, or tiles came in
      const cm = camera.matrixWorld.elements;
      fwd.set(-cm[8], -cm[9], -cm[10]).normalize();
      const moved = Math.hypot(e - last.e, n - last.n, up - last.up);
      const turned = fwd.x * last.fx + fwd.y * last.fy + fwd.z * last.fz;
      if (!(moved > MARGIN / 2) && turned > TURN_COS && Math.abs(ppr - last.ppr) < last.ppr * 0.04 && came === 0) {
        lastMs = performance.now() - t0;
        return;
      }
      came = 0;
      const t1 = performance.now();
      inv.copy(camera.matrixWorld).invert();
      pv.multiplyMatrices(camera.projectionMatrix, inv).multiply(draws[0].mesh.matrixWorld);
      frustum.setFromProjectionMatrix(pv);
      last = { e, n, up, ppr, fx: fwd.x, fy: fwd.y, fz: fwd.z };
      composes++;
      for (const d of draws) d.count = 0;
      pebbles = 0;
      if (watch) watch.now = new Map();
      const lo = fade.lo.value as number;
      const Rd = reach(R_SET[1], ppr) + MARGIN;
      const [ca, cb, da, db] = span(e, n, up, Rd, camera);
      for (let i = ca; i <= cb; i++)
        for (let j = da; j <= db; j++) {
          const t = tiles.get(key(i, j));
          if (!t || !t.bar) continue;
          for (const s of sets) {
            const ts = t.sets[s];
            if (!ts || ts.count === 0) continue;
            const dMin = tileDist(i, j, e, n, up, ts.yHi);
            if (dMin > reach(ts.rMax, ppr, setFade[s]) + MARGIN) continue;
            box[0] = j * TILE - S.n0; box[1] = ts.yLo; box[2] = i * TILE - S.e0;
            box[3] = (j + 1) * TILE - S.n0; box[4] = ts.yHi; box[5] = (i + 1) * TILE - S.e0;
            const inView = boxIn(box, dMin);
            if (inView < 0) continue;
            const D = ts.data;
            for (let k = 0; k < ts.count; k++) {
              const b = k * STRIDE;
              const rM = D[b + 4];
              // (the largest first: once one cannot reach the tile's nearest point, none after it can)
              if ((rM * ppr) / (lo * setFade[s]) + MARGIN < dMin) break;
              const de = D[b + 2] + S.e0 - e, dn = D[b] + S.n0 - n, su = D[b + 1], du = su - up;
              const dist = Math.sqrt(de * de + dn * dn + du * du);
              if ((rM * ppr) / (lo * D[b + 11]) + MARGIN < dist) continue;
              if (inView === 0 && !sphereIn(D[b], su, D[b + 2], rM * 1.3 + MARGIN + WIDEN * dist)) continue;
              const px = (rM * ppr) / Math.max(dist, 0.05);
              const lod = px > lodPx[2] ? 3 : px > lodPx[1] ? 2 : px > lodPx[0] ? 1 : 0;
              draws[lod].put(D, b);
              if (watch) {
                // (o.watch: a stone drawn now with any relief that was not drawn at the last making is a pop)
                const id = D[b + 16] * 1e10 + (D[b + 17] + 50000) * 1e5 + (D[b + 18] + 50000);
                const k2 = D[b + 11], lo2 = lo * k2, hi2 = (fade.hi.value as number) * k2;
                const t = Math.min(1, Math.max(0, (px - lo2) / (hi2 - lo2)));
                if (t * t * (3 - 2 * t) > 0.02 && !watch.was.has(id) && sphereIn(D[b], su, D[b + 2], -rM)) {
                  watch.pops++;
                  if (watch.log.length < 40) watch.log.push([Math.round(dist * 10) / 10, Math.round(px), D[b + 16], composes]);
                }
                const l0 = watch.was.get(id);
                if (l0 !== undefined && l0 !== lod) watch.lodChanges++;
                watch.now.set(id, lod);
              }
              if (s === 0) pebbles++;
            }
          }
        }
      for (const d of draws) d.done(!hidden);
      if (watch) watch.was = watch.now;
      composeMs = performance.now() - t1;
      lastMs = performance.now() - t0;
      worstMs = Math.max(worstMs, lastMs);
    },
    pending: () => pendingN + (shadeWait ? 1 : 0),
    hide(): void {
      hidden = true;
      for (const d of draws) d.mesh.visible = false;
    },
    refresh(): void {
      hidden = false;
      last = { e: NaN, n: NaN, up: NaN, ppr: 0, fx: 0, fy: 0, fz: 0 };
    },
    stats: () => {
      let stones = 0;
      for (const t of tiles.values()) for (const s of t.sets) stones += s ? s.count : 0;
      const r = (x: number): number => Math.round(x * 100) / 100;
      return { stones, tiles: tiles.size, drawn: draws.map((d) => d.count), pebbles, pending: pendingN, ...(watch ? { pops: watch.pops, lodChanges: watch.lodChanges, popLog: watch.log } : {}), triangles: draws.reduce((a, d) => a + d.count * d.tris, 0), lastMs: r(lastMs), worstMs: r(worstMs), composeMs: r(composeMs), composes, worker: !!worker, shadeMs };
    },
    dispose(): void {
      worker?.terminate();
      for (const d of draws) d.dispose();
      mat.dispose();
      shadeOwn?.dispose();
      blank.dispose();
      tiles.clear();
    },
  };
}
