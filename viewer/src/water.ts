// Water: rivers that run, lakes, and a sea with swell and surf. The builder says where it stands, which way it runs, how far
// the shore is and what colour the satellite saw; everything else here is light. One copy of the frame is taken after the
// solid world is drawn: the bed is seen through it, bent, and the far bank is mirrored by marching along it.
import { flat } from './flat';
import * as THREE from 'three/webgpu';
import {
  Break, Discard, Fn, If, Loop, abs, asin, attribute, dFdx, dFdy, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraViewMatrix, clamp, cos, cross, dot, exp, exp2, float, floor, fract,
  interleavedGradientNoise, int, length, log2, max, min, mix, normalize, oneMinus, positionGeometry, positionWorld, pow, reflect, renderGroup, screenCoordinate, screenSize, screenUV, select, sin,
  smoothstep, sqrt, step, texture, uniform, uv, varying, vec2, vec3, vec4, viewportDepthTexture, viewportSharedTexture, atan,
} from './nodes';
import { Source, type WorldDoc } from './load';
import { noiseTexture } from './noise';
import { Current } from './current';
import { Falls, type FallsDoc } from './falls';
import { Weave } from './falls-weave';
import { Springs } from './springs';
import { metres } from './photo';
import type { Sky } from './sky';
import { Squares } from './squares';
import { iceMaterial } from './water-ice';
import { Mirror } from './mirror';
import { oneCopy } from './screen-copy';
import type { Horizon } from './horizon';
import { broadest } from './broad';
import { FarShore, RIPPLE_HEIGHT, laceTile, rippleTile } from './water-waves';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How far the ground at squared distance d2 falls below the origin's level (photocopy/geo.py `drop`). */
const FALL = (1 - 0.13) / (2 * 6371008.8);
/** One over the usual height of the ripple tile, so that 1 is a common crest. */
const CREST = 1 / RIPPLE_HEIGHT;
/** ?copies=all: the picture is copied for each that reads it, and all the water there is counts as one thing to see. For comparing. */
const APART = new URLSearchParams(location.search).get('copies') === 'all', TAKEN = new URLSearchParams(location.search).has('take');
/** ?yonder=off: far water is drawn like near water, and still water like a river. For comparing. */
const ALIKE = new URLSearchParams(location.search).get('yonder') === 'off';
const MW = 512, MH = 160, SWELLS = 6, G = 9.81;

export interface WaterDoc {
  bodies: { name: string | null; kind: string; level: number | null; area: number; back: number[]; takes: number[]; fetch: number; hot?: boolean; /** frozen over, and the share of the ice under snow */ ice?: number }[];
  wind: number;
  position?: string; index?: string; body?: string;
  sea?: { level: number; back: number[]; takes: number[]; fetch: number; toward: number; swell: number; period?: number; surf?: (Surf | null)[] | null; ice?: number };
  /** `sea`: which of the ring's water is the sea's: a map of it, or 1 for all and 0 for none. */
  maps: ({ file: string; n: number; sea?: string | number } | null)[];
  reach: number;
  /** how steeply what stands past the water rises from it, radians, where that is much */
  over?: number;
  falls?: FallsDoc;
}

interface Surf { file: string; n: number; waves: number; fine: number; deep: number }
interface Kind { sea: boolean; back: N; takes: N; fetch: N; runs: N; /** 1 where it is a hot spring, whose floor is bare white silica */ hot?: N; ice?: N; swell?: number;
  /** a lake or a canal, where nothing runs or falls: its shader has no current in it */ still?: boolean;
  /** so far off that a pixel covers a hand's breadth or more: without what is only seen from nearer */ yon?: boolean }

export class Water {
  readonly group = new THREE.Group();
  private readonly mirror = new THREE.RenderTarget(MW, MH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  private readonly painter: THREE.QuadMesh;
  private readonly ripple = rippleTile();
  private readonly lace = laceTile();
  private readonly frame = viewportSharedTexture() as N;
  private readonly depth: N;
  private readonly reversed = uniform(1);
  private readonly wind = uniform(new THREE.Vector2(3, 0)).setGroup(renderGroup);
  private readonly swells = Array.from({ length: SWELLS }, () => ({ k: uniform(new THREE.Vector2()), a: uniform(0), w: 0, p: uniform(0).setGroup(renderGroup) }));
  private readonly centre = uniform(new THREE.Vector2()).setGroup(renderGroup);
  private readonly maps: ({ n: number; px: Uint8Array; cx: number; cz: number; half: number } | null)[] = [];
  private map: Squares | null = null;
  /** which water is the sea's, ring by ring: 1 for all, 0 for none, or null where `own` tells */
  private readonly owns: (number | null)[] = [];
  private own: Squares | null = null;
  private readonly meshes: { mesh: THREE.Mesh; full: THREE.Material; yon: THREE.Material | null; far?: boolean; from?: number; plain: THREE.Material; kind: Kind; box?: THREE.Box3; hidden?: boolean }[] = [];
  /** the sea's grid in parts, from where the eye is */
  private readonly wedges: { of: Water['meshes'][number]; box: THREE.Box3; land: boolean; spots: number[] }[] = [];
  private readonly seen = { view: new THREE.Frustum(), clip: new THREE.Matrix4(), box: new THREE.Box3(), at: new THREE.Vector3() };
  private seaMesh: THREE.Mesh | null = null;
  private falls: Falls | null = null;
  private springs: Springs | null = null;
  /** where water lands from a height, the nearest few: the pool runs outward from there, and heaves, and carries foam */
  private feet: { at: number[]; way: number[]; high: number; wide: number; hard: number; great: boolean }[] = [];
  private current: Current | null = null;
  private painted = { t: -1e9, sun: new THREE.Vector3() };
  private readonly surfs: ({ t: THREE.DataTexture; cx: number; cz: number; half: number; waves: number } | null)[] = [];
  /** what stands round still water, seen in it */
  readonly glass: Mirror;
  private readonly far = new FarShore();
  /** levels to look for near the eye: x, z, height */
  private readonly shores: number[] = [];
  /** the water in pieces of some fifty metres: x, z, height, square metres */
  private readonly pieces: number[] = [];
  /** how much of the picture is filled by water of each height, to the metre, and the height the mirror lies at */
  private readonly tally = new Map<number, { much: number; sum: number }>();
  private lies: number | null = null;
  private mirrored = false;
  /** the share of the picture that water fills, as far as it had to be counted */
  share = 0;
  private readonly beat = uniform(0).setGroup(renderGroup);
  private readonly clock = uniform(0).setGroup(renderGroup);
  /** turns the grain of the reflections from frame to frame, where frames are gathered (temporal.ts) */
  readonly phase = uniform(0).setGroup(renderGroup);
  /** Seconds to hold the water at, for a still; null lets it run. */
  hold: number | null = null;

  /** The near ring's map, for whatever needs to know where water is without a shader. */
  get near0(): { wet(x: number, z: number): boolean; speed(x: number, z: number): number; top(x: number, z: number): number | null } | null {
    const m = this.maps[0];
    if (!m) return null;
    const { n, px } = m;
    if (this.nearest?.px === px) return this.nearest.map; // (a street asks a million times as it opens)
    const at = (x: number, z: number) => {
      const i = Math.floor(((x - m.cx) / m.half * 0.5 + 0.5) * n), j = Math.floor(((z - m.cz) / m.half * 0.5 + 0.5) * n);
      return i < 0 || j < 0 || i >= n || j >= n ? -1 : (j * n + i) * 4;
    };
    const map: NonNullable<Water['near0']> = {
      top: (x, z) => this.top(x, z),
      wet: (x, z) => { const k = at(x, z); return k >= 0 && px[k + 2] > 1; },
      // the edge itself is always slow: what counts is how fast the water runs a few steps out
      speed: (x, z) => {
        let v = 0;
        for (const r of [0, 6, 15]) for (let a = 0; a < 8; a++) { const k = at(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r); if (k >= 0 && px[k + 2]) v = Math.max(v, Math.hypot(px[k] - 128, px[k + 1] - 128) / 31); }
        return v;
      },
    };
    this.nearest = { px, map };
    return map;
  }
  /** Whether the near ring's map has no water anywhere in a square (as `near0.wet` would find at each of its spots). */
  dry(x0: number, z0: number, x1: number, z1: number): boolean {
    const m = this.maps[0];
    if (!m) return true;
    const { n, px } = m, at = (v: number, c: number) => Math.max(0, Math.min(n - 1, Math.floor(((v - c) / m.half * 0.5 + 0.5) * n)));
    for (let j = at(z0, m.cz); j <= at(z1, m.cz); j++) for (let i = at(x0, m.cx); i <= at(x1, m.cx); i++) if (px[(j * n + i) * 4 + 2] > 1) return false;
    return true;
  }
  private nearest: { px: ArrayLike<number>; map: NonNullable<Water['near0']> } | null = null;

  /** tops of rivers and lakes near by, in squares of 16 m: x, y, z */
  private tops: Map<number, number[]> | null = null;
  private mesh: Float32Array | null = null;
  /** x and z of every corner of the broadest lake's triangles, for whoever sails on it */
  broad: Float32Array | null = null;
  /** How high still water stands in the near ring at a spot known to be wet; null where nobody knows. */
  top(x: number, z: number): number | null {
    const sea = (this.doc.water as WaterDoc | undefined)?.sea, cell = (v: number) => Math.floor(v / 16) + 4096;
    if (!this.tops) {
      this.tops = new Map();
      const P = this.mesh, r = this.doc.rings[0];
      if (P) for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - r.cx) < r.half && Math.abs(P[i + 2] - r.cz) < r.half) { const k = cell(P[i]) * 8192 + cell(P[i + 2]), l = this.tops.get(k); if (l) l.push(P[i], P[i + 1], P[i + 2]); else this.tops.set(k, [P[i], P[i + 1], P[i + 2]]); }
    }
    let best = 24 * 24, y: number | null = null;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const l = this.tops.get((cell(x) + i) * 8192 + cell(z) + j);
      if (l) for (let k = 0; k < l.length; k += 3) { const d = (l[k] - x) ** 2 + (l[k + 2] - z) ** 2; if (d < best) { best = d; y = l[k + 1]; } }
    }
    return y ?? (sea && this.owns[0] !== 0 ? sea.level - (x * x + z * z) * FALL : null);
  }
  private readonly wide = new Map<number, number | null>();
  /** The same out in the middle of broad water, whose triangles are too large for `top` to find a corner near by: as high as its nearest corner. */
  private brim(x: number, z: number): number | null {
    const near = this.top(x, z), P = this.mesh, key = Math.floor(x / 16) * 8192 + Math.floor(z / 16);
    if (near !== null || !P) return near;
    let y = this.wide.get(key);
    if (y === undefined) {
      let best = 500 * 500;
      y = null;
      for (let i = 0; i < P.length; i += 3) { const d = (P[i] - x) ** 2 + (P[i + 2] - z) ** 2; if (d < best) { best = d; y = P[i + 1]; } }
      this.wide.set(key, y);
    }
    return y;
  }
  /**
   * How much water stands over a height `y` in the near ring; 0 where it is dry. A river's bed often runs on for a few metres past the
   * edge the map gives the river, to the foot of the wall that holds it: lower than the water next to it, it is under water too.
   */
  deep(x: number, z: number, y: number): number {
    const near = this.near0, over = (u: number, v: number): number => Math.max(0, (this.brim(u, v) ?? y) - y);
    if (!near) return 0;
    if (near.wet(x, z)) return over(x, z);
    let least = Infinity;
    for (const r of [2, 5]) for (let k = 0; k < 8; k++) { const u = x + Math.cos(k * 0.785) * r, v = z + Math.sin(k * 0.785) * r; if (near.wet(u, v)) least = Math.min(least, over(u, v)); }
    return least < Infinity ? least : 0;
  }
  /** A half-float picture read between its pixels; `u` and `v` run 0 to 1. */
  private static read(t: THREE.DataTexture, u: number, v: number, c: number): number {
    const n = t.image.width as number, d = t.image.data as unknown as Uint16Array, H = THREE.DataUtils.fromHalfFloat, x = (u - Math.floor(u)) * n - 0.5, y = (v - Math.floor(v)) * n - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    const at = (p: number, q: number) => H(d[(((q + n) % n) * n + ((p + n) % n)) * 4 + c]);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  }
  /** How high the waves have the sea at a spot in the near ring and a time, against still water, metres: the swells, and the surf coming in
   *  (`surge` below, for one point). The last of each wave on the sand is left out. */
  lift(x: number, z: number, time: number): number {
    const sea = (this.doc.water as WaterDoc | undefined)?.sea, m = this.surfs[0];
    if (!sea) return 0;
    let calm = 1, deep = 60, y = 0, out = 0;
    if (m) { const u = (x - m.cx) / m.half / 2 + 0.5, v = (z - m.cz) / m.half / 2 + 0.5; if (u > 0 && v > 0 && u < 1 && v < 1) { out = Water.read(m.t, u, v, 0) + m.waves; deep = Water.read(m.t, u, v, 1); calm = Water.read(m.t, u, v, 2); } }
    const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
    const t = this.hold ?? time;
    this.swells.forEach((s, i) => { const k = s.k.value; y += Math.sin(k.x * x + k.y * z - ((t * s.w) % (Math.PI * 2))) * s.a.value * (i < 3 ? ease(1, 11, deep) * calm : ease(0.5, 4, deep)); });
    if (!m) return y;
    const N = noiseTexture(), d = Math.max(deep, 0), beat = (t / (sea.period ?? 10)) % 1024 - out + (Water.read(N, x / 83, z / 83, 0) - 0.5) * 0.13 * (1 - ease(2, 9, d)), id = Math.floor(beat + 0.5), u = beat - id, luck = Math.sin(id * 12.9898) * 437.585;
    const size = ((luck - Math.floor(luck)) * 0.5 + 0.55) * (Water.read(N, x / 230 + id * 0.377, z / 230 + id * 0.219, 0) * 1.1 + 0.42), big = size * calm * sea.swell * 0.8 * Math.min(1.7, Math.max(0.92, (12 / Math.max(d, 0.6)) ** 0.25)), room = (d + 0.06) * 0.78, near = big / room, lean = ease(0.3, 1.05, near);
    const H = Math.min(big, room * mix(1, 0.72, ease(0.95, 1.3, near))), ahead = mix(0.27, 0.026, lean), behind = mix(0.27, 0.13, lean), q = u / (u < 0 ? ahead : behind);
    return y + (Math.exp(q * q * -0.75) - (ahead + behind) * 1.02) * H * ease(0, 0.25, d);
  }

  private constructor(private readonly doc: WorldDoc, private readonly sky: Sky, private readonly renderer: THREE.WebGPURenderer) {
    // the sky as the water sees it: round the horizon across, up from it as the square root, so the low sky is sharp
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => {
      const a = uv().x.mul(Math.PI * 2), e = uv().y.mul(uv().y).mul(Math.PI / 2);
      const d = vec3(cos(a).mul(cos(e)), max(sin(e), 0.0015), sin(a).mul(cos(e))).toVar(), all = sky.whole(d).toVar(), Y = vec3(0.2126, 0.7152, 0.0722);
      // Thin cloud between the eye and the sun is many times as bright as the blue beside it, far past what a photo or a screen can hold, and there
      // the sky as it is drawn has leveled off. On water, which gives back a part of it, the whole of it counts: it is what turns a river to silver.
      const cloud = smoothstep(1.15, 2.4, dot(all, Y).div(dot(sky.clear(d), Y).max(1e-6))), toward = smoothstep(0.84, 0.97, dot(d, sky.sunDir)).mul(smoothstep(0, 0.15, sky.sunDir.y));
      return vec4(min(all.mul(cloud.mul(toward).mul(2).add(1)), vec3(60)), 1);
    })();
    m.depthTest = m.depthWrite = false;
    this.painter = new THREE.QuadMesh(m);
    this.glass = new Mirror(renderer, this.far.tops);
    this.mirror.texture.wrapS = THREE.RepeatWrapping;
    this.reversed.value = renderer.reversedDepthBuffer ? 1 : 0;
    // the copy must be of the frame's own kind of depth
    this.depth = viewportDepthTexture(screenUV, null, new THREE.DepthTexture(1, 1, renderer.reversedDepthBuffer ? THREE.FloatType : THREE.UnsignedIntType));
    if (!APART) oneCopy(renderer, this.frame, this.depth);
  }

  static async load(src: Source, doc: WorldDoc, sky: Sky, renderer: THREE.WebGPURenderer): Promise<Water> {
    const w = new Water(doc, sky, renderer), d = doc.water as WaterDoc | undefined;
    if (doc.springs) { w.springs = new Springs(doc.springs, sky, (at) => w.away(at), await Weave.load(new Source(''))); w.group.add(w.springs.group); }
    if (!d?.maps) return w;
    w.glass.over = d.over ?? w.glass.over;
    const maps = await Promise.all(d.maps.map(async (m) => {
      if (!m) return null;
      const p = new Uint8Array(await src.bin(m.file)), k = m.n * m.n, out = new Uint8Array(k * 4);
      for (let i = 0; i < k; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = p[c * k + i];
      return { n: m.n, px: out };
    }));
    doc.rings.forEach((r, i) => w.maps.push(maps[i] ? { ...maps[i]!, cx: r.cx, cz: r.cz, half: r.half } : null));
    if (maps.some(Boolean)) w.map = new Squares(maps, 4);
    const own = await Promise.all(d.maps.map(async (m) => (typeof m?.sea === 'string' ? { n: m.n, px: new Uint8Array(await src.bin(m.sea)) } : null)));
    w.owns.push(...d.maps.map((m) => (typeof m?.sea === 'string' ? null : m?.sea ?? 1)));
    if (own.some(Boolean)) w.own = new Squares(own, 1);
    if (d.bodies.some((b) => b.level === null && b.ice === undefined)) w.current = await Current.load(new Source(''));
    if (d.position && d.index && d.body && d.bodies.length) {
      const [p, i, b] = await Promise.all([src.bin(d.position), src.bin(d.index), src.bin(d.body)]);
      w.feet = [...(d.falls?.each ?? [])].sort((q, r) => Math.hypot(q.foot[0], q.foot[2]) - Math.hypot(r.foot[0], r.foot[2])).filter((f, i) => i < 3 || (i < 14 && f.heart !== undefined)).map((f) => ({ at: f.foot, way: f.way, great: f.heart !== undefined, high: f.high, wide: f.wide, hard: Math.min(1, 0.3 + f.high / 45) * Math.min(1, f.flow ?? 1) }));
      const P = (w.mesh = new Float32Array(p)), who = new Uint8Array(b), n = P.length / 3, back = new Float32Array(n * 4), takes = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        const q = d.bodies[who[v]];
        back.set([...q.back, q.ice ?? q.fetch], v * 4);
        takes.set([...q.takes, q.hot ? -1 : q.level === null ? 1 : 0], v * 4);
      }
      for (let v = 0, k = Math.max(1, Math.floor(n / 1500)); v < n; v += k) if (d.bodies[who[v]].area > 4000) w.shores.push(P[v * 3], P[v * 3 + 2], P[v * 3 + 1]);
      w.cut(P, new Uint32Array(i), (v) => d.bodies[who[v]].area > 4000);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P, 3));
      g.setAttribute('back', new THREE.BufferAttribute(back, 4));
      g.setAttribute('takes', new THREE.BufferAttribute(takes, 4));
      // what is frozen is drawn apart from what still moves
      const all = new Uint32Array(i), solid = (k: number) => d.bodies[who[all[k]]].ice !== undefined;
      const wide = broadest(doc);
      if (wide >= 0) w.broad = Float32Array.from(all.filter((_, k) => who[all[k - (k % 3)]] === wide).reduce((o: number[], v) => (o.push(P[v * 3], P[v * 3 + 2]), o), []));
      const calm = w.calm(d, P, who), some = (ice: boolean, still: boolean) => { const o: number[] = []; for (let k = 0; k < all.length; k += 3) if (solid(k) === ice && (ice || calm[who[all[k]]] === still)) o.push(all[k], all[k + 1], all[k + 2]); return new THREE.BufferAttribute(new Uint32Array(o), 1); };
      const A = varying(attribute('back', 'vec4')) as N, B = varying(attribute('takes', 'vec4')) as N;
      const scalds = d.bodies.some((q) => q.hot);
      for (const [ice, still] of [[false, false], [false, true], [true, false]]) {
        const idx = some(ice, still);
        if (!idx.count) continue;
        const part = new THREE.BufferGeometry();
        for (const [n, a] of Object.entries(g.attributes)) part.setAttribute(n, a);
        part.setIndex(idx);
        w.lay(part, { sea: false, back: A.xyz, takes: B.xyz, fetch: A.w, runs: still ? float(0) : max(B.w, 0), hot: scalds ? max(B.w.negate(), 0) : undefined, ice: ice ? A.w : undefined, still });
      }
    }
    if (d.sea) {
      w.swell(d.sea, d.wind);
      w.cutSea(d.sea.level, own);
      const parts = await Promise.all((d.sea.surf ?? []).map((m) => (m ? src.bin(m.file) : null)));
      (d.sea.surf ?? []).forEach((m, i) => w.surfs.push(m ? { t: swellMap(new Uint8Array(parts[i]!), m), waves: m.waves, cx: doc.rings[i].cx, cz: doc.rings[i].cz, half: doc.rings[i].half } : null));
      w.seaMesh = w.sea(disc(), { sea: true, back: uniform(new THREE.Vector3(...d.sea.back)), takes: uniform(new THREE.Vector3(...d.sea.takes)), fetch: uniform(Math.min(d.sea.fetch, 200)), runs: float(0), swell: d.sea.swell, ice: d.sea.ice === undefined ? undefined : float(d.sea.ice) });
    }
    if (d.falls) { w.falls = await Falls.load(src, d.falls, sky, (at) => w.away(at)); w.group.add(w.falls.group); }
    w.blow(d.wind);
    // the far land's image can come after the world has opened
    void Promise.all(doc.rings.slice(1, 3).map(async (r) => ({ r, h: await src.heights(r.height), c: await src.bitmap(r.colour) }))).then((q) => { for (const { r, h, c } of q) w.far.add(h, c, r); }).catch(() => undefined);
    return w;
  }

  /** Which bodies of water neither run nor have a fall come down near them. */
  private calm(d: WaterDoc, P: Float32Array, who: Uint8Array): boolean[] {
    const near = d.bodies.map(() => [1e9, 1e9, -1e9, -1e9]);
    for (let v = 0; v < who.length; v++) { const q = near[who[v]], x = P[v * 3], z = P[v * 3 + 2]; q[0] = Math.min(q[0], x); q[1] = Math.min(q[1], z); q[2] = Math.max(q[2], x); q[3] = Math.max(q[3], z); }
    return d.bodies.map((b, i) => !ALIKE && b.level !== null && !this.struck(near[i][0], near[i][1], near[i][2], near[i][3]));
  }
  /** Does a fall land so near that its waves and its foam come here? */
  private struck(x0: number, z0: number, x1: number, z1: number): boolean {
    return this.feet.some((f) => Math.hypot(Math.max(x0 - f.at[0], 0, f.at[0] - x1), Math.max(z0 - f.at[2], 0, f.at[2] - z1)) < f.wide / 2 + (f.great ? 6 * f.high : 150));
  }

  /** In parts, each some quarter as wide as it is far: with none of them in view, the picture need not be copied for any. */
  private lay(g: THREE.BufferGeometry, k: Kind): void {
    if (APART || TAKEN) { this.add(g, k); return; }
    const P = g.getAttribute('position').array as Float32Array, I = g.index!.array as Uint32Array, parts = new Map<string, number[]>();
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], x = (P[a] + P[b] + P[c]) / 3, z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3, l = Math.max(0, Math.floor(Math.log2(Math.hypot(x, z) / 250))), wide = 125 * 2 ** l;
      const key = `${l},${Math.floor(x / wide)},${Math.floor(z / wide)}`, q = parts.get(key);
      if (q) q.push(I[t], I[t + 1], I[t + 2]); else parts.set(key, [I[t], I[t + 1], I[t + 2]]);
    }
    let one: THREE.Mesh | null = null;
    for (const idx of parts.values()) {
      const q = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
      q.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
      for (const i of idx) box.expandByPoint(v.fromArray(P, i * 3));
      q.boundingBox = box.expandByScalar(2);
      q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      if (!one) { one = this.add(q, k); Object.assign(this.meshes[this.meshes.length - 1], { box }); this.reach(this.meshes[this.meshes.length - 1]); continue; }
      const mesh = new THREE.Mesh(q, one.material);
      mesh.renderOrder = one.renderOrder;
      mesh.receiveShadow = one.receiveShadow;
      this.meshes.push({ ...this.meshes[this.meshes.length - 1], mesh, box });
      this.reach(this.meshes[this.meshes.length - 1]);
      this.group.add(mesh);
    }
  }

  /** Where a fall lands the water is never drawn as far off. */
  private reach(m: Water['meshes'][number]): void { m.from = this.struck(m.box!.min.x, m.box!.min.z, m.box!.max.x, m.box!.max.z) ? -1 : undefined; }

  /** The sea goes with the eye, all round and to the horizon: in sixteen wedges and four stretches, so that what is not in view is not drawn. */
  private sea(g: THREE.BufferGeometry, k: Kind): THREE.Mesh {
    const all = this.add(g, k);
    if (APART || TAKEN) return all;
    const whole = this.meshes.pop()!, P = g.getAttribute('position').array as Float32Array, I = g.index!.array as Uint32Array, parts = new Map<number, number[]>(), v = new THREE.Vector3();
    this.group.remove(all);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], x = P[a] + P[b] + P[c], z = P[a + 2] + P[b + 2] + P[c + 2], d = Math.hypot(x, z) / 3, far = d < 45 ? 0 : d < 200 ? 1 : d < 900 ? 2 : 3;
      const key = far ? far * 16 + Math.floor((Math.atan2(z, x) / (Math.PI * 2) + 1) * 16) % 16 : 0, q = parts.get(key);
      if (q) q.push(I[t], I[t + 1], I[t + 2]); else parts.set(key, [I[t], I[t + 1], I[t + 2]]);
    }
    const lvl = (this.doc.water as WaterDoc).sea!.level;
    g.computeBoundingSphere(); // (three.js asks each piece for one before it sorts them, and went over all 73,000 corners of the sea for each of the fifty)
    for (const [key, idx] of parts) {
      const q = new THREE.BufferGeometry(), box = new THREE.Box3();
      q.boundingSphere = g.boundingSphere;
      for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
      q.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
      for (const i of idx) box.expandByPoint(v.fromArray(P, i * 3));
      // as high as a breaker, and as low as the earth falls away
      const out = Math.max(...[box.min, box.max].map((e) => Math.hypot(e.x, e.z)));
      box.max.y = lvl + 9;
      box.min.y = lvl - 9 - out * out * FALL * 4;
      const mesh = new THREE.Mesh(q, all.material), of = { ...whole, mesh, from: [0, 45, 200, 900][key >> 4] };
      mesh.renderOrder = all.renderOrder;
      mesh.receiveShadow = all.receiveShadow;
      mesh.frustumCulled = false;
      this.meshes.push(of);
      // spots all over it, three to five metres apart, to ask whether it lies under dry land: the middle one, which is round, all the way round
      const spots: number[] = [], n = key ? 1 : 16, end = key ? out : box.max.x, a0 = ((key % 16) + 0.5) * (Math.PI / 8);
      if (out < 230) for (let r = n > 1 ? 0 : 43; r < end + 3; r += n > 1 ? 3 : 5) for (let a = 0, m = Math.ceil((r * Math.PI * 2 * (n / 16)) / (n > 1 ? 3 : 5)) + 2; a < m; a++) {
        const w = a0 + ((a / (m - 1)) * 2 - 1) * (Math.PI * (n / 16) + 2 / Math.max(r, 2));
        spots.push(Math.cos(w) * r, Math.sin(w) * r);
      }
      this.wedges.push({ of, box, land: false, spots });
      this.group.add(mesh);
    }
    return this.meshes[this.meshes.length - 1].mesh;
  }

  /** Leave out the parts that the land hides. */
  behind(land: Horizon, height: (x: number, z: number) => number): void {
    // four times the open sea's swell and a step more: no breaker reaches there
    const sea = (this.doc.water as WaterDoc | undefined)?.sea, dry = sea ? sea.level + 1.5 + 4 * sea.swell : 0, e = land.eye;
    for (const w of this.wedges) {
      const { min, max } = w.box, s = w.spots;
      w.land = land.hides(min.x + e.x, min.z + e.z, max.x + e.x, max.z + e.z, max.y);
      if (w.land || !s.length) continue;
      w.land = true;
      for (let i = 0; i < s.length && w.land; i += 2) w.land = height(s[i] + e.x, s[i + 1] + e.z) > dry;
    }
    for (const m of this.meshes) if (m.box) m.hidden = land.hides(m.box.min.x, m.box.min.z, m.box.max.x, m.box.max.z, m.box.max.y);
  }

  private add(g: THREE.BufferGeometry, k: Kind): THREE.Mesh {
    const full = k.ice ? this.ice(k) : this.material(k), yon = k.ice || ALIKE || APART || TAKEN ? null : this.material({ ...k, yon: true }), plain = new THREE.MeshBasicNodeMaterial();
    if (k.sea) plain.positionNode = this.seaAt(false).at;
    plain.colorNode = vec4(k.back, 1);
    const cut = this.near(positionWorld.xz);
    const mine = this.mine(positionWorld.xz, k.sea);
    plain.maskNode = mine ? cut.b.greaterThan(0.002).and(mine) : cut.b.greaterThan(0.002);
    const mesh = new THREE.Mesh(g, full);
    mesh.frustumCulled = !k.sea;
    mesh.renderOrder = k.ice ? 0 : 5;
    mesh.receiveShadow = !!k.ice;
    this.meshes.push({ mesh, full, yon, plain, kind: k });
    this.group.add(mesh);
    return mesh;
  }

  private ice(k: Kind): THREE.Material {
    const v = this.sky.wind.value as THREE.Vector2, m = iceMaterial((xz) => this.near(xz).b, k.ice, Math.atan2(v.y, v.x)) as THREE.MeshStandardNodeMaterial;
    if (k.sea) m.positionNode = this.seaAt(false).at;
    return m;
  }

  /** The wind over it, metres a second, the way it blows at the hour. */
  blow(speed: number): void {
    const v = this.sky.wind.value, l = Math.hypot(v.x, v.y) || 1;
    this.wind.value.set((v.x / l) * speed, (v.y / l) * speed);
  }

  /** The long waves: a swell from the open side, and the wind's own longest. Wave numbers follow deep water's law. */
  private swell(s: NonNullable<WaterDoc['sea']>, U: number): void {
    const wind = Math.atan2(this.sky.wind.value.y, this.sky.wind.value.x), from = ((s.toward - 90) * Math.PI) / 180;
    const F = Math.max(1, s.fetch) * 1000, wp = Math.max(22 * (G / U) * ((G * F) / U ** 2) ** -0.33, (0.855 * G) / U), windH = Math.min(0.0016 * Math.sqrt(F / G) * U, 0.21 * U * U / G);
    const w0 = (2 * Math.PI) / (s.period ?? 10);
    // the first of them is the one that comes ashore: `surge` has it, bent by the bed
    const set: [number, number, number][] = [ // height share, frequency, direction
      [s.swell * 0.36, w0 * 1.17, from + 0.16], [s.swell * 0.30, w0 * 0.87, from - 0.13], [s.swell * 0.22, w0 * 1.5, from - 0.3],
      [windH * 0.6, wp, wind], [windH * 0.45, wp * 1.22, wind + 0.42], [windH * 0.4, wp * 1.45, wind - 0.38],
    ];
    set.forEach(([H, w, a], i) => {
      const q = this.swells[i], k = (w * w) / G;
      q.k.value.set(Math.cos(a) * k, Math.sin(a) * k);
      q.a.value = Math.min(H / 2, 0.16 / k);
      q.w = w;
    });
  }

  // ---------------------------------------------------------------------------------------------- where

  /** Whether the water at xz is this sheet's to draw. The sea's runs on under every river and lake near a coast, and where two
   *  are drawn over each other the later one finds the earlier in the depth it reads, and shows the bare bed. Null where there is nothing to share. */
  private mine(xz: N, sea: boolean): N | null {
    if (!this.doc.water || !(this.doc.water as WaterDoc).sea || this.owns.every((o) => o === 1)) return null;
    return Fn(() => {
      const out = float(sea ? 1 : 0).toVar(), found = float(0).toVar();
      this.owns.forEach((o, i) => {
        const r = this.doc.rings[i], uvm = xz.sub(vec2(r.cx - r.half, r.cz - r.half)).div(r.half * 2);
        const inside = step(max(abs(uvm.x.sub(0.5)), abs(uvm.y.sub(0.5))), 0.5 - 1.5 / r.classes.n);
        If(found.lessThan(0.5).and(inside.greaterThan(0.5)), () => {
          found.assign(1);
          if (o !== null) { if (this.maps[i] && i < 3) out.assign(o); } else out.assign(this.own!.read(i, uvm));
        });
      });
      return sea ? out.greaterThanEqual(0.5) : out.lessThan(0.5);
    })() as N;
  }

  /** The builder's map at xz: flow (r, g), root of the way in from the shore (b), rapids (a). Nothing where no water is near. */
  private near(xz: N): N {
    return Fn(() => {
      const out = vec4(0.502, 0.502, 0, 0).toVar(), found = float(0).toVar();
      this.maps.forEach((m, i) => {
        const r = this.doc.rings[i], uvm = xz.sub(vec2(r.cx - r.half, r.cz - r.half)).div(r.half * 2);
        const inside = step(max(abs(uvm.x.sub(0.5)), abs(uvm.y.sub(0.5))), 0.5 - 1.5 / r.classes.n);
        If(found.lessThan(0.5).and(inside.greaterThan(0.5)), () => {
          found.assign(1);
          if (m) out.assign(this.map!.read(i, uvm));
        });
      });
      return out;
    })();
  }

  /** The sea's surface under a vertex of the disc, and its slope there. */
  private seaAt(waves: boolean): { at: N } {
    const lvl = this.doc.water && (this.doc.water as WaterDoc).sea ? (this.doc.water as WaterDoc).sea!.level : 0;
    const at = Fn(() => {
      const p = positionGeometry.xz.add(this.centre).toVar(), y = uniform(lvl).sub(dot(p, p).mul(FALL)).toVar(), move = vec2(0).toVar();
      if (waves) {
        const far = length(positionGeometry.xz).toVar(), m = this.swellAt(p).toVar(), calm = smoothstep(1, 11, m.y).mul(m.z).toVar();
        this.swells.forEach((s, i) => {
          const k = length(s.k), ph = dot(s.k, p).sub(s.p), a = s.a.mul(i < 3 ? calm : smoothstep(0.5, 4, m.y)).mul(oneMinus(smoothstep(1.2, 5, far.mul(k).mul(0.035)))).toVar();
          y.addAssign(sin(ph).mul(a));
          move.addAssign(s.k.div(max(k, 1e-5)).mul(cos(ph)).mul(a).mul(0.8));
        });
        const b = this.surge(p, m, far.mul(0.05)).toVar();
        y.addAssign(b.x.mul(oneMinus(smoothstep(500, 1300, far))));
        y.addAssign(this.sheet(p, m, far).z);
      }
      return vec3(p.x.add(move.x), y, p.y.add(move.y));
    })();
    return { at };
  }

  private shore(b: N): N {
    return b.mul(b).mul((this.doc.water as WaterDoc).reach);
  }

  /** at most so many rays look into the mirror for each pixel */
  readonly rays = uniform(3, 'int');

  /** The swell at p: x how many waves out in time (each crest passes when the beat reaches it), y depth, z how much of the open sea's swell gets here, w 1 sand to 0 rock. */
  private swellAt(p: N): N {
    const d = (this.doc.water as WaterDoc).sea!, w0 = (2 * Math.PI) / (d.period ?? 10), from = ((d.toward - 90) * Math.PI) / 180, k = (w0 * w0) / G / (2 * Math.PI);
    return Fn(() => {
      const open = dot(p, uniform(new THREE.Vector2(Math.cos(from) * k, Math.sin(from) * k)) as N);
      const out = vec4(open, 60, 1, 0).toVar(), found = float(0).toVar();
      if (!this.surfs.length) { // a rough draft, or a world built before the swell was: how long a wave takes from here to the shore over a bed that falls as below.
        // (counted closer than they can run, the waves' fronts are thinner than the sea's grid, which cuts them into saw teeth)
        const s = this.shore(this.near(p).b).toVar();
        out.assign(vec4(pow(s.add(1), 0.64).sub(1).div(uniform(-1.18 * (d.period ?? 10))), pow(s, 0.72).mul(0.35).sub(0.05), 1, 0.5));
      }
      for (const m of this.surfs) {
        if (!m) continue;
        const u = p.sub(vec2(m.cx - m.half, m.cz - m.half)).div(m.half * 2);
        If(found.lessThan(0.5).and(max(abs(u.x.sub(0.5)), abs(u.y.sub(0.5))).lessThan(0.5 - 1.5 / m.t.image.width)), () => {
          found.assign(1);
          out.assign(texture(m.t, u).level(0));
          out.x.addAssign(m.waves);
        });
      }
      return out;
    })();
  }

  /** How big the wave numbered `id` is here, against the usual: they come in sets, and no crest is even along its length. */
  private size(p: N, id: N): N {
    const n = texture(noiseTexture(), p.div(230).add(vec2(id.mul(0.377), id.mul(0.219)))).level(0).r;
    return fract(sin(id.mul(12.9898)).mul(437.585)).mul(0.5).add(0.55).mul(n.mul(1.1).add(0.42));
  }

  /** The swell coming in. x how high it stands, y how white, z rise a beat, w how nearly it breaks. `blur` is what a pixel or a triangle spans, metres.
   *  It grows as the bed comes up (Green's law), leans forward, breaks where it is higher than 0.78 of the depth, and goes on as a bore. */
  private surge(p: N, m: N, blur: N): N {
    const d = (this.doc.water as WaterDoc).sea!, T = uniform(d.period ?? 10) as N, H0 = uniform(d.swell) as N;
    return Fn(() => {
      const deep = max(m.y, 0).toVar(), t = this.beat.sub(m.x).add(texture(noiseTexture(), p.div(83)).level(0).r.sub(0.5).mul(0.13).mul(oneMinus(smoothstep(2, 9, deep)))).toVar(), id = floor(t.add(0.5)).toVar(), u = t.sub(id).toVar(); // u: 0 at the crest, less before it comes
      const big = this.size(p, id).mul(m.z).mul(H0).mul(pow(float(12).div(max(deep, 0.6)), 0.25).clamp(0.92, 1.7)).toVar(), room = deep.add(0.06).mul(0.78).toVar();
      const near = big.div(room).toVar(), lean = smoothstep(0.3, 1.05, near).toVar(), broke = smoothstep(0.95, 1.3, near).toVar();
      const H = min(big, room.mul(mix(float(1), float(0.72), broke))).toVar(), span = blur.div(sqrt(deep.add(0.4).min(16).mul(G)).mul(T)).toVar();
      const ahead = mix(float(0.27), float(0.026), lean).max(span), behind = mix(float(0.27), float(0.13), lean).max(span);
      const hump = (q: N) => { const w = select(q.lessThan(0), ahead, behind), z = q.div(w); return exp(z.mul(z).mul(-0.75)); };
      const flat = ahead.add(behind).mul(1.02), h = hump(u).toVar(), rise = hump(u.add(0.004)).sub(hump(u.sub(0.004))).div(0.008);
      const fade = smoothstep(0, 0.25, deep);
      // white on the falling face, then left behind to thin out
      const after = max(u, 0).mul(T), roller = smoothstep(ahead.mul(-1.5), ahead.mul(-0.5), u).mul(exp(after.mul(-0.55)));
      const old = u.add(1).mul(T).mul(-0.185).exp().mul(0.52); // the wave before's
      const white = broke.mul(max(roller.mul(1.25), max(exp(after.mul(-0.27)).mul(0.92).mul(step(0, u)), old))).add(smoothstep(0.8, 1, near).mul(smoothstep(0.93, 1, h)).mul(0.5));
      return vec4(h.sub(flat).mul(H).mul(fade), white.mul(smoothstep(0, 0.12, big)), rise.mul(H).mul(fade), near);
    })();
  }

  /** The last of each wave, up the sand and back. x how thick the water is over the ground, y how white, z what it adds to the surface's height, w how wet the sand is where it has gone. */
  private sheet(p: N, m: N, dist: N): N {
    const d = (this.doc.water as WaterDoc).sea!, R = uniform(Math.min(1.15, 0.05 + d.swell * 0.62)) as N, tall = uniform(d.swell) as N;
    return Fn(() => {
      const out = vec4(1, 0, 0, 0).toVar();
      If(m.y.lessThan(2.2).or(m.w.lessThan(0.5).and(m.y.lessThan(9))), () => {
        const g = m.y.negate().toVar(), t = this.beat.sub(m.x).toVar(), id = floor(t).toVar(), f = t.sub(id).toVar(), q = min(f.div(0.9), 1).toVar();
        const fine = texture(noiseTexture(), p.div(31).add(id.mul(0.13))).level(0).r.sub(0.5).mul(0.34).add(texture(noiseTexture(), p.div(7.3).sub(id.mul(0.21))).level(0).r.sub(0.5).mul(0.07)).toVar();
        const up = (i: N) => { const h = this.size(p, i).add(0.25).mul(m.z).mul(m.w.mul(0.75).add(0.25)).mul(R).mul(fine.add(1)); return h.div(h.mul(0.2).add(1)); }; // where that wave got to
        const Z = up(id).toVar(), z = Z.mul(q.mul(oneMinus(q)).mul(4)).toVar(), thick = max(z.sub(g), 0).toVar();
        const wash = z.mul(exp(min(g, 0).mul(1.7))), onto = smoothstep(-0.12, 0.3, g);
        const film = thick.mul(mix(float(1), float(0.42), onto)).toVar();
        // sand the water has left: from this wave if it has turned, and from the one before
        const line = max(select(q.greaterThan(0.5), Z, z), up(id.sub(1)).sub(f.mul(0.1))), wet = smoothstep(0, 0.09, line.sub(g)).mul(smoothstep(-0.05, 0.01, g)).mul(m.w);
        // the skin lies on the sand all the way up, or its triangles would show where it ends; a pixel with nothing on it shows the sand
        // (but not up a wall: there its corners stood metres high before the rock, as white cones)
        const up_ = min(g, mix(float(0.25), float(R).mul(2), m.w));
        const lift = select(g.lessThan(-0.02), wash, up_.add(film).add(0.01)).add(select(g.greaterThan(-0.02), dist.mul(0.0011), 0));
        const rush = oneMinus(smoothstep(0.35, 0.62, q)), edge = oneMinus(smoothstep(0.02, 0.13, thick)).mul(smoothstep(0.0, 0.012, thick));
        const lace = edge.mul(rush.mul(0.55).add(0.3)).add(rush.mul(0.22)).add(oneMinus(q).mul(0.3)).mul(smoothstep(0.05, 0.28, Z)); // (in shelter the water only laps, and leaves no white)
        // On rock it does not run up; it breaks against the foot and washes back, white for some metres out and torn. How far off the rock stands is what counts: before a sheer wall the
        // depth jumps from metres of water to metres of stone within a step, and foam told by the depth was a hard white line there.
        const splash = float(0).toVar();
        If(m.w.lessThan(0.75), () => {
          const off = select(g.greaterThan(0), 0, 9).toVar(), step_ = 5;
          for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const y = this.swellAt(p.add(vec2(i * step_, j * step_))).y.max(-1.5).toVar(); off.assign(select(y.lessThan(0), min(off, m.y.div(m.y.sub(y).max(0.05)).clamp(0, 1).mul(step_)), off)); }
          const high = this.size(p, id).mul(m.z).mul(tall).toVar(), reach = high.min(2.5).mul(2.4).add(1.5), torn = texture(noiseTexture(), p.div(19).add(id.mul(0.17))).level(0).r.add(0.5).mul(texture(noiseTexture(), p.div(5.3).sub(id.mul(0.11))).level(0).g.add(0.5));
          splash.assign(oneMinus(m.w).mul(exp(off.div(reach).mul(-1.1))).mul(exp(f.mul(-3.5)).mul(0.75).add(0.32)).mul(smoothstep(0.02, 0.4, high)).mul(torn).min(mix(float(0.5), float(0.95), smoothstep(0.3, 1.6, high))).mul(oneMinus(smoothstep(0.05, 0.3, g)))); // (only a heavy sea leaves it white all over; behind a mole or in a basin the swell only lifts and wets the rock)
        });
        out.assign(vec4(select(g.greaterThan(-0.05), film, 1), max(lace.mul(m.w).mul(smoothstep(-0.5, -0.1, g)), splash), lift, wet));
      });
      return out;
    })();
  }

  // ---------------------------------------------------------------------------------------------- light

  /** The sky toward d, blurred as a rough surface blurs it. */
  private skyIn(d: N, rough: N): N {
    const u = atan(d.z, d.x).div(Math.PI * 2), v = sqrt(clamp(d.y, 0, 1).asin().div(Math.PI / 2));
    const land = texture(this.far.texture, vec2(fract(u.add(1)), clamp(v, 0.008, 0.99))).level(rough.mul(4)).toVar();
    return texture(this.mirror.texture, vec2(fract(u.add(1)), clamp(v, 0.01, 0.99)).flipY()).level(rough.mul(5)).rgb.mul(oneMinus(land.a)).add(land.rgb);
  }

  /** What the whole sky sends down, clouds and all, as one even sky would: from the mirror's smallest pictures, their upper half, which gives six sevenths of it. (Told by the blue
   *  overhead alone, the darkest part of a clear sky, water had half of what the land beside it got: a glacier's river lay darker than its lawns.) */
  private skyOver(): N {
    const part = (u: number) => texture(this.mirror.texture, vec2(u, 0.75).flipY()).level(6).rgb; // (eight by two)
    return varying(part(0.125).add(part(0.375)).add(part(0.625)).add(part(0.875)).div(4)); // (the same for a whole sheet: asked at its corners)
  }

  /** The sky as a face mirrors it whose slopes spread by sigma: seen low, that smears it far more up and down than across. But across too: the slopes
   *  that lean sideways turn the ray by twice the sine of how steeply one looks, and longer waves, each leaning its own way, shake the rest. Without
   *  that the side of a cloud lay on the sea as an upright line, gray to its left and blue to its right. */
  private skyOff(d: N, sigma: N, least = 0): N {
    const u = fract(atan(d.z, d.x).div(Math.PI * 2).add(1)).toVar(), e = asin(clamp(d.y, 0, 1)).toVar(), by = sigma.mul(1.4).toVar();
    const across = smoothstep(0.02, 0.09, sigma).mul(max(sigma.mul(clamp(d.y, 0, 0.6).mul(1.4).add(0.5)), least)).toVar(), soft = log2(max(by.mul(MW / Math.PI / 4), across.mul(MW / Math.PI / 1.6)).add(1)).toVar();
    const land = texture(this.far.texture, vec2(u, clamp(sqrt(e.div(Math.PI / 2)), 0.008, 0.99))).level(clamp(sigma.mul(2.4), 0, 0.8).mul(4)).toVar();
    const tap = (up: number, aside: number) => texture(this.mirror.texture, vec2(fract(u.add(across.mul(aside / Math.PI / 2)).add(1)), clamp(sqrt(abs(e.add(by.mul(up))).div(Math.PI / 2)), 0.01, 0.99)).flipY()).level(soft).rgb;
    return tap(-0.8, 1.1).mul(0.28).add(tap(0, -0.2).mul(0.42)).add(tap(1, -0.9).mul(0.3)).mul(oneMinus(land.a)).add(land.rgb);
  }

  /** Is there far land about as high as d looks, or a little under? */
  private landAt(d: N, less = 0.07): N {
    return texture(this.far.texture, vec2(fract(atan(d.z, d.x).div(Math.PI * 2).add(1)), sqrt(max(d.y.sub(less), 0).div(Math.PI / 2)).max(0.008))).level(0).a;
  }

  private viewZ(at: N): N {
    return metres(this.depth.sample(at).r, cameraNear, cameraFar, this.reversed);
  }

  /** The same for any camera, one whose near plane is the water's too (mirror.ts). */
  private away(at: N): N {
    const d = this.depth.sample(at).r.toVar(), I = cameraProjectionMatrixInverse, gl = !!(this.renderer.backend as unknown as { isWebGLBackend?: boolean }).isWebGLBackend && !this.renderer.reversedDepthBuffer;
    const none = this.renderer.reversedDepthBuffer ? d.lessThanEqual(1e-7) : d.greaterThanEqual(1 - 1e-7);
    const v = I.mul(vec4(at.x.mul(2).sub(1), oneMinus(at.y.mul(2)), gl ? d.mul(2).sub(1) : d, 1)).toVar();
    return none.select(float(1e9), v.z.negate().div(v.w));
  }

  /** March from p (view space) along r, in `steps` over the screen begun at `j` (0..1), until something stands in the way. xy: where on screen, z: how sure.
   *  What is thin and nearer than the ray, a cable or a bridge's deck, is passed behind. */
  private march(p: N, r: N, steps: N, j: N): N {
    return Fn(() => {
      const out = vec3(0).toVar();
      // as far as the ray stays before the eye
      const len = select(r.z.greaterThan(0), min(p.z.add(0.4).negate().div(max(r.z, 1e-5)), float(9000)), float(9000)).toVar();
      const a = cameraProjectionMatrix.mul(vec4(p, 1)).toVar(), b = cameraProjectionMatrix.mul(vec4(p.add(r.mul(len)), 1)).toVar();
      const ka = float(1).div(a.w).toVar(), kb = float(1).div(b.w).toVar(), sa = a.xy.mul(ka).toVar(), sb = b.xy.mul(kb).toVar(), run = sb.sub(sa).toVar();
      // and stop at the edge of the picture, on whichever side each axis runs to (`select` takes one answer for both)
      const room = oneMinus(sa.mul(run.sign())).div(max(abs(run), vec2(1e-5))), s1 = min(min(room.x, room.y), 1).toVar();
      const za = p.z.negate().mul(ka).toVar(), zb = p.z.add(r.z.mul(len)).negate().mul(kb).toVar();
      const seen = (s: N) => { const c = sa.add(run.mul(s)).toVar(); return { at: vec2(c.x.mul(0.5).add(0.5), float(0.5).sub(c.y.mul(0.5))), z: mix(za, zb, s).div(mix(ka, kb, s)) }; };
      const last = float(0).toVar();
      Loop({ start: int(0), end: steps, type: 'int' }, ({ i }: N) => {
        const f = float(i).add(j).add(0.2).div(float(steps).sub(0.8)).min(1), s = f.mul(f.mul(0.6).add(0.4)).mul(s1).toVar(), q = seen(s);
        If(q.z.greaterThan(this.viewZ(q.at)), () => {
          // close in on where the ray went behind it
          const lo = last.toVar(), hi = s.toVar();
          for (let k = 0; k < 4; k++) {
            const m = lo.add(hi).mul(0.5).toVar(), n = seen(m), over = step(this.viewZ(n.at), n.z);
            hi.assign(mix(hi, m, over));
            lo.assign(mix(m, lo, over));
          }
          const e = seen(hi), z = this.viewZ(e.at).toVar(), was = seen(lo).z;
          If(e.z.sub(z).lessThan(z.mul(0.02).add(0.4).add(e.z.sub(was))), () => {
out.assign(vec3(e.at, 1));
            Break();
          });
        });
        last.assign(s);
      });
      // A ray that leaves the picture before anything stood in its way most likely meets more of what is at the edge there, if that
      // stands above the water.
      If(out.z.lessThan(0.5), () => {
        const e = seen(s1), at = e.at.clamp(0.002, 0.998).toVar(), z = this.viewZ(at).toVar(), up = cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
        const here = p.add(r.mul(e.z.add(p.z).div(max(r.z.negate(), 1e-4)))), high = dot(up, here).mul(z.div(e.z)).sub(dot(up, p));
        If(z.lessThan(1e6).and(z.greaterThan(e.z)).and(high.greaterThan(1)), () => { out.assign(vec3(at, 1)); });
      });
      return out;
    })();
  }

  /** Slope (xy), the spread of slopes a pixel cannot show (z) and the height (w, in tiles), from one tile laid `size` metres across and turned. A tile
   *  too small to be seen in a pixel is not read: its slopes are all spread. */
  private chop(p: N, size: number, turn: number, drift: N, amp: N, g?: { x: N; y: N; w: N }): N {
    const way = uniform(new THREE.Vector2(Math.cos(turn), Math.sin(turn))) as N, c = way.x, s = way.y, rot = (q: N) => vec2(q.x.mul(c).add(q.y.mul(s)), q.y.mul(c).sub(q.x.mul(s))).div(size);
    const read = (t: N) => vec4(vec2(t.x.mul(c).sub(t.y.mul(s)), t.x.mul(s).add(t.y.mul(c))).mul(amp), max(t.z.sub(dot(t.xy, t.xy)), 0).mul(amp).mul(amp), t.a);
    if (!g) return read(texture(this.ripple, rot(p.sub(drift))).toVar());
    return Fn(() => {
      const out = vec4(0, 0, amp.mul(amp), 0).toVar();
      If(g.w.lessThan(size * 0.16), () => { out.assign(read(texture(this.ripple, rot(p.sub(drift))).grad(rot(g.x), rot(g.y)).toVar())); });
      return out;
    })();
  }

  /** For take.ts: each water's surface with a material that says only how much foam lies on it, how bright that is, and how much air is in the water. */
  froth(): { mesh: THREE.Mesh; sea: boolean; material: THREE.NodeMaterial }[] {
    return this.meshes.filter((m) => !m.kind.ice).map(({ mesh, kind }) => ({ mesh, sea: kind.sea, material: this.material(kind, true) }));
  }

  private material(K: Kind, told = false): THREE.NodeMaterial {
    const { still = false, yon = false } = K;
    const m = flat(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide }));
    if (K.sea && !told) m.positionNode = this.seaAt(true).at;
    m.fog = false; // its own, below
    const sky = this.sky;
    m.colorNode = Fn(() => {
      const P = positionWorld.toVar(), here = this.near(P.xz).toVar();
      If(here.b.lessThan(0.002), () => { Discard(); });
      const mine = this.mine(P.xz, K.sea);
      if (mine) If(mine.not(), () => { Discard(); });
      const toEye = cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar();
      const zW = cameraViewMatrix.mul(vec4(P, 1)).z.negate().toVar(), shore = this.shore(here.b).toVar();
      if (!K.sea) If(P.y.sub(cameraPosition.y).greaterThan(3), () => { Discard(); }); // the river over a fall, seen from under it
      const U = length(this.wind).toVar(), W = this.wind.div(max(U, 0.01)).toVar();

      // ---- the surface's shape
      const slope = vec2(0).toVar(), rough = float(0).toVar(), white = float(0).toVar(), lift = float(0).toVar(), over = float(1).toVar(), wetSand = float(0).toVar(), froth = float(0.8).toVar(), milk = float(0).toVar(), stir = float(1).toVar(), brisk = float(0).toVar();
      const put = (c: N) => { const v = c.toVar(); slope.addAssign(v.xy); rough.addAssign(v.z); return v; };
      const broad = texture(noiseTexture(), P.xz.div(310).add(W.mul(this.clock).mul(0.002))).toVar(), wide = broad.r, bend = texture(noiseTexture(), P.xz.div(1270)).rg.sub(0.5).mul(44).toVar(), /* no tile lies quite straight, so none can be counted; bent any quicker, waves run like marble */ gust = wide.mul(K.sea ? 1.1 : 0.7).add(K.sea ? 0.45 : 0.65).toVar();
      const wa = (this.sky.wind.value as THREE.Vector2), dir = Math.atan2(wa.y, wa.x);
      // Seen low, a pixel covers many waves one behind another, but the near ones hide the most of them: what shows is a few crests. So it is
      // averaged over no more than the share that shows, and water keeps its light and dark all the way out.
      const gx = dFdx(P.xz).toVar(), gy = dFdy(P.xz).toVar(), px = (() => {
        const e = V.xz.div(max(length(V.xz), 1e-3)).toVar(), shows = clamp(V.y.div(sqrt(U.mul(0.0045).add(0.002)).mul(0.5)), K.runs.mul(-0.07).add(0.12), 1).toVar(), hid = oneMinus(shows).toVar();
        const x = gx.sub(e.mul(dot(gx, e).mul(hid))).toVar(), y = gy.sub(e.mul(dot(gy, e).mul(hid))).toVar();
        return { x, y, w: min(length(x), length(y)).toVar() };
      })();
      // short waves that cross: the wind's longest, what walls and boats send back through them, and the small ones on their backs
      const winds = (s: N, F: N) => {
        put(this.chop(P.xz.sub(bend), 23, dir - 0.5, W.mul(this.clock).mul(1.9), s.mul(clamp(F.mul(0.45), 0, 0.85)), px));
        put(this.chop(P.xz.add(bend), 9.7, dir + 0.35, W.mul(this.clock).mul(1.25), s.mul(clamp(F.mul(0.8), 0, 1)), px));
        put(this.chop(P.xz.sub(bend.mul(0.6)), 3.1, dir - 1.1, W.mul(this.clock).mul(0.71), s.mul(0.8), px));
        if (yon) { rough.addAssign(s.mul(s).mul(0.5 ** 2 + 0.42 ** 2)); return; } // (a tile too small for a pixel is all spread: see `chop`)
        put(this.chop(P.xz, 1.07, dir + 0.9, W.mul(this.clock).mul(0.42), s.mul(0.5), px));
        put(this.chop(P.xz.add(3), 0.39, dir - 0.3, W.mul(this.clock).mul(0.27), s.mul(0.42), px));
      };
      if (still) {
        const F = max(K.fetch, 0.0001);
        stir.assign(0.85);
        winds(sqrt(U.mul(0.0021).add(0.0004)).mul(clamp(F.mul(3), 0, 1).sqrt()).mul(smoothstep(0.2, 9, shore).mul(0.75).add(0.25)).mul(gust).toVar(), F);
      } else if (!K.sea) {
        // running water carries its ripples; two copies take turns so none is stretched for long
        const flow = here.xy.sub(0.502).mul(255 / 31).mul(K.runs).toVar(), v = length(flow).toVar(), felt = here.a.mul(4).min(1).mul(K.runs).toVar(), rapid = here.a.sub(0.25).max(0).div(0.75).mul(K.runs).toVar(); // how much its bed shows in it, and how white it is of itself
        const pound = float(0).toVar(), foamy = float(0).toVar(), rings = vec2(0).toVar(), ringed = float(0).toVar(), webs = float(0).toVar(), caps = float(0).toVar();
        if (!yon) for (const f of this.feet) If(abs(P.y.sub(f.at[1])).lessThan(3), () => {
          // (how far out from the line it lands along, not from the middle of that)
          const from = P.xz.sub(vec2(f.at[0], f.at[2])).toVar(), line = vec2(-f.way[1], f.way[0]), off = from.sub(line.mul(dot(from, line).clamp(f.wide * -0.45, f.wide * 0.45))).toVar(), r = length(off).max(0.1).toVar(), s = exp(r.div(-(6 + Math.min(0.45 * f.high, 30)))).toVar();
          flow.addAssign(off.div(r).mul(s.mul(0.8 + 0.3 * Math.sqrt(f.high)))); // (thrown out by it as far as it digs)
          pound.assign(max(pound, s.mul(f.hard)));
          // and waves run out from where it lands, short-crested, a hand or two high, and are spent within a few boat's lengths
          const run = r, crook = texture(noiseTexture(), P.xz.div(23)).rg.toVar(), len = 2.6, k1 = (Math.PI * 2) / len, ph1 = r.add(crook.r.sub(0.5).mul(9)).mul(k1).sub(this.clock.mul(Math.sqrt(k1 * 9.81))).toVar(), thin1 = smoothstep(0.5, 0.15, max(length(gx), length(gy)).div(len)).toVar();
          const a2 = exp(run.div(-24)).mul(smoothstep(0, 3, run)).mul(smoothstep(0.25, 0.6, texture(noiseTexture(), P.xz.div(11).sub(off.div(r).mul(this.clock).mul(0.09))).r)).mul(f.hard).mul(f.great ? 0.55 : 0.3).toVar();
          rings.addAssign(off.div(r).mul(cos(ph1).add(cos(ph1.mul(2).add(crook.g.mul(5))).mul(0.3))).mul(a2).mul(thin1));
          ringed.addAssign(a2.mul(a2).mul(0.5).mul(oneMinus(thin1)));
          // what it throws up goes far, but its foam is gone within a few boat's lengths, and the water beyond is dark
          foamy.assign(max(foamy, oneMinus(r.sub(1.5 + 0.03 * Math.min(f.high, 90)).div(f.great ? f.high : 0.05 * Math.min(f.high, 90) + 11 * Math.min(1, Math.max(0.3, f.high / 28))).clamp(0, 1)).mul(f.hard)));
          // the first of those waves break, in short white crests that lie across the way they run, fewer the farther out
          const carried1 = off.div(r).mul(this.clock).mul(0.9), patch = texture(noiseTexture(), P.xz.sub(carried1).div(9.1)).g.mul(0.5).add(texture(noiseTexture(), P.xz.sub(carried1.mul(1.4)).div(3.3).add(0.4)).r.mul(0.5)).toVar();
          const breaks = smoothstep(-0.1, 0.75, cos(ph1.add(patch.mul(7))).add(patch.sub(0.5).mul(2.4))).mul(smoothstep(0.45, 0.58, patch.add(exp(r.div(-8)).mul(0.12)))).toVar();
          caps.assign(max(caps, mix(float(0.42), breaks, thin1).mul(smoothstep(24, 6, r)).mul(smoothstep(0.5, 3, r)).mul(f.hard)));
          if (f.great) webs.assign(max(webs, exp(r.div(-2.3 * f.high)).mul(1.05).min(0.95).mul(smoothstep(6, 4, r.div(f.high))))); // under a great river it lies in webs for many times the height it fell
        });
        // (by the bank it is broken by the rocks there, and lies in torn ends over a metre or three: no white wall stands on the shoreline)
        if (!yon && this.feet.length) If(pound.greaterThan(0.02), () => {
          const torn = texture(noiseTexture(), P.xz.div(7.7).add(this.clock.mul(0.013))).r.mul(0.6).add(texture(noiseTexture(), P.xz.div(2.3).sub(this.clock.mul(0.02))).g.mul(0.4)), bank = smoothstep(0.25, 0.75, shore.div(3.2).add(torn.sub(0.5).mul(1.3))).toVar();
          pound.mulAssign(bank.mul(0.75).add(0.25)); foamy.mulAssign(bank.mul(0.8).add(0.2)); caps.mulAssign(bank);
        });
        const T = 2.6, ph = this.clock.div(T).add(texture(noiseTexture(), P.xz.div(420)).r.mul(1.5)).toVar(), f0 = fract(ph).toVar(), f1 = fract(ph.add(0.5)).toVar(), k0 = abs(f0.mul(2).sub(1)).toVar();
        // (what is carried along starts afresh every so often, or the parts that run fast wind it round those that run slowly into rings)
        const S = 11, h0 = fract(this.clock.div(S).add(texture(noiseTexture(), P.xz.div(390).add(0.4)).r.mul(1.5))).toVar(), h1 = fract(h0.add(0.5)).toVar(), mixed = abs(h0.mul(2).sub(1)).toVar();
        const carried = (size: number, pace: number) => mix(texture(noiseTexture(), P.xz.sub(flow.mul(h0.sub(0.5)).mul(S * pace)).div(size)).r, texture(noiseTexture(), P.xz.sub(flow.mul(h1.sub(0.5)).mul(S * pace)).div(size).add(0.37)).r, mixed);
        const boil = carried(17, 0.35).sub(0.5).mul(mixed.mul(oneMinus(mixed)).mul(1.2).add(1)).add(0.5).toVar(); // (two laid over each other are flatter than one)
        brisk.assign(smoothstep(0.15, 0.8, v).mul(K.runs));
        stir.assign(smoothstep(0.42, 0.68, boil).mul(1.05).add(smoothstep(0.52, 0.66, carried(43, 0.2)).mul(0.5)).add(0.4)); // sparks gather where the water wells up
        const lanes = smoothstep(0.40, 0.60, texture(noiseTexture(), vec2(shore.div(31), dot(P.xz, vec2(0.7, 0.7)).div(230)).add(boil.mul(0.06))).r.mul(0.6).add(carried(43, 0.2).mul(0.4))).mul(1.25).add(0.3).toVar(); // slicks and ruffled water lie side by side, drawn out along the banks
        const quick = v.mul(0.058).add(v.mul(0.3).min(0.014)) /* (one that is held behind a lock has only the wind's ripples, and towers and boats lie in it as broken streaks) */.add(rapid.mul(0.16)).mul(boil.mul(1.5).add(0.25)).mul(mix(float(1), lanes, 0.6)).mul(smoothstep(0.1, 2.5, shore).mul(0.7).add(0.3)).mul(K.runs).add(pound.mul(0.2)).toVar();
        // (a fall throws its pool about, but no water leans further than it can stand: with waves as steep as its speed alone would have them, the pool
        // mirrored the whole sky at once, one flat gray, and neither the dark wall behind it nor the bright streak of the fall)
        if (!yon && this.feet.some((f) => !f.great)) quick.assign(mix(quick, quick.div(quick.div(0.055).pow(4).add(1).pow(0.25)), smoothstep(0, 0.05, pound).mul(oneMinus(webs.min(1))).mul(oneMinus(rapid))));
        for (const [f, w, o] of [[f0, oneMinus(k0), 0], [f1, k0, 7.3]] as [N, N, number][]) {
          const d = flow.mul(f.sub(0.5)).mul(T).add(o);
          put(this.chop(P.xz.add(bend.mul(0.3)), 19, 1.7, d.mul(1.5), lanes.sub(0.3).mul(0.08).mul(w).mul(smoothstep(0.1, 0.6, v)).mul(smoothstep(1, 6, shore)).mul(K.runs), px)); // long low swells of the current, which are what shows of it from afar
          if (!yon && this.feet.some((f) => f.great)) for (const [size, turn, a] of [[47, 0.9, 0.2], [18, 2.6, 0.26]]) put(this.chop(P.xz.add(bend.mul(0.5)), size, turn, d.mul(1.6), smoothstep(0.08, 0.5, webs).mul(a).mul(smoothstep(2, 12, shore)), px)); // (under a great fall all of the pool heaves)
          for (const [size, turn, a] of [[6.1, 0.4, 1.05], [2.3, 2.2, 0.85], [0.83, 4.1, 0.5]]) {
            const amp = quick.mul(1.6).mul(a).mul(w).mul(2.2);
            if (yon && size < 3) rough.addAssign(amp.mul(amp)); else put(this.chop(P.xz, size, turn, d, amp, px));
          }
        }
        slope.addAssign(rings);
        rough.addAssign(ringed);
        // no river is so flat that what it mirrors keeps straight sides
        if (!yon) slope.addAssign(texture(noiseTexture(), P.xz.div(13).add(this.clock.mul(0.011))).rg.sub(0.5).add(texture(noiseTexture(), P.xz.div(5.3).sub(this.clock.mul(0.021))).gr.sub(0.5).mul(0.7)).mul(0.12).mul(K.runs).mul(smoothstep(0.5, 5, shore)).mul(smoothstep(0.15, 0.06, min(length(gx), length(gy))))); // (from a canyon's rim its tiles would show as a grid)
        // still water takes what the wind gives it over its own length; a stream lies low between its banks, and a river
        // broad enough for boats feels half of it over the walls and roofs, and their wash
        const open = smoothstep(9, 42, shore).toVar(), F = max(K.fetch, 0.0001), blow = clamp(F.mul(3), 0, 1).sqrt().mul(mix(float(1), open.mul(0.5).add(0.15).mul(mix(float(1), lanes, 0.25)), K.runs)).mul(smoothstep(0.2, 9, shore).mul(0.75).add(0.25)).mul(gust).toVar();
        const s = sqrt(max(U, K.runs.mul(open).mul(4)).mul(0.0021).add(0.0004)).mul(blow).toVar();
        winds(s, F);
        // the waves its bed raises, which stand where they are (current.ts), shaken a little by what is carried through them
        const wide1 = max(length(gx), length(gy)).toVar(), far = smoothstep(0.35, 1.1, wide1).toVar();
        const shake = boil.sub(0.5).mul(0.5).toVar(), room = smoothstep(0.1, 1.6, shore).toVar();
        if (this.current && yon) { // as below, without what is too small to see: its froth, its strings of foam and the waves over its stones
          rough.addAssign(far.mul(smoothstep(0.6, 2, v)).mul(felt.mul(0.012).add(0.003)));
          white.assign(far.mul(rapid.mul(0.8).add(smoothstep(1.3, 2.4, v).mul(felt).mul(0.10))));
          milk.assign(white.mul(0.3).add(rapid.mul(0.6)).min(0.8));
          const all = smoothstep(0.2, 0.7, rapid).toVar();
          white.mulAssign(all.mul(-0.288).add(1));
          froth.assign(all.mul(-0.11).add(1).mul(0.72));
        } else if (this.current) {
          If(v.greaterThan(0.25).or(rapid.greaterThan(0.02)).and(far.lessThan(1)), () => {
            const at = this.current!.at(P.xz, (q: N) => this.near(q).xy.sub(0.502).mul(255 / 31), gx, gy, vec2(shake, shake.mul(0.6)), rapid.mul(boil.add(0.5)).min(1), felt, this.lace, this.clock).toVar();
            // what lies deep raises no wave that short: the surface feels a stone by one over cosh(g h / v^2)
            const h = this.viewZ(screenUV).sub(zW).max(0).mul(dist.div(zW)).mul(V.y.abs().max(0.03)).toVar(), kh = h.mul(9.81).div(v.mul(v).max(0.1)).min(8).toVar();
            const up = room.mul(smoothstep(0.35, 0.04, pound)).mul(oneMinus(far)).mul(shake.mul(0.7).add(1)).mul(felt.mul(0.65).add(0.35)).mul(max(float(2).div(exp(kh).add(exp(kh.negate()))), 0.12)).toVar();
            slope.addAssign(at.xy.mul(up));
            rough.addAssign(at.z.mul(up).mul(up));
            white.assign(at.w.mul(mix(up.min(1), float(1), smoothstep(0.3, 0.8, rapid))).mul(smoothstep(0.16, 0.42, up).max(smoothstep(0.1, 0.4, rapid))).min(0.92)); // a deep river has no white on it
          });
          // too far off to be made out they still scatter the light
          rough.addAssign(far.mul(smoothstep(0.6, 2, v)).mul(felt.mul(0.012).add(0.003)));
          white.addAssign(far.mul(rapid.mul(0.8).add(smoothstep(1.3, 2.4, v).mul(felt).mul(0.10))));
          froth.assign(texture(this.lace, P.xz.sub(flow.mul(f0.sub(0.5)).mul(T)).div(1.7)).g.mul(k0).add(texture(this.lace, P.xz.sub(flow.mul(f1.sub(0.5)).mul(T)).div(1.7).add(0.3)).g.mul(oneMinus(k0))).mul(0.4).add(0.52).min(0.95));
          milk.assign(white.mul(0.3).add(rapid.mul(0.6)).min(0.8));
          // Rapids seen from hardly above them are all crests: the white side of one stands before the water between it and the next. They are drawn
          // by how high they stand in the eye's own view: a crest a metre and a half high hides as much of the river behind it as it is far off for its height.
          if (this.feet.some((f) => f.great)) If(rapid.greaterThan(0.04).and(V.y.lessThan(0.09)), () => {
            const at = this.feet.find((f) => f.great)!.way, flat = dist.mul(length(V.xz)), side = dot(P.xz, vec2(-at[1], at[0])).toVar(), up = log2(flat.max(1)).mul(0.693).mul(dist.mul(V.y).div(1.5).clamp(4, 14)).toVar();
            up.addAssign(texture(noiseTexture(), P.xz.div(97)).g.sub(0.5).mul(9)); // (no two lines of them run side by side)
            const look = (size: number, k: number, o: number) => texture(noiseTexture(), vec2(side.div(size).add(o), up.mul(k).add(this.clock.mul(0.006)))).r.sub(0.5);
            const crest = smoothstep(-0.05, 0.08, look(23, 0.071, 0.3).add(look(9.5, 0.17, 0.7).mul(0.95)).add(look(4.1, 0.31, 0.1).mul(0.8))).toVar();
            white.assign(mix(white, crest.mul(0.95), smoothstep(0.09, 0.04, V.y).mul(smoothstep(0.04, 0.22, rapid)).mul(0.92)));
          });
          // foam that is thrown out is torn to strings, fewer the farther they have come; and where all is white, down a chute or under a fall, it is heaped and holed
          If(max(pound, webs).greaterThan(0.04).or(rapid.greaterThan(0.2)), () => {
            const torn = (f: N, o: number) => { const q = P.xz.sub(flow.mul(f.sub(0.5)).mul(T).mul(0.7)).add(slope.mul(1.0)).add(o), at = (size: number) => texture(this.lace, q.div(size)).grad(gx.div(size), gy.div(size)).g; return at(6.3).mul(0.5).add(at(1.9).mul(0.54)); };
            const net = torn(f0, 0).mul(oneMinus(k0)).add(torn(f1, 3.1).mul(k0)).add(boil.sub(0.5).mul(0.4)).toVar();
            // where it lands the pool is all foam, ragged at its rim; farther out that breaks into rafts, which are soon gone
            const rafts = carried(13, 0.5).mul(0.55).add(carried(4.7, 0.5).mul(0.45)).sub(0.5).mul(mixed.mul(oneMinus(mixed)).mul(1.2).add(1)).toVar(), hot = smoothstep(0.8, 1, foamy.add(rafts.mul(0.5))).toVar();
            // (three sizes laid askew to one another and curled by a fourth: from a rim the tiles of one would show as a grid)
            const web = float(0).toVar();
            if (this.feet.some((f) => f.great)) If(webs.greaterThan(0.02), () => {
              const ways = this.feet.filter((f) => f.great).reduce((a, f) => [a[0] + f.way[0], a[1] + f.way[1]], [0, 0]), long = Math.hypot(ways[0], ways[1]) || 1, down = [ways[0] / long, ways[1] / long]; // (a horseshoe pours in from three sides, and the river goes on the way they have in common)
              const drawn = vec2(P.x.mul(-down[1]).add(P.z.mul(down[0])), P.x.mul(down[0]).add(P.z.mul(down[1])).div(4)).toVar(); // (and draws the foam out along it)
              const q = drawn.add(texture(noiseTexture(), P.xz.div(151).add(this.clock.mul(0.0007))).rg.sub(0.5).mul(44)).toVar(), at = (size: number, a: number) => texture(noiseTexture(), vec2(q.x.mul(Math.cos(a)).add(q.y.mul(Math.sin(a))), q.y.mul(Math.cos(a)).sub(q.x.mul(Math.sin(a)))).div(size)).level(0).r;
              const p = at(233, 0.5).mul(0.45).add(at(89, 1.7).mul(0.33)).add(at(37, 2.6).mul(0.22)).sub(0.5).mul(2.6).add(0.5);
              // most of it hangs in strands a metre wide and less, with half clear milk between them; only near the fall is it whole
              const lot = smoothstep(-0.32, 0.5, p.sub(oneMinus(webs))).toVar(), s1 = at(83, 0.9).sub(0.5).toVar(), s2 = at(41, 2.1).sub(0.5).toVar(), s3 = at(19, 3.0).sub(0.5).toVar();
              const strand = (s: N, w: number, by: N) => smoothstep(w, w * 0.2, abs(s)).mul(smoothstep(-0.07, 0.02, by)); // (each is broken off by the next, or it would run round in rings)
              web.assign(max(lot.pow(4).mul(webs).mul(1.1), lot.mul(max(strand(s1, 0.035, s2), strand(s2, 0.045, s3)).max(strand(s3, 0.06, s1).mul(0.8)).mul(0.72).add(0.14))).min(0.88));
              milk.assign(max(milk, lot.mul(0.75)));
            });
            foamy.mulAssign(smoothstep(-0.5, 5, shore.add(rafts.mul(3))).mul(0.85).add(0.15)); // (thinner where it meets the rock)
            const w = foamy.mul(foamy.mul(0.6).add(0.4)).mul(0.64).add(rafts.mul(1.1).mul(smoothstep(0, 0.35, foamy))).add(hot.mul(0.38)).max(web).clamp(0, 1).toVar(), cut = oneMinus(w).toVar();
            white.assign(max(white, mix(smoothstep(cut.sub(0.2), cut.add(0.35), net), w.mul(w.mul(0.5).add(0.5)), smoothstep(0.6, 3, wide1)).mul(0.92)));
            white.assign(max(white, caps.mul(smoothstep(0.5, 3, shore)).mul(0.8)));
            milk.assign(max(milk, max(max(foamy.mul(foamy).mul(0.6), webs.mul(0.45)), pound.pow(2.5).mul(0.62).mul(rafts.mul(1.6).add(0.8).clamp(0.25, 1))))); // (full of fine air for some way: without that a white fall stands on black water)
            const all = max(w, smoothstep(0.2, 0.7, rapid)).toVar(), heap = mix(smoothstep(0.34, 0.66, net), float(0.6), smoothstep(1, 5, wide1)).toVar();
            white.mulAssign(mix(float(1), heap.mul(0.72).add(0.28), all));
            froth.mulAssign(mix(float(1), heap.mul(0.45).add(0.62), all));
          });
        }
      } else {
        const m = this.swellAt(P.xz).toVar();
        const wide1 = max(length(gx), length(gy)).toVar(), calm = smoothstep(1, 11, m.y).mul(m.z).toVar();
        this.swells.forEach((w, i) => {
          const k = length(w.k), ph = dot(w.k, P.xz).sub(w.p), a = w.a.mul(i < 3 ? calm : smoothstep(0.5, 4, m.y)), gone = smoothstep(0.35, 1.6, wide1.mul(k));
          slope.addAssign(w.k.mul(cos(ph)).mul(a).mul(oneMinus(gone)));
          rough.addAssign(a.mul(k).pow(2).mul(0.5).mul(gone));
        });
        // a harbour ringed by walls and roofs feels less of the wind than the open sea does
        const shy = smoothstep(-0.05, 2.5, m.y), s = sqrt(U.mul(0.00105).add(0.0003)).mul(smoothstep(4, 40, K.fetch).mul(0.28).add(0.72)).mul(gust.mul(0.6).add(0.4)).mul(shy.mul(0.7).add(0.3)).toVar();
        const h0 = put(this.chop(P.xz.add(bend), 83, dir + 0.1, W.mul(this.clock).mul(3.6), s.mul(0.72).mul(shy), px));
        const h1 = put(this.chop(P.xz.add(bend), 29, dir - 0.45, W.mul(this.clock).mul(2.1), s.mul(0.85).mul(shy), px));
        put(this.chop(P.xz.sub(bend.mul(0.8)), 10.3, dir + 0.5, W.mul(this.clock).mul(1.27), s, px));
        put(this.chop(P.xz.add(bend.yx.mul(0.5)), 3.7, dir - 0.2, W.mul(this.clock).mul(0.76), s, px));
        put(this.chop(P.xz, 1.23, dir + 0.8, W.mul(this.clock).mul(0.45), s.mul(0.9), px));
        rough.addAssign(0.0016);
        const b = this.surge(P.xz, m, wide1).toVar(), e = 2;
        // the waves' own slope: how fast it rises, times how the crests lie
        If(b.z.abs().greaterThan(0.002), () => {
          const way = vec2(this.swellAt(P.xz.add(vec2(e, 0))).x.sub(m.x), this.swellAt(P.xz.add(vec2(0, e))).x.sub(m.x)).div(-e).clamp(-0.2, 0.2).toVar();
          slope.addAssign(way.mul(b.z).clamp(-1.1, 1.1));
        });
        lift.assign(b.x.max(0));
        // A wave breaks on a bed that rises for some way. Before a wall the depth runs out within a step, and the shallows that it "broke" in there were a hard white line along the rock (what the
        // sea does at such a foot is told in `sheet`).
        const shoal = float(1).toVar();
        If(m.w.lessThan(0.75).and(m.y.lessThan(3)), () => {
          const y = (i: number, j: number) => this.swellAt(P.xz.add(vec2(i, j))).y, steep = length(vec2(y(2.5, 0).sub(y(-2.5, 0)), y(0, 2.5).sub(y(0, -2.5)))).div(5);
          shoal.assign(oneMinus(smoothstep(0.08, 0.32, steep).mul(oneMinus(smoothstep(0.4, 0.75, m.w)))));
        });
        const film = this.sheet(P.xz, m, dist).toVar();
        over.assign(film.x);
        wetSand.assign(film.w);
        // foam: sheets where a wave breaks, thinning to lace as it ages, and scattered caps where the wind is up
        // caps sit on the crests that stand highest, as many as the wind makes (Monahan and O'Muircheartaigh: 3.84e-6 U^3.41 of the sea)
        const crest = h0.w.mul(CREST * 0.62).add(h1.w.mul(CREST * 0.78)).add(wide.sub(0.5)), need = float(2.25).sub(U.div(11).log().mul(1.3)), seen1 = oneMinus(smoothstep(1.5, 6, wide1));
        const cap = smoothstep(need.sub(0.35), need.add(0.75), crest).mul(0.7).mul(seen1).mul(shy).mul(smoothstep(4.5, 8, U)).mul(smoothstep(8, 60, K.fetch)); // and hardly any in a light wind or a fjord

        // where waves have been breaking the water is full of fine air, which turns it pale, and rags of foam drift about on it
        const swell = K.swell ? (uniform(K.swell) as N) : null, surf = swell ? oneMinus(smoothstep(0.8, 2.3, m.y.div(m.z.mul(swell).max(0.05)))).mul(smoothstep(0.1, 0.6, m.z.mul(swell))).mul(smoothstep(0.1, 0.5, m.y)).mul(shoal).toVar() : float(0);
        const broken = b.y.mul(shoal);
        milk.assign(surf.mul(0.4).add(broken.mul(0.5)).min(1));
        const w = max(broken, film.y).max(surf.mul(texture(noiseTexture(), P.xz.div(61).add(this.clock.mul(0.002))).level(0).r.mul(0.9).add(swell ? smoothstep(0.8, 3, swell).mul(0.17).sub(0.05) : -0.05)).mul(0.55)).add(cap).toVar();
        froth.assign(0.7);
        If(w.greaterThan(0.02), () => {
          const sway = slope.mul(1.4), grain = (size: number, o: N) => texture(this.lace, P.xz.add(sway).div(size).add(o)).grad(gx.div(size), gy.div(size));
          const n = texture(noiseTexture(), P.xz.div(13).add(this.clock.mul(0.006))).level(0).toVar();
          const l0 = grain(7.7, n.rg.mul(0.16)).toVar(), l1 = grain(2.3, n.gr.mul(0.22)).toVar();
          const net = l0.g.mul(0.62).add(l1.g.mul(0.42)).add(n.b.sub(0.5).mul(0.35)).toVar(), soft = smoothstep(2.2, 9, wide1).toVar();
          // the net is torn at every size: from far, where its threads run together, its rags still have edges
          If(wide1.greaterThan(0.1), () => {
            const lev = wide1.div(0.1).log2().min(4.99).toVar(), up = floor(lev).toVar(), a = exp2(up).toVar(), k = lev.sub(up).toVar();
            const rag = (m: N) => { const by = m.mul(7.7).toVar(), sm = m.mul(2.9).toVar(), o = n.rg.mul(0.05).add(m.mul(0.137)); return texture(this.lace, P.xz.div(by).add(o)).grad(gx.div(by), gy.div(by)).g.mul(0.66).add(texture(this.lace, P.xz.div(sm).sub(o)).grad(gx.div(sm), gy.div(sm)).g.mul(0.38)); };
            const far1 = mix(rag(a), rag(a.mul(2)), k).add(n.b.sub(0.5).mul(0.35).mul(smoothstep(4, 1, wide1)));
            net.assign(mix(net, far1, smoothstep(0.1, 0.3, wide1)));
          });
          // how much is white here: a cut through the net, or far off just its share
          const cut = oneMinus(w.min(1.1)), sharp = smoothstep(cut.sub(0.13), cut.add(0.17), net), share = smoothstep(0.08, 0.95, w).mul(0.95);
          white.assign(mix(sharp, share, soft).mul(smoothstep(0.02, 0.16, w)));
          froth.assign(l1.g.mul(0.38).add(l0.g.mul(0.26)).add(l1.a.mul(0.16)).add(0.44).add(n.r.sub(0.5).mul(0.3)).add(smoothstep(0.4, 1.3, w).mul(0.34)).clamp(0.3, 1.15));
        });
      }
      if (K.sea) white.addAssign(pow(U, 3.41).mul(3.84e-6).mul(0.8).mul(smoothstep(1.5, 6, length(dFdx(P.xz)).max(length(dFdy(P.xz))))));
      white.assign(white.clamp(0, 1));
      if (told) return vec4(white, froth, milk, 1);

      // ---- what lies under: how much water is looked through, first straight, then where the light really comes from
      const straight = this.viewZ(screenUV).sub(zW).max(0).mul(dist.div(zW)).mul(V.y.abs().max(0.03)).toVar();
      if (K.sea) straight.assign(min(straight, over.lessThan(1).select(over, 1e6)));
      const cover = smoothstep(0.0, K.sea ? 0.045 : 0.025, straight).toVar();
      slope.mulAssign(cover.mul(0.85).add(0.15));
      // a canal between kerbs lies like glass, but where a breath of air touches it: patches a few metres long, of ripples as wide as a hand
      const ruffled = K.sea || yon ? float(0) : oneMinus(smoothstep(0.0006, 0.002, K.fetch)).mul(smoothstep(0.44, 0.62, texture(noiseTexture(), P.xz.div(vec2(11, 29)).add(this.clock.mul(0.004))).level(0).g).mul(0.45).add(0.55)).toVar(); // (a breath of wind all over it, a little more here and there)
      if (!K.sea && !yon) slope.addAssign(texture(noiseTexture(), P.xz.div(vec2(7.3, 3.1)).add(this.clock.mul(0.03))).rg.add(texture(noiseTexture(), P.xz.div(vec2(3.7, 1.9)).sub(this.clock.mul(0.05))).gr).sub(1).mul(0.024).mul(ruffled));
      const Nn = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), nView = cameraViewMatrix.mul(vec4(Nn.sub(vec3(0, 1, 0)), 0)).xy;
      // (from afar nothing is seen to bend, and what lies under is what the picture has there)
      const bent = screenUV.toVar(), deep = straight.toVar();
      if (!yon) {
        bent.assign(screenUV.add(nView.mul(vec2(1, -1)).mul(clamp(straight, 0, 2.5)).mul(0.22).div(max(zW, 1).mul(0.6).add(0.6))).clamp(0.001, 0.999));
        // ripples too fine to draw each bend it their own way: the deeper a stone lies the more its outline is shaken, and at the waterline it is whole
        const jog = vec2(fract(interleavedGradientNoise(screenCoordinate.xy.add(17)).add(this.phase)), fract(interleavedGradientNoise(screenCoordinate.yx.add(5)).add(this.phase.mul(1.7)))).sub(0.5).mul(sqrt(rough.add(0.002))).mul(1.9);
        // (and what lies deeper still, a boat's shadow too, is blurred away)
        bent.assign(bent.add(jog.mul(clamp(straight, 0, 2.5).add(clamp(straight.sub(2.5), 0, 8).mul(1.6))).mul(0.22).div(max(zW, 1).mul(0.6).add(0.6))).clamp(0.001, 0.999));
        const zB = this.viewZ(bent).toVar();
        bent.assign(select(zB.lessThan(zW), screenUV, bent));
        deep.assign(select(zB.lessThan(zW), straight, zB.sub(zW).mul(dist.div(zW)).mul(V.y.abs().max(0.03))));
      }
      const down = sqrt(oneMinus(oneMinus(V.y.mul(V.y)).div(1.777))), sunDown = sqrt(oneMinus(oneMinus(sky.sunDir.y.mul(sky.sunDir.y)).div(1.777)));
      const deepens = K.runs.mul(smoothstep(0.35, 0.1, K.takes.y)).mul(smoothstep(0.04, 0.02, K.back.y)); // a clear river runs dark blue-green where it is deep: the satellite sees its bed too, and gives it too pale (but one so bright isn't clear: it is milky with what a glacier ground, and made bluer still the Aare lay navy between its lakes)
      const path = min(deep, float(400)).toVar(), T = exp(K.takes.mul(mix(float(1), float(2.0), deepens)).add(milk.mul(0.9)).negate().mul(path.div(down).add(path.div(sunDown).mul(0.75)))).toVar();
      // Nobody has sounded these lakes: how deep a bed lies far out is a guess, and in the clearest of them (Crater Lake) a pale one at fifteen metres turned the water green
      // up to the line where the ground under it is no longer drawn, and blue beyond. Past the shallows a lake shows its own colour and no floor.
      if (K.still) T.mulAssign(oneMinus(smoothstep(5, 14, deep)));
      // (what is drawn behind has the air on it already, and has it again with the water: it is taken off here)
      const air = sky.between(), clean = (c: N): N => c.sub(air.gained).div(max(air.left, 0.02));
      const dry = clean(this.frame.sample(screenUV).rgb).toVar(), bed = max(yon ? dry : clean(this.frame.sample(bent).rgb), 0).toVar();
      // Ripples and what floats in it spread the sun's light on its way down: a shadow on the bed is lost a few metres deep, and a boat does not hover over it.
      const lost = smoothstep(0.7, 3, deep).mul(oneMinus(smoothstep(250, 600, dist))).mul(smoothstep(0.01, 0.04, max(T.x, max(T.y, T.z)))).toVar(); // (none where the bed is out of sight)
      if (!yon) If(lost.greaterThan(0.01), () => {
        const gx = dFdx(P.xz).toVar(), gy = dFdy(P.xz).toVar(), det = gx.x.mul(gy.y).sub(gx.y.mul(gy.x)).toVar(), turn = fract(interleavedGradientNoise(screenCoordinate.xy.add(31)).add(this.phase)).mul(Math.PI / 2).toVar();
        const far = min(deep.mul(0.55), 2.4), sum = bed.toVar(), n = float(1).toVar(), k = float(1).div(select(det.abs().lessThan(1e-9), float(1e-9), det)).toVar();
        for (let i = 0; i < 4; i++) {
          const a = turn.add(i * Math.PI / 2), d = vec2(cos(a), sin(a)).mul(far).mul(i % 2 ? 1 : 0.55), px = vec2(d.x.mul(gy.y).sub(d.y.mul(gy.x)), d.y.mul(gx.x).sub(d.x.mul(gx.y))).mul(k);
          const at = bent.add(px.div(screenSize)).toVar(), under = this.viewZ(at.clamp(0.001, 0.999)).greaterThan(zW.add(0.2)).and(at.x.greaterThan(0)).and(at.x.lessThan(1)).and(at.y.greaterThan(0)).and(at.y.lessThan(1));
          If(under, () => { sum.addAssign(max(clean(this.frame.sample(at).rgb), 0)); n.addAssign(1); });
        }
        bed.assign(mix(bed, sum.div(n), lost));
      });
      // what is wet is darker than it was dry, and under a lake or a river everything soon wears a coat of algae and silt
      const silt = K.hot ? oneMinus(K.hot) : float(1); // (not in water that scalds)
      bed.mulAssign(K.sea ? mix(float(1), 0.8, smoothstep(0, 0.4, deep)) : mix(vec3(1), mix(vec3(0.68, 0.62, 0.53), vec3(0.5), smoothstep(0, 0.6, deep)), silt));
      // so a pale boulder does not shine up out of deep water
      if (!K.sea) bed.assign(mix(bed, min(bed, sky.key.mul(max(sky.sunDir.y, 0)).add(sky.clear(vec3(0.01, 1, 0)).mul(2.2)).div(Math.PI).mul(vec3(0.060, 0.056, 0.036))), smoothstep(0.25, 1.4, deep).mul(0.8).mul(silt)));
      // and in a lake, where no current scours them, the stones by the shore are coated too: none lies there like a lamp
      if (K.still) bed.assign(mix(bed, min(bed, sky.key.mul(max(sky.sunDir.y, 0)).add(sky.clear(vec3(0.01, 1, 0)).mul(2.2)).div(Math.PI).mul(vec3(0.115, 0.108, 0.078))), smoothstep(0.04, 0.3, deep).mul(silt)));
      // light gathered by the ripples plays on a shallow bed
      const near = oneMinus(smoothstep(35, 110, dist)).toVar(), cg = { x: dFdx(P.xz).toVar(), y: dFdy(P.xz).toVar() };
      if (!yon) If(near.greaterThan(0).and(deep.lessThan(7)), () => {
      const play = (by: number, k: number) => texture(this.lace, P.xz.sub(V.xz.mul(deep.mul(0.7))).div(by).add(this.clock.mul(k))).grad(cg.x.div(by), cg.y.div(by)).r;
      const net = play(2.9, 0.021).min(play(-3.7, 0.017));
      bed.mulAssign(mix(float(1), net.mul(1.25).add(0.35), smoothstep(0.08, 0.5, deep).mul(exp(deep.mul(-0.55))).mul(near).mul(smoothstep(0.02, 0.25, sky.sunDir.y)).mul(0.8)));
      });
      const sunny = (sky.shade ? sky.shade.at(P) : float(1)).toVar(); // what hills and clouds leave of the sun
      const day = sky.key.mul(sunny).mul(max(sky.sunDir.y, 0)).div(Math.PI).add(this.skyOver()).toVar();
      // a wave with the light behind it glows
      const through = K.sea ? max(lift, 0).mul(pow(clamp(dot(V, sky.sunDir.negate()), 0, 1), 3)).mul(0.5) : float(0);
      const body = mix(K.back.mul(mix(vec3(1), vec3(0.65, 0.92, 2.4), deepens)), vec3(0.080, 0.21, 0.185).mul(mix(vec3(1), vec3(1.25, 0.86, 0.86), K.runs)), milk.mul(0.8)).mul(day).mul(oneMinus(T)).mul(through.mul(vec3(1, 3, 2.4)).add(1));
      const under = bed.mul(T).add(body).toVar();

      // ---- what it mirrors
      const sigma = sqrt(rough.add(K.sea ? float(1e-5) : mix(float(1e-7).add(ruffled.mul(3e-6)), float(1e-5), smoothstep(0.0006, 0.002, K.fetch)))).toVar() /* (a canal between kerbs lies like glass: no grain) */, face = dot(Nn, V), c = sqrt(face.mul(face).add(rough.mul(0.5).add(0.0001).min(0.0012))).min(1).toVar(); // a side turned away is hidden by one that is not
      const F = float(0.02).add(pow(oneMinus(c), exp(sigma.mul(-2.69)).mul(5)).mul(0.98).div(sigma.pow(1.5).mul(22.7).add(1))).toVar();
      // seen low, the faces turned to the eye are the ones that show, by as much as their slopes spread (Cox and Munk's weight)
      const flatV = length(V.xz).toVar(), tip = min(rough.mul(0.5).mul(flatV).div(max(V.y, 0.01)), sigma.mul(0.8)).toVar();
      const lean = normalize(vec3(slope.x.negate(), 1, slope.y.negate()).add(vec3(V.x, 0, V.z).div(max(flatV, 1e-3)).mul(tip))).toVar();
      const R = reflect(V.negate(), lean).toVar(), ease = sigma.mul(0.45).add(0.002);
      // what would look down meets another wave, which looks up again
      R.y.assign(sqrt(R.y.mul(R.y).add(ease.mul(ease))));
      R.assign(normalize(R));
      const seen = this.skyOff(R, sigma, K.sea ? 0.06 : 0).toVar(), hit = vec3(0).toVar();
      // look along the frame only where there is a shore to find and enough of it would show: on open water one look into the mirror tells,
      // as low as its faces send one, whether hills, towers or ships stand there at all
      const about = (K.sea ? smoothstep(157, 120, shore).add(this.landAt(R)) : float(1)).toVar();
      if (K.sea) If(about.lessThan(1).and(this.glass.on.greaterThan(0.5)).and(F.greaterThan(0.028)), () => {
        const low = reflect(V.negate(), normalize(lean.sub(vec3(V.x, 0, V.z).div(max(flatV, 1e-3)).mul(sigma)))).toVar();
        low.y.assign(sqrt(low.y.mul(low.y).add(ease.mul(ease))));
        about.assign(about.max(this.glass.any(P, normalize(low))));
      });
      If(F.greaterThan(0.028).and(about.greaterThan(0.002)).and(white.lessThan(0.95)), () => {
        // A smooth face mirrors one thing. A rough one has slopes too small to see that tip the mirror toward the eye and away, so a pixel holds all
        // that stands between, high and low, and a tower's image is a long shaken column. Three rays share those slopes out, turned from pixel to pixel.
        const loose = sigma.greaterThan(0.005), rays = select(loose, int(yon ? 2 : 3).min(this.rays), int(1)).toVar(), steps = select(sigma.greaterThan(0.02), int(yon ? 11 : 14), select(loose, int(18), int(26))).toVar();
        const j = fract(interleavedGradientNoise(screenCoordinate.xy).add(this.phase)).toVar(), got = vec4(0).toVar(), from = cameraViewMatrix.mul(vec4(P, 1)).xyz.toVar();
        // (each pixel's own throw, and the next each frame: dither that repeats lies as a woven grid on far water)
        const seed = dot(screenCoordinate.xy.floor(), vec2(12.9898, 78.233)).mod(6.2831853).toVar(), dice = fract(vec2(sin(seed), sin(seed.add(2.1))).mul(43758.5453).add(this.phase.mul(vec2(1, 2)))).toVar();
        const Nv = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), up = dot(V, Nv).max(0.004).toVar(), t1 = normalize(V.sub(Nv.mul(dot(V, Nv)))).toVar(), t2 = cross(Nv, t1).toVar();
        const vh = normalize(vec2(sqrt(oneMinus(up.mul(up))).mul(sigma), up)).toVar(); // the eye's own direction, along the water and up, with the slopes stretched to one
        const share = select(loose, vec2(V.y.mul(1.5).add(0.1).min(1), 1), vec2(0)).mul(sigma).toVar(); // a ray's share of what is mirrored, across and up and down
        const where = float(60).toVar(), level = this.glass.on.greaterThan(0.5).and(abs(P.y.add(P.xz.sub(cameraPosition.xz).dot(P.xz.sub(cameraPosition.xz)).mul(FALL)).sub(this.glass.level)).lessThan(j.mul(1.9).add(0.5))).toVar(); // a river leaves the mirror's level little by little, and no line lies across it there
        Loop({ start: int(0), end: rays, type: 'int', name: 'k' }, ({ k }: N) => {
          // The disc of slopes is cut in as many slices as there are rays, each as large as the next, one above the other: what a face tips the mirror to is
          // mostly higher or lower, a lit wall or the sky over it, and rays thrown by luck gave a streak made of dots.
          const q = float(k).add(dice.x).div(float(rays)).toVar(), off = pow(oneMinus(abs(q.mul(2).sub(1))).max(1e-5), 2 / 3).toVar(), slice = oneMinus(off.mul(off.mul(off.mul(0.0553).add(0.0541)).add(0.89))).max(0).mul(select(q.greaterThan(0.5), 1, -1)).toVar();
          // Of all the small faces only those turned to the eye are seen, and the flatter one looks the more they lean to it: far off, water does not
          // show the bank and the trees that stand low over it but the sky well above them. (Heitz's way to draw among the faces that show.)
          const a1 = sqrt(oneMinus(slice.mul(slice)).max(0)).mul(fract(dice.y.add(float(k).mul(0.618))).mul(2).sub(1)).mul(0.98).toVar(), half = vh.y.add(1).mul(0.5), a2 = mix(sqrt(oneMinus(a1.mul(a1))), slice.mul(0.98), half).toVar(), a3 = sqrt(max(oneMinus(a1.mul(a1)).sub(a2.mul(a2)), 0)).toVar();
          const lx = a3.mul(vh.x).sub(a2.mul(vh.y)).mul(sigma), lz = a3.mul(vh.y).add(a2.mul(vh.x)).max(0.02);
          const Rk = reflect(V.negate(), normalize(t1.mul(lx).add(t2.mul(a1.mul(sigma))).add(Nv.mul(lz)))).toVar();
          Rk.y.assign(sqrt(Rk.y.mul(Rk.y).add(ease.mul(ease))));
          Rk.assign(normalize(Rk));
          const g = vec4(0).toVar();
          If(level, () => { g.assign(this.glass.find(P, Rk, where, share, yon)); });
          If(g.w.greaterThan(2.5), () => { got.addAssign(vec4(g.rgb, 1)); }).ElseIf(g.w.lessThan(1), () => {
            // beside the mirror's picture, or on water at some other level: march along what is on screen
            const h = this.march(from, cameraViewMatrix.mul(vec4(Rk, 0)).xyz, steps, q).toVar();
            If(h.z.greaterThan(0), () => { got.addAssign(vec4(this.frame.sample(h.xy).rgb.min(vec3(60)).mul(h.z), h.z)); });
          });
        });
        got.divAssign(float(rays));
        // what is mirrored has the air of its whole way on it, down to the water and on
        got.rgb.assign(max(got.rgb.sub(air.gained.mul(got.a)).div(max(air.left, 0.02)), 0));
        const show = smoothstep(0.028, 0.045, F).mul(about.min(1)).toVar();
        hit.z.assign(got.a.mul(show));
        seen.assign(seen.mul(oneMinus(hit.z)).add(got.rgb.mul(show)));
      });

      // ---- the sun on it
      const H = normalize(V.add(sky.sunDir)), s2 = rough.mul(0.5).add(0.00006).toVar(), at = vec2(H.x, H.z).div(max(H.y, 0.05)).negate().sub(slope).toVar();
      const bell = (v: N) => exp(dot(at, at).div(v.mul(-2))).div(v.mul(Math.PI * 2));
      // Water has more steep little faces than a bell curve gives it (Cox and Munk found so at sea, and a current's boils and seams throw up more): few, so
      // near by they are single sparks that come and go, and far off a silver sheen well outside the sun's own path. (From the rim of a canyon a pixel holds
      // a square foot of river and many faces: drawn as sparks there they lay on it like stars.)
      const steep = s2.mul(brisk.mul(2.5).add(3.5)).add(brisk.mul(0.031)).add(0.004).toVar(), a1 = length(gx).toVar(), a2 = length(gy).toVar(), size = exp2(floor(log2(mix(min(a1, a2), max(a1, a2), 0.5).max(0.03)).add(1))), cell = floor(P.xz.div(size)).toVar();
      const luck = fract(sin(dot(cell, vec2(12.9898, 78.233)).mod(6.2831853)).mul(43758.5453).add(this.clock.mul(1.7)));
      const leans = length(vec2(H.x, H.z)).div(max(H.y, 0.05)), veil = smoothstep(0.35, 0.8, sky.cover), all = bell(steep).mul(smoothstep(0.8, 0.35, leans)) /* (no ripple is so steep that it flashes at whoever has the sun behind him) */.mul(brisk.mul(0.4).add(0.2)).mul(oneMinus(veil.mul(0.4))).toVar(), // (through thin cloud the sun is a broad pale patch, and gives a sheen and hardly a spark)
        gleam = pow(max(H.y, 0.3), 4).mul(max(V.y, 0.03)).div(max(float(0.02).add(pow(oneMinus(clamp(dot(H, V), 0, 1)), 5).mul(0.98)), 0.02)).mul(10).toVar();
      // a few whole points as bright as the sun makes them, crowded along the lines where the current wells up, and between them a bloom of those too small and quick to tell apart
      const odds = all.mul(mix(float(1), stir.mul(stir), 0.7)).mul(2).div(gleam).min(0.85), spark = select(luck.lessThan(odds), gleam, float(0));
      const facing = bell(s2).add(mix(all.mul(mix(float(1), stir, 0.35)), spark, brisk.mul(0.9).mul(smoothstep(0.7, 0.12, a2.max(a1)).mul(0.75).add(0.25)).mul(oneMinus(veil.mul(0.75)))));
      const fh = float(0.02).add(pow(oneMinus(clamp(dot(H, V), 0, 1)), 5).mul(0.98));
      // unless a hill, or what the mirror shows just there, stands before the sun
      const clear = oneMinus(max(this.landAt(sky.sunDir, 0), hit.z.mul(smoothstep(0.94, 0.99, dot(R, sky.sunDir)))));
      const glint = sky.key.mul(sunny).mul(fh).mul(facing).div(max(V.y, sigma.mul(0.5).add(0.02)).mul(4).mul(pow(max(H.y, 0.3), 4))).mul(clear).mul(step(0.0, sky.sunDir.y)).mul(oneMinus(smoothstep(0.7, 0.97, sky.cover))).min(vec3(400)); // through a closed deck comes light, and no sun to glint

      // foam is lit as the wave's own side is
      const foam = sky.key.mul(sunny).mul(max(dot(normalize(vec3(slope.x.mul(-0.7), 1, slope.y.mul(-0.7))), sky.sunDir), 0)).add(sky.clear(vec3(0.01, 1, 0)).mul(2.2)).div(Math.PI).mul(froth.mul(0.80)).toVar();
      const col = mix(under, seen, F).add(glint).toVar();
      col.assign(mix(col, foam, white));
      const bare = dry.toVar();
      if (K.sea) { // sand a wave has left: darker, and still shining
        const shine = float(0.02).add(pow(oneMinus(clamp(V.y, 0, 1)), 5).mul(0.6));
        bare.assign(mix(bare, bare.mul(0.60).mul(oneMinus(shine)).add(this.skyIn(normalize(vec3(V.x.negate(), V.y.add(0.02), V.z.negate())), float(0.25)).mul(shine)), wetSand.mul(0.9)));
      }
      // The skin covers no more than what it holds. Where it is empty the sand itself stands in the picture, as still and as shaded as the sand beside it
      // (finish.ts and temporal.ts take whatever this covers for water); where it is only wet, by as much as that darkens it.
      const wet = cover.max(white.mul(smoothstep(0, 0.012, straight))).toVar(), whole = mix(bare, col, wet).toVar(), left = whole.div(max(dry, 1e-5)).toVar();
      const holds = K.sea ? max(wet, oneMinus(min(left.x, left.y, left.z))).clamp(0, 1).toVar() : wet;
      return vec4(dry.add(whole.sub(dry).div(max(holds, 1e-3))).mul(air.left).add(air.gained), holds);
    })();
    return m;
  }

  // ---------------------------------------------------------------------------------------------- each frame

  /** `plain` draws it as a flat colour, for a camera that only wants to know what is where. */
  update(camera: THREE.PerspectiveCamera, plain = false): void {
    if (this.falls) { this.falls.group.visible = !plain; this.falls.update(this.hold ?? performance.now() / 1000); this.falls.phase.value = this.phase.value; }
    if (this.springs) {
      const air = this.sky.outside;
      this.springs.group.visible = !plain;
      if (!plain) this.springs.update(camera.position, this.hold ?? performance.now() / 1000, air.warm, air.damp);
      this.springs.phase.value = this.phase.value;
    }
    if (!this.meshes.length) return;
    if (this.wedges.length && !plain) {
      const { view, clip, box, at } = this.seen;
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      at.set(camera.position.x, 0, camera.position.z);
      for (const w of this.wedges) w.of.hidden = w.land || !view.intersectsBox(box.copy(w.box).translate(at));
    }
    if (!plain) this.sort(camera);
    for (const m of this.meshes) { m.mesh.material = plain ? m.plain : m.far && m.yon ? m.yon : m.full; m.mesh.visible = plain || !m.hidden; }
    if (this.seaMesh) this.centre.value.set(camera.position.x, camera.position.z);
    if (plain) return;
    const t = this.hold ?? performance.now() / 1000, now = performance.now() / 1000;
    this.clock.value = t;
    this.beat.value = (t / ((this.doc.water as WaterDoc).sea?.period ?? 10)) % 1024;
    for (const s of this.swells) s.p.value = (t * s.w) % (Math.PI * 2);
    const sun = this.sky.sunDir.value as THREE.Vector3;
    const table = this.sky['table'].image;
    this.far.update(camera.position, this.level(camera.position), now, { key: this.sky.key.value as THREE.Vector3, dir: sun, ext: this.sky['ext'].value as THREE.Vector3, table: { data: table.data as unknown as Uint16Array, w: table.width, h: table.height } });
    // the mirrored sky is painted again when the sun has moved or the cloud has drifted
    if (now - this.painted.t > 4 || sun.distanceToSquared(this.painted.sun) > 1e-6) {
      this.painted.t = now;
      this.painted.sun.copy(sun);
      const old = this.renderer.getRenderTarget(), tone = this.renderer.toneMapping, disc = this.sky.showDisc.value;
      this.sky.showDisc.value = 0;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setRenderTarget(this.mirror);
      this.painter.render(this.renderer);
      this.renderer.setRenderTarget(old);
      this.renderer.toneMapping = tone;
      this.sky.showDisc.value = disc;
    }
  }

  /** Which parts are so far off, for this lens and this many pixels, that only the far kind of water can be made out. */
  private sort(camera: THREE.PerspectiveCamera): void {
    const e = camera.position, pixel = 2 / (camera.projectionMatrix.elements[5] * Math.max(this.renderer.domElement.height, 400));
    for (const m of this.meshes) {
      if (!m.yon) continue;
      const off = m.from !== undefined ? m.from : m.box ? m.box.distanceToPoint(e) : 0;
      // (a river's own waves are longer than the wind's on a lake, and are looked at from the rims of canyons)
      const least = Math.max(200, (m.kind.sea || m.kind.still ? 0.19 : 0.55) / pixel);
      m.far = off > least * (m.far ? 0.92 : 1);
    }
  }

  /** from where it was last asked whether water is in view, and for how many frames that will do */
  private readonly looked = { left: 0, e: new THREE.Vector3(1e9, 0, 0), x: 0, y: 0, z: 0, wide: 0 };
  /** Before anything chooses what to draw (mirror.ts). */
  plan(camera: THREE.PerspectiveCamera, ready: boolean, still: boolean, all = false): void {
    // a town has thousands of pieces, and what fills the picture is much the same a few frames on, unless one looks elsewhere
    const at = this.looked, M = camera.matrixWorld.elements, e = camera.position;
    if (still || at.left-- <= 0 || at.e.distanceToSquared(e) > 1 || M[8] * at.x + M[9] * at.y + M[10] * at.z < 0.9995 || at.wide !== camera.projectionMatrix.elements[0]) {
      at.left = 3; at.e.copy(e); at.x = M[8]; at.y = M[9]; at.z = M[10]; at.wide = camera.projectionMatrix.elements[0];
      this.inView(camera);
    }
    const seen = this.mirrored;
    this.glass.plan(camera, ready && this.meshes.length && (all || seen) ? this.lies ?? this.level(camera.position) : null, still);
  }

  /** What the mirror will look at in this frame, or null. */
  get mirrors(): { view: THREE.Frustum; level: number } | null { return this.glass.sees; }

  /** The mirror's picture, just before the frame's own. */
  reflect(scene: THREE.Scene, height: number, sky: THREE.Object3D[], way: unknown): void {
    this.falls?.mirror(true);
    if (this.springs) this.springs.group.visible = false; // (its depth is the frame's own, which the mirror hasn't got)
    this.glass.draw(scene, [...this.meshes.map((m) => m.mesh), ...sky], height, this.haze, way);
    this.falls?.mirror(false);
    if (this.springs) this.springs.group.visible = true;
  }
  private readonly haze = new THREE.Color(0, 0, 0);

  /** Cut the water's triangles into pieces small enough to say of each whether it is in view. */
  private cut(P: Float32Array, index: Uint32Array, counts: (v: number) => boolean): void {
    let all = 0;
    const plan = (a: number, b: number, c: number) => Math.abs((P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[c * 3] - P[a * 3]) * (P[b * 3 + 2] - P[a * 3 + 2])) / 2;
    for (let t = 0; t < index.length; t += 3) if (counts(index[t])) all += plan(index[t], index[t + 1], index[t + 2]);
    const side = Math.max(50, Math.sqrt(all / 6000)), cells = new Map<string, number[]>();
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      if (!counts(a)) continue;
      const long = Math.max(Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 2] - P[b * 3 + 2]), Math.hypot(P[b * 3] - P[c * 3], P[b * 3 + 2] - P[c * 3 + 2]), Math.hypot(P[c * 3] - P[a * 3], P[c * 3 + 2] - P[a * 3 + 2]));
      const n = Math.ceil(long / side), size = plan(a, b, c) / (n * n), y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3;
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) for (const up of j < n - i - 1 ? [1 / 3, 2 / 3] : [1 / 3]) {
        const u = (i + up) / n, v = (j + up) / n, x = P[a * 3] + (P[b * 3] - P[a * 3]) * u + (P[c * 3] - P[a * 3]) * v, z = P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * u + (P[c * 3 + 2] - P[a * 3 + 2]) * v;
        const key = `${Math.floor(x / side)},${Math.floor(z / side)},${Math.round(y)}`, q = cells.get(key);
        if (q) { q[0] += x * size; q[1] += z * size; q[2] += y * size; q[3] += size; } else cells.set(key, [x * size, z * size, y * size, size]);
      }
    }
    for (const [x, z, y, m] of cells.values()) if (m > 0) this.pieces.push(x / m, z / m, y / m, m);
  }

  /** The sea in the same pieces, off the builder's maps: its own sheet is a disc that runs on under the land. */
  private cutSea(level: number, own: ({ n: number; px: Uint8Array } | null)[]): void {
    const K = 256, BLOCK = 4;
    this.maps.slice(0, 3).forEach((m, r) => {
      if (!m || this.owns[r] === 0) return;
      const inner = r ? this.maps[r - 1] ?? this.doc.rings[r - 1] : null, k = m.n / K, cell = (2 * m.half) / K, o = own[r];
      for (let b = 0; b < K; b += BLOCK) for (let a = 0; a < K; a += BLOCK) {
        let n = 0, x = 0, z = 0;
        for (let j = b; j < b + BLOCK; j++) for (let i = a; i < a + BLOCK; i++) {
          const at = Math.floor((j + 0.5) * k) * m.n + Math.floor((i + 0.5) * k), px = m.cx - m.half + (i + 0.5) * cell, pz = m.cz - m.half + (j + 0.5) * cell;
          if (m.px[at * 4 + 2] < 2 || (o && o.px[at] < 128) || (inner && Math.max(Math.abs(px - inner.cx), Math.abs(pz - inner.cz)) < inner.half)) continue;
          n++; x += px; z += pz;
        }
        if (n) this.pieces.push(x / n, z / n, level, n * cell * cell);
      }
    });
  }

  /**
   * Does water fill enough of the picture to show what it mirrors? The mirror costs a second drawing of the world, and it used to be
   * paid for any water within four kilometres: for a thread of river far behind the trees, and for one at one's back.
   */
  private inView(camera: THREE.PerspectiveCamera): boolean {
    const s = this.pieces, e = camera.position, M = camera.matrixWorld.elements, P = camera.projectionMatrix.elements;
    const least = this.mirrored ? 0.003 : 0.004, tally = this.tally;
    let share = 0;
    tally.clear();
    for (let i = 0; i < s.length; i += 4) {
      const x = s[i] - e.x, z = s[i + 1] - e.z, y = s[i + 2] - e.y, r = Math.hypot(x, y, z);
      if (y >= 0) continue;
      const ahead = -(x * M[8] + y * M[9] + z * M[10]), half = Math.sqrt(s[i + 3]) * 0.7;
      if (ahead < -half || r > 6000) continue;
      // the part of the piece inside the frame, by how far its middle stands from each edge
      const across = 0.5 + (ahead - Math.abs(x * M[0] + y * M[1] + z * M[2]) * P[0]) / (2 * half * Math.hypot(1, P[0]));
      const down = 0.5 + (ahead - Math.abs(x * M[4] + y * M[5] + z * M[6]) * P[5]) / (2 * half * Math.hypot(1, P[5]));
      if (across <= 0 || down <= 0) continue;
      const part = Math.min(0.25, ((s[i + 3] * -y) / Math.max(r, half) ** 3) * P[0] * P[5] * 0.25) * Math.min(1, across) * Math.min(1, down), key = Math.round(s[i + 2]), q = tally.get(key);
      share += part;
      if (q) { q.much += part; q.sum += part * s[i + 2]; } else tally.set(key, { much: part, sum: part * s[i + 2] });
    }
    // The mirror lies at one height: that of the water which fills most of the picture. (The nearest water may be a pond on the hill one
    // stands on.) It stays where it is until other water fills clearly more, or this has gone up or down by a hand's breadth.
    let best: { much: number; sum: number } | null = null;
    for (const q of tally.values()) if (!best || q.much > best.much) best = q;
    if (best) {
      const y = best.sum / best.much, held = this.lies === null ? undefined : tally.get(Math.round(this.lies));
      if (this.lies === null || !held || (held.much * 1.3 < best.much) || (held === best && Math.abs(y - this.lies) > 0.15)) this.lies = y;
    }
    this.share = share;
    return (this.mirrored = share >= least);
  }

  /** How high the water nearest the eye stands. */
  private level(eye: THREE.Vector3): number {
    const s = this.shores, sea = (this.doc.water as WaterDoc).sea;
    let best = 1e18, y = sea?.level ?? 0;
    for (let i = 0; i < s.length; i += 3) {
      if (s[i + 2] > eye.y) continue;
      const d = (s[i] - eye.x) ** 2 + (s[i + 1] - eye.z) ** 2;
      if (d < best) { best = d; y = s[i + 2]; }
    }
    return sea && best > 160000 ? sea.level : y;
  }
}

/** The sea's grid: rings about the eye, close together near it and reaching past the horizon. */
function disc(): THREE.BufferGeometry {
  const A = 256, NEAR = 250, R = 285, p: number[] = [0, 0, 0], idx: number[] = [];
  for (let r = 0; r < R; r++) {
    // three in a hundred of the way out as far as a breaker can be made out, then as coarse as the horizon allows
    const d = r < NEAR ? 0.5 * (900 / 0.5) ** (r / (NEAR - 1)) : 900 * (130000 / 900) ** ((r - NEAR + 1) / (R - NEAR));
    for (let a = 0; a < A; a++) p.push(Math.cos((a / A) * Math.PI * 2) * d, 0, Math.sin((a / A) * Math.PI * 2) * d);
  }
  for (let a = 0; a < A; a++) idx.push(0, 1 + ((a + 1) % A), 1 + a);
  for (let r = 0; r < R - 1; r++) for (let a = 0; a < A; a++) {
    const i = 1 + r * A + a, j = 1 + r * A + ((a + 1) % A);
    idx.push(i, j, i + A, j, j + A, i + A);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  return g;
}

/** The builder's swell map, unpacked: waves in time, depth, share, sand (photocopy/water.py `waves`). */
function swellMap(b: Uint8Array, m: Surf): THREE.DataTexture {
  const n = m.n, k = n * n, out = new Uint16Array(k * 4), H = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < n; j++) {
    let u = 0, d = 0;
    for (let i = 0; i < n; i++) {
      const o = j * n + i;
      u = (u + (b[o] << 8) + b[k + o]) & 65535;
      d = (d + (b[2 * k + o] << 8) + b[3 * k + o]) & 65535;
      out[o * 4] = H((u - 32768) / m.fine);
      out[o * 4 + 1] = H(d / m.deep - 8);
      out[o * 4 + 2] = H(b[4 * k + o] / 255);
      out[o * 4 + 3] = H(b[5 * k + o] / 255);
    }
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
