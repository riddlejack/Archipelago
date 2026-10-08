// The sled team that crosses the island's ice: four pairs of Alaskan huskies on a gangline, a basket sled, the
// musher on the runners and Jack at the front of the basket with his camera to his eye, as it was on the lake
// on 24 March 2025. Modelled at true scale in three dimensions (dogs-rig.ts, dogs-sled.ts) and run once across
// the lake when asked: out of the void at one cut edge at a gallop, over the ice on a gently curved line, and
// off the opposite edge. Whatever is outside the slab's square is not drawn, so nothing is seen before the edge.
//
// It is night, so the team is seen the way a team is seen at night: by the musher's headlamp (dogs-lamp.ts), a
// warm point at his brow and a pool of its light travelling over the snow and ice ahead of the dogs, warm on
// their backs and in the snow they kick up.
//
// Everything is a function of the seconds since run(): the team's place, each dog's stride, the lamp, the snow
// it kicks up and the marks it leaves (dogs-wake.ts). Nothing is simulated and nothing is rebuilt; a held or
// stepped clock shows the same crossing. While no crossing is under way the whole object is hidden and costs
// nothing.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  abs, attribute, cameraViewMatrix, clamp, dot, float, fract, fwidth, length, max, mix, mx_noise_float, normalize, normalWorld, normalView,
  positionGeometry, positionViewDirection, positionWorld, pow, select, sign, smoothstep, texture, uniform, vec2, vec3,
} from 'three/tsl';
import type { Env } from './env';
import { snowAt } from './dogs-ground';
import { createLamp, type Lamp } from './dogs-lamp';
import { bake, BONES, dogMesh, FOOTFALLS, GAIT, LINES, PART, PHASES } from './dogs-rig';
import { KIND, SLED, sledMesh } from './dogs-sled';
import { createWake, swayAt } from './dogs-wake';
import type { Terrain } from './terrain';

export interface Dogs {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** Send the team across the ice. False if it is already crossing. */
  run(): boolean;
  readonly running: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The team along its line, metres behind the lead pair's station (a dog's station is under the middle of its back). */
const PAIRS = 4;
const GAP = 2.2;
/** each dog runs this far to its side of the gangline */
const LATERAL = 0.27;
/** from a dog's station forward to its nose, and the gangline's height */
const NOSE = 0.7;
const LINE_Y = LINES.tugTo[1];
/** the musher looks this far ahead of his leaders' station, metres */
const AIM_AHEAD = 3;

/** What the ice must be under the team: this far out from the shore, metres. */
const CLEAR = 1.7;
/** The default orbit's right, in the slab's x and z: the team crosses left to right as it is first seen. */
const SCREEN_RIGHT: [number, number] = [0.88, -0.474];
/** The default orbit's line of sight along the ground, and how far its elevation flattens a length lying along it. */
const SCREEN_DEEP: [number, number] = [0.474, 0.88];
const FLATTEN = 0.29;
/** the MakeHuman musher and Jack (pipeline/abisko_figures.py) */
const FIGURES_URL = '/_islands/abisko/figures.bin';
/** A curve is no tighter than this, metres: a sled at a gallop on ice. */
const TIGHTEST = 30;
/** The line keeps this far from the cut edges it is not crossing, metres. */
const CUT_CLEAR = 8;
/** A stretch of the line that shows under this share of its length to the default orbit is run at the eye. */
const KNOT = 0.45;

// Coats, linear: the back's colour, the underside's (belly, socks, muzzle, bib), how far down the back's colour
// reaches (0 none .. 1 all), the harness. From the dogs in his photographs: the white dog with pale eyes, the
// grey-and-white masked dogs, the wolf-greys with cream faces, the black dogs with white and tan points.
interface Coat { back: [number, number, number]; under: [number, number, number]; reach: number; harness: [number, number, number] }
const LIME: [number, number, number] = [0.42, 0.62, 0.06];
const BLUE: [number, number, number] = [0.03, 0.07, 0.3];
const RED: [number, number, number] = [0.5, 0.05, 0.04];
const COATS: Coat[] = [
  { back: [0.6, 0.57, 0.5], under: [0.86, 0.86, 0.84], reach: 0.34, harness: BLUE },
  { back: [0.1, 0.105, 0.12], under: [0.8, 0.8, 0.79], reach: 0.42, harness: RED },
  { back: [0.3, 0.2, 0.11], under: [0.78, 0.68, 0.52], reach: 0.48, harness: BLUE },
  { back: [0.13, 0.125, 0.12], under: [0.68, 0.62, 0.52], reach: 0.44, harness: LIME },
  { back: [0.022, 0.023, 0.028], under: [0.8, 0.8, 0.79], reach: 0.38, harness: LIME },
  { back: [0.2, 0.2, 0.215], under: [0.82, 0.81, 0.78], reach: 0.42, harness: RED },
  { back: [0.022, 0.022, 0.026], under: [0.56, 0.38, 0.19], reach: 0.62, harness: LIME },
  { back: [0.026, 0.026, 0.03], under: [0.8, 0.79, 0.77], reach: 0.5, harness: BLUE },
];
/** each dog's place in its stride as the run starts, so the team ripples; its size; whether it leads with the other side */
const STRIDE0 = [0.0, 0.56, 0.31, 0.83, 0.64, 0.17, 0.92, 0.45];
const SIZE = [1.0, 0.97, 1.02, 1.0, 0.96, 1.03, 1.05, 1.02];
const OTHER_LEAD = [0, 1, 1, 0, 0, 0, 1, 1];
const ROPE: [number, number, number] = [0.78, 0.14, 0.05];

interface Line {
  length: number;
  /** the point s metres along from the entry edge (it runs on straight beyond both edges) and the way it heads */
  at(s: number, out: { x: number; z: number; hx: number; hz: number }): void;
}

/**
 * The team's line across the lake, from one cut edge to another: every pair of points on the slab's edge that
 * stand on the lake, joined by a curve (a shallow one, or a wide sweep), kept if the whole of it is clear of
 * the shore and no tighter than a sled can take. The best is the one that shows longest across the default
 * orbit's view and is nowhere run straight at the eye (where the team is foreshortened to a knot), crosses
 * snow and bare ice both, more than once, with snow under it as it arrives, and keeps off the cut edges
 * between its ends.
 */
function findLine(terrain: Terrain, snow: (x: number, z: number) => number): Line | null {
  const half = terrain.size / 2;
  const ends: { x: number; z: number; nx: number; nz: number }[] = [];
  for (let u = -half + 2.5; u <= half - 2.5; u += 1.25) {
    for (const [x, z, nx, nz] of [[u, -half, 0, -1], [u, half, 0, 1], [-half, u, -1, 0], [half, u, 1, 0]]) {
      if (terrain.shoreAt(x, z) < -CLEAR - 0.4 && terrain.shoreAt(x - nx * 2, z - nz * 2) < -CLEAR - 0.4) ends.push({ x, z, nx, nz });
    }
  }
  let best: { a: typeof ends[0]; b: typeof ends[0]; cx: number; cz: number; score: number } | null = null;
  const STEPS = 56;
  const xs = new Float32Array(STEPS + 1), zs = new Float32Array(STEPS + 1), on = new Uint8Array(STEPS + 1);
  for (const a of ends) for (const b of ends) {
    if (a === b || (a.nx === b.nx && a.nz === b.nz)) continue;
    const dx = b.x - a.x, dz = b.z - a.z;
    const chord = Math.hypot(dx, dz);
    // left to right as it is first seen
    if (chord < 24 || dx * SCREEN_RIGHT[0] + dz * SCREEN_RIGHT[1] < 0) continue;
    for (const bend of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) for (const skew of bend ? [0.5, 0.38, 0.62] : [0.5]) {
      const cx = a.x + dx * skew - (dz / chord) * bend * chord, cz = a.z + dz * skew + (dx / chord) * bend * chord;
      // it must cross each edge squarely enough that the team is not half in the void along it
      const ta = Math.hypot(cx - a.x, cz - a.z), tb = Math.hypot(b.x - cx, b.z - cz);
      if (Math.abs(((cx - a.x) * a.nx + (cz - a.z) * a.nz) / ta) < 0.5 || Math.abs(((b.x - cx) * b.nx + (b.z - cz) * b.nz) / tb) < 0.5) continue;
      const ax = 2 * (a.x - 2 * cx + b.x), az = 2 * (a.z - 2 * cz + b.z);
      let ok = true, len = 0, shown = 0, knot = 0;
      xs[0] = a.x; zs[0] = a.z;
      for (let k = 1; k <= STEPS && ok; k++) {
        const t = k / STEPS;
        const x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x, z = (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * cz + t * t * b.z;
        if (k < STEPS && (Math.abs(x) > half - 0.02 || Math.abs(z) > half - 0.02)) ok = false;
        else if (terrain.shoreAt(x, z) > -CLEAR) ok = false;
        const vx = 2 * ((1 - t) * (cx - a.x) + t * (b.x - cx)), vz = 2 * ((1 - t) * (cz - a.z) + t * (b.z - cz));
        const sp = Math.hypot(vx, vz);
        if (Math.abs(vx * az - vz * ax) * TIGHTEST > sp * sp * sp) ok = false;
        const sx = x - xs[k - 1], sz = z - zs[k - 1];
        const run = Math.hypot(sx, sz);
        const seen = Math.hypot(sx * SCREEN_RIGHT[0] + sz * SCREEN_RIGHT[1], (sx * SCREEN_DEEP[0] + sz * SCREEN_DEEP[1]) * FLATTEN);
        len += run;
        shown += seen;
        // a stretch run at the eye shows the team as a knot
        if (seen < run * KNOT) knot += run;
        xs[k] = x; zs[k] = z;
        on[k] = snow(x, z) > 0.5 ? 1 : 0;
      }
      if (!ok) continue;
      const step = len / STEPS;
      let white = 0, changes = 0, early = 0, earlyN = 0, edge = 0;
      for (let k = 1; k <= STEPS; k++) {
        white += on[k];
        if (k > 1 && on[k] !== on[k - 1]) changes++;
        const gone = k * step;
        if (gone < 9) { early += on[k]; earlyN++; }
        // near a cut edge (but for the edge it is crossing, close to that crossing)
        let off = 1e9;
        for (const [d, nx, nz] of [[half - xs[k], 1, 0], [half + xs[k], -1, 0], [half - zs[k], 0, 1], [half + zs[k], 0, -1]]) {
          if ((gone < 7 && nx === a.nx && nz === a.nz) || (gone > len - 7 && nx === b.nx && nz === b.nz)) continue;
          off = Math.min(off, d);
        }
        edge += Math.max(0, 1 - off / CUT_CLEAR) * step;
      }
      const share = white / STEPS;
      const score = shown + 18 * Math.max(0, 1 - Math.abs(share - 0.58) / 0.58) + 1.6 * Math.min(changes, 5) + 4 * (early / Math.max(1, earlyN)) - 1.5 * edge - 0.5 * knot - (bend ? 0 : 2);
      if (!best || score > best.score) best = { a, b, cx, cz, score };
    }
  }
  if (!best) return null;
  const { a, b, cx, cz } = best;
  // by arc length
  const M = 256;
  const px = new Float32Array(M + 1), pz = new Float32Array(M + 1), ss = new Float32Array(M + 1);
  for (let k = 0; k <= M; k++) {
    const t = k / M;
    px[k] = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * cx + t * t * b.x;
    pz[k] = (1 - t) * (1 - t) * a.z + 2 * t * (1 - t) * cz + t * t * b.z;
    ss[k] = k ? ss[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]) : 0;
  }
  const total = ss[M];
  const h0 = Math.hypot(px[1] - px[0], pz[1] - pz[0]), h1 = Math.hypot(px[M] - px[M - 1], pz[M] - pz[M - 1]);
  const d0: [number, number] = [(px[1] - px[0]) / h0, (pz[1] - pz[0]) / h0], d1: [number, number] = [(px[M] - px[M - 1]) / h1, (pz[M] - pz[M - 1]) / h1];
  return {
    length: total,
    at(s, out) {
      if (s <= 0) { out.x = px[0] + d0[0] * s; out.z = pz[0] + d0[1] * s; out.hx = d0[0]; out.hz = d0[1]; return; }
      if (s >= total) { out.x = px[M] + d1[0] * (s - total); out.z = pz[M] + d1[1] * (s - total); out.hx = d1[0]; out.hz = d1[1]; return; }
      let lo = 0, hi = M;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ss[mid] <= s) lo = mid; else hi = mid; }
      const f = (s - ss[lo]) / (ss[hi] - ss[lo]);
      out.x = px[lo] + (px[hi] - px[lo]) * f;
      out.z = pz[lo] + (pz[hi] - pz[lo]) * f;
      const k0 = Math.max(0, lo - 1), k1 = Math.min(M, hi + 1);
      const h = Math.hypot(px[k1] - px[k0], pz[k1] - pz[k0]);
      out.hx = (px[k1] - px[k0]) / h;
      out.hz = (pz[k1] - pz[k0]) / h;
    },
  };
}

/**
 * The light every figure of the team shares beyond the key (which the standard model takes, with its shadow):
 * the sky from all round, a rim of it, and the headlamp from behind, warm on whatever faces it and along every
 * edge it grazes. `shade` 0..1 is how much of the sky a point sees past the figure's own body.
 */
export function figureLight(env: Env, lamp: Lamp, albedo: N, shade: N = float(1)): N {
  const sky = env.uSkyLight as N;
  const up = normalWorld.y.mul(0.5).add(0.5);
  // the whole sky is lit, and the snow throws a good share of it back up (snow under a night sky sends back most
  // of what it gets, so the undersides of dark cloth keep their shape rather than crush to black)
  const around = sky.mul(up.mul(0.45).add(0.55)).mul(0.2).mul(shade);
  // fur and cloth catch the sky at their edges whatever their own colour: it is what parts a black dog from black ice
  const edge = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 2.4).toVar();
  const rim = sky.mul(edge).mul(up.mul(0.6).add(0.4)).mul(0.5);
  const sheen = mix(vec3(0.5), albedo, 0.4);
  // the lamp: full on what faces it, and a line of it along the edges of what is turned away
  const glow = lamp.glow(positionWorld).toVar();
  const facing = clamp(dot(normalWorld, lamp.toward(positionWorld)).add(0.35).div(1.35), 0, 1);
  const lit = albedo.mul(0.7).add(0.012).mul(glow).mul(facing).mul(shade.mul(0.5).add(0.5));
  const lampRim = sheen.mul(glow).mul(edge).mul(0.9);
  return albedo.mul(around).add(sheen.mul(rim)).add(lit).add(lampRim);
}

/** true inside the slab's square: the void beyond the cut edges is the wings, where nothing is seen */
export const onStage = (half: number): N => abs(positionWorld.x).lessThanEqual(half).and(abs(positionWorld.z).lessThanEqual(half));

export function createDogs(terrain: Terrain, env: Env): Dogs {
  const object = new THREE.Group();
  object.name = 'abisko-dogs';
  object.visible = false;
  const half = terrain.size / 2;
  const snow = snowAt(terrain);
  const line = findLine(terrain, snow);
  if (!line) return { object, update() {}, run: () => false, running: false };

  const COUNT = PAIRS * 2;
  /** strides since the run began */
  const uStride = uniform(0);
  const lamp = createLamp(terrain, env, line, { lateral: LATERAL });
  object.add(lamp.object);

  // ---- the dogs: one skin, drawn eight times ----
  const table = bake();
  const half16 = new Uint16Array(table.length);
  for (let i = 0; i < table.length; i++) half16[i] = THREE.DataUtils.toHalfFloat(table[i]);
  const gallop = new THREE.DataTexture(half16, PHASES, BONES, THREE.RGBAFormat, THREE.HalfFloatType);
  gallop.magFilter = gallop.minFilter = THREE.LinearFilter;
  gallop.wrapS = THREE.RepeatWrapping;
  gallop.wrapT = THREE.ClampToEdgeWrapping;
  gallop.needsUpdate = true;

  const dm = dogMesh();
  // WebGPU allows eight vertex buffers a draw: the vertex's own data share one, the instance's two
  const geo = new THREE.InstancedBufferGeometry();
  geo.instanceCount = COUNT;
  {
    const n = dm.position.length / 3;
    const v = new Float32Array(n * 15);
    for (let i = 0; i < n; i++) {
      v.set(dm.position.subarray(i * 3, i * 3 + 3), i * 15);
      v.set(dm.normal.subarray(i * 3, i * 3 + 3), i * 15 + 3);
      v.set(dm.skin.subarray(i * 3, i * 3 + 3), i * 15 + 6);
      v.set(dm.coat.subarray(i * 4, i * 4 + 4), i * 15 + 9);
      v.set(dm.rig.subarray(i * 2, i * 2 + 2), i * 15 + 13);
    }
    const vb = new THREE.InterleavedBuffer(v, 15);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    geo.setAttribute('aSkin', new THREE.InterleavedBufferAttribute(vb, 3, 6));
    geo.setAttribute('aCoat', new THREE.InterleavedBufferAttribute(vb, 4, 9));
    geo.setAttribute('aRig', new THREE.InterleavedBufferAttribute(vb, 2, 13));
    geo.setIndex(new THREE.BufferAttribute(dm.index, 1));
  }
  /** per dog, every frame: x, y, z, size; heading x, z, the stride it started on, side and lead */
  const live = new Float32Array(COUNT * 8);
  const looks = new Float32Array(COUNT * 12);
  for (let i = 0; i < COUNT; i++) {
    const c = COATS[i % COATS.length];
    looks.set([...c.back, c.reach, ...c.under, 0, ...c.harness, 0], i * 12);
    live[i * 8 + 3] = SIZE[i];
    live[i * 8 + 6] = STRIDE0[i];
    // the sign is the dog's side of the gangline; 2 where it leads with the other side
    live[i * 8 + 7] = (i % 2 ? -1 : 1) * (1 + OTHER_LEAD[i]);
  }
  const liveBuf = new THREE.InstancedInterleavedBuffer(live, 8).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPlace', new THREE.InterleavedBufferAttribute(liveBuf, 4, 0));
  geo.setAttribute('iHead', new THREE.InterleavedBufferAttribute(liveBuf, 4, 4));
  const lookBuf = new THREE.InstancedInterleavedBuffer(looks, 12);
  geo.setAttribute('iBack', new THREE.InterleavedBufferAttribute(lookBuf, 4, 0));
  geo.setAttribute('iUnder', new THREE.InterleavedBufferAttribute(lookBuf, 4, 4));
  geo.setAttribute('iStrap', new THREE.InterleavedBufferAttribute(lookBuf, 4, 8));

  const dogMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  {
    const aSkin = attribute('aSkin', 'vec3') as N, aCoat = attribute('aCoat', 'vec4') as N, aRig = attribute('aRig', 'vec2') as N;
    const iPlace = attribute('iPlace', 'vec4') as N, iHead = attribute('iHead', 'vec4') as N;
    const iBack = attribute('iBack', 'vec4') as N, iUnder = attribute('iUnder', 'vec4') as N, iStrap = attribute('iStrap', 'vec4') as N;
    const size = iPlace.w;
    const side = sign(iHead.w);
    const other = abs(iHead.w).sub(1);
    // a smaller dog strides faster over the same ground
    const u = fract((uStride as N).div(size).add(iHead.z)).add(0.5 / PHASES);
    const row = (b: N) => b.add(aRig.x.mul(other)).add(0.5).div(BONES);
    const m1 = texture(gallop, vec2(u, row(aSkin.x))).toVar() as N;
    const m2 = texture(gallop, vec2(u, row(aSkin.y))).toVar() as N;
    const turn = (m: N, v: N) => vec2(m.x.mul(v.x).sub(m.y.mul(v.y)), m.y.mul(v.x).add(m.x.mul(v.y)));
    const p = positionGeometry as N;
    const q = mix(turn(m1, p.xy).add(m1.zw), turn(m2, p.xy).add(m2.zw), aSkin.z).mul(size).toVar();
    // a line's far end is on the gangline, across from the dog
    const z = p.z.mul(size).sub(aRig.y.mul(side).mul(LATERAL)).toVar();
    const hx = iHead.x, hz = iHead.y;
    dogMat.positionNode = vec3(iPlace.x.add(q.x.mul(hx)).sub(z.mul(hz)), iPlace.y.add(q.y), iPlace.z.add(q.x.mul(hz)).add(z.mul(hx)));
    const n0 = attribute('normal', 'vec3') as N;
    const n2 = mix(turn(m1, n0.xy), turn(m2, n0.xy), aSkin.z) as N;
    const nWorld = vec3(n2.x.mul(hx).sub(n0.z.mul(hz)), n2.y, n2.x.mul(hz).add(n0.z.mul(hx)));
    dogMat.normalNode = nWorld.transformDirection(cameraViewMatrix).toVarying().normalize();

    // the coat, drawn in the bind pose's own space so it rides the dog
    const rest = (positionGeometry as N).toVarying();
    const coat = aCoat.toVarying();
    const part = coat.y;
    const is = (k: number) => smoothstep(0.4, 0.1, abs(part.sub(k)));
    const fleck = mx_noise_float(rest.mul(vec3(34, 52, 34))).toVar();
    const grain = mx_noise_float(rest.mul(vec3(90, 140, 90)));
    const reach = iBack.w.toVarying();
    const k = smoothstep(reach.sub(0.1), reach.add(0.1), coat.x.add(fleck.mul(0.07)));
    // guard hairs: the back's colour is darkest along the spine and on the crown, and lifts toward the flank
    const saddle = mix(float(0.62), float(1.12), smoothstep(0.0, reach, coat.x));
    let fur: N = mix(iBack.xyz.toVarying().mul(saddle), iUnder.xyz.toVarying(), k).mul(fleck.mul(0.1).add(grain.mul(0.08)).add(0.95));
    // the nose and the eyes
    const eye = float(1).sub(smoothstep(0.007, 0.0115, length(vec3(rest.x.sub(0.552), rest.y.sub(0.59), abs(rest.z).sub(0.046)))));
    const nose = smoothstep(0.667, 0.672, rest.x);
    fur = mix(fur, vec3(0.012, 0.012, 0.014), max(eye, nose).mul(is(PART.body)));
    // the harness: a collar, two straps crossing over the back to the tug behind the tail, one under the chest
    // a strap narrower than a pixel thins out instead of standing a pixel wide
    const band = (d: N, w: number) => { const f = fwidth(d).toVar(); return float(1).sub(smoothstep(float(w), float(w).add(f), abs(d))).mul(clamp(float(w * 2).div(f.add(1e-4)), 0.25, 1)); };
    const cross = select(rest.x.greaterThan(-0.24), rest.x.sub(0.02).mul(2.6), rest.x.add(0.37).mul(-5.2));
    const over = max(band(coat.w.sub(cross), 0.085), band(coat.w.add(cross), 0.085)).mul(smoothstep(-0.35, -0.1, coat.z)).mul(smoothstep(0.33, 0.3, rest.x));
    const collar = band(rest.x.sub(0.335).mul(0.97).add(rest.y.sub(0.5).mul(0.24)), 0.012).mul(smoothstep(0.42, 0.4, rest.x));
    const girth = band(coat.w, 0.14).mul(smoothstep(-0.55, -0.8, coat.z)).mul(smoothstep(0.08, 0.11, rest.x)).mul(smoothstep(0.35, 0.33, rest.x));
    fur = mix(fur, iStrap.xyz.toVarying(), max(max(over, collar), girth).mul(is(PART.body)));
    // the open mouth and the tongue
    const mouth = mix(iUnder.xyz.toVarying().mul(0.8), vec3(0.1, 0.02, 0.025), smoothstep(0.1, 0.5, coat.z));
    let albedo: N = mix(fur, mouth, is(PART.mouth));
    albedo = mix(albedo, vec3(0.6, 0.2, 0.22), is(PART.tongue));
    albedo = mix(albedo, vec3(ROPE[0], ROPE[1], ROPE[2]), is(PART.line));
    albedo = albedo.toVar();
    dogMat.colorNode = albedo;
    // under its own body a dog sees little sky: the belly, the insides of the legs, under the jaw
    const under = mix(float(0.42), float(1), smoothstep(-0.9, 0.25, coat.z));
    const own = mix(under, mix(float(1), float(0.58), smoothstep(0.12, 0.4, rest.y)), is(PART.leg));
    dogMat.emissiveNode = figureLight(env, lamp, albedo, own);
    dogMat.maskNode = onStage(half);
  }
  const dogs = new THREE.Mesh(geo, dogMat);
  dogs.frustumCulled = false;
  dogs.castShadow = true;
  object.add(dogs);

  // ---- the sled, the musher and Jack: one rigid body; only the musher's knees give ----
  const uGive = uniform(0);
  let figureTriangles = 0;
  const sm = sledMesh();
  const sledGeo = new THREE.BufferGeometry();
  {
    const n = sm.position.length / 3;
    const v = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) {
      v.set(sm.position.subarray(i * 3, i * 3 + 3), i * 16);
      v.set(sm.normal.subarray(i * 3, i * 3 + 3), i * 16 + 3);
      v.set(sm.color.subarray(i * 3, i * 3 + 3), i * 16 + 6);
      v.set(sm.give.subarray(i * 2, i * 2 + 2), i * 16 + 9);
      v[i * 16 + 11] = sm.shade[i];
      v.set(sm.axis.subarray(i * 3, i * 3 + 3), i * 16 + 12);
      v[i * 16 + 15] = sm.kind[i];
    }
    const vb = new THREE.InterleavedBuffer(v, 16);
    sledGeo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    sledGeo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    sledGeo.setAttribute('aTint', new THREE.InterleavedBufferAttribute(vb, 3, 6));
    sledGeo.setAttribute('aGive', new THREE.InterleavedBufferAttribute(vb, 2, 9));
    sledGeo.setAttribute('aShade', new THREE.InterleavedBufferAttribute(vb, 1, 11));
    sledGeo.setAttribute('aAxis', new THREE.InterleavedBufferAttribute(vb, 3, 12));
    sledGeo.setAttribute('aKind', new THREE.InterleavedBufferAttribute(vb, 1, 15));
    sledGeo.setIndex(new THREE.BufferAttribute(sm.index, 1));
  }
  const sledMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  {
    const aGive = attribute('aGive', 'vec2') as N;
    const p = positionGeometry as N;
    // his hips sink as his knees go forward over the runners
    sledMat.positionNode = vec3(p.x.add(aGive.y.mul(uGive as N).mul(1.4)), p.y.sub(aGive.x.mul(uGive as N)), p.z);
    const tint = (attribute('aTint', 'vec3') as N).toVarying();
    const pl = (positionGeometry as N).toVarying();
    const kind = (attribute('aKind', 'float') as N).toVarying().toVar();
    const is = (k: number) => float(1).sub(clamp(abs(kind.sub(k)).mul(2), 0, 1));
    // the ash's grain runs along each member: long streaks and finer fibres, with the varnish over them
    const ax = normalize((attribute('aAxis', 'vec3') as N).toVarying());
    const along = dot(pl, ax);
    const across = pl.sub(ax.mul(along));
    const grain = mx_noise_float(across.mul(120).add(ax.mul(along.mul(2.2)))).mul(0.6)
      .add(mx_noise_float(across.mul(460).add(ax.mul(along.mul(11)))).mul(0.25));
    const weave = mx_noise_float(pl.mul(vec3(60, 60, 60)));
    // the bag's nylon weave, the skin's hair lying down it, the plastic's and the rubber's faint mottle
    const fine = mx_noise_float(pl.mul(vec3(700, 700, 700)));
    const hair = mx_noise_float(pl.mul(vec3(90, 900, 260)));
    const tone = float(1).add(weave.mul(0.1).mul(is(KIND.cloth)))
      .add(grain.mul(0.3).mul(is(KIND.wood)))
      .add(fine.mul(0.12).mul(is(KIND.bag).add(is(KIND.rubber))))
      .add(hair.mul(0.35).mul(is(KIND.fur)))
      .add(weave.mul(0.05).mul(is(KIND.plastic)));
    const albedo = tint.mul(tone).toVar();
    sledMat.colorNode = albedo;
    sledMat.roughnessNode = float(0.85).sub(is(KIND.wood).mul(0.45)).sub(is(KIND.plastic).mul(0.5)).sub(is(KIND.metal).mul(0.5)).add(is(KIND.fur).mul(0.1)).sub(is(KIND.bag).mul(0.12));
    sledMat.metalnessNode = is(KIND.metal).mul(0.85);
    // the headlamp's lens, lit
    sledMat.emissiveNode = figureLight(env, lamp, albedo, (attribute('aShade', 'float') as N).toVarying()).add(vec3(5, 3.4, 1.9).mul(is(KIND.lamp)).mul(lamp.on));
    sledMat.maskNode = onStage(half);
  }
  const sled = new THREE.Mesh(sledGeo, sledMat);
  sled.frustumCulled = false;
  sled.castShadow = true;
  sled.matrixAutoUpdate = false;
  object.add(sled);

  // The musher and Jack as proportioned people in winter clothes: MakeHuman bodies posed and dressed in
  // pipeline/abisko_figures.py (a binary glTF, COLOR_0 the albedo and the kind). They ride the sled as a child
  // of it and take its material; until they arrive (or if they cannot), the drawn figures stand in.
  new GLTFLoader().load(FIGURES_URL, (gltf) => {
    const parts: { geo: THREE.BufferGeometry; giving: boolean }[] = [];
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) parts.push({ geo: m.geometry as THREE.BufferGeometry, giving: /musher/.test(m.name) || /musher/.test(m.parent?.name ?? '') });
    });
    let n = 0, ni = 0;
    for (const p of parts) { n += p.geo.attributes.position.count; ni += p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; }
    const v = new Float32Array(n * 16);
    const index = new Uint32Array(ni);
    let base = 0, k = 0;
    for (const p of parts) {
      const P = p.geo.attributes.position, Nn = p.geo.attributes.normal, C = p.geo.attributes.color;
      for (let i = 0; i < P.count; i++) {
        const o = (base + i) * 16, y = P.getY(i);
        v[o] = P.getX(i); v[o + 1] = y; v[o + 2] = P.getZ(i);
        v[o + 3] = Nn.getX(i); v[o + 4] = Nn.getY(i); v[o + 5] = Nn.getZ(i);
        v[o + 6] = C.getX(i); v[o + 7] = C.getY(i); v[o + 8] = C.getZ(i);
        if (p.giving) {
          // as dogs-sled.ts gives the drawn musher: hips and above sink as the knees go forward
          const t = Math.min(1, Math.max(0, (y - 0.06) / 0.84));
          v[o + 9] = t * t * (3 - 2 * t);
          v[o + 10] = Math.exp(-(((y - 0.5) / 0.24) ** 2));
        }
        v[o + 11] = 1;
        v[o + 13] = 1;
        v[o + 15] = Math.round(C.getW(i) * 8);
      }
      if (p.geo.index) for (let i = 0; i < p.geo.index.count; i++) index[k++] = base + p.geo.index.getX(i);
      else for (let i = 0; i < P.count; i++) index[k++] = base + i;
      base += P.count;
    }
    const geo = new THREE.BufferGeometry();
    const vb = new THREE.InterleavedBuffer(v, 16);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(vb, 3, 0));
    geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(vb, 3, 3));
    geo.setAttribute('aTint', new THREE.InterleavedBufferAttribute(vb, 3, 6));
    geo.setAttribute('aGive', new THREE.InterleavedBufferAttribute(vb, 2, 9));
    geo.setAttribute('aShade', new THREE.InterleavedBufferAttribute(vb, 1, 11));
    geo.setAttribute('aAxis', new THREE.InterleavedBufferAttribute(vb, 3, 12));
    geo.setAttribute('aKind', new THREE.InterleavedBufferAttribute(vb, 1, 15));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    const people = new THREE.Mesh(geo, sledMat);
    people.name = 'abisko-team-people';
    people.frustumCulled = false;
    people.castShadow = true;
    sled.add(people);
    sledGeo.setDrawRange(0, sm.people);
    figureTriangles = ni / 3;
    for (const p of parts) p.geo.dispose();
  }, undefined, () => { /* the drawn figures stay */ });

  // ---- the gangline: straight lengths from the bridle to the leaders ----
  const ROPES = PAIRS + 1;
  const ropeMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  {
    const albedo = vec3(ROPE[0], ROPE[1], ROPE[2]);
    ropeMat.colorNode = albedo;
    ropeMat.emissiveNode = figureLight(env, lamp, albedo);
    ropeMat.maskNode = onStage(half);
  }
  const ropeGeo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0, 0);
  const rope = new THREE.InstancedMesh(ropeGeo, ropeMat, ROPES);
  rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rope.frustumCulled = false;
  object.add(rope);

  // ---- the crossing ----
  /** where each thing rides, metres behind the lead pair's station */
  const dogBack = (i: number) => Math.floor(i / 2) * GAP;
  /** the gangline's knots: before the leaders, then where each pair's tugs meet it */
  const knotBack = (k: number) => (k === 0 ? -LINES.neckTo[0] : (k - 1) * GAP - LINES.tugTo[0]);
  const SLED_BACK = knotBack(PAIRS) + 0.45 + SLED.bridle[0];
  const TAIL_BACK = SLED_BACK - SLED.tail;
  /** seconds until the runners' tails are off the far edge */
  const crossS = (line.length + NOSE + TAIL_BACK + 0.6) / GAIT.speed;

  const wake = createWake(terrain, env, line, {
    speed: GAIT.speed,
    lead0: -NOSE,
    freq: GAIT.freq,
    duty: GAIT.duty,
    dogs: Array.from({ length: COUNT }, (_, i) => ({ back: dogBack(i), side: (i % 2 ? -1 : 1) * LATERAL, size: SIZE[i], phase: STRIDE0[i], swap: !!OTHER_LEAD[i] })),
    falls: FOOTFALLS,
    gauge: SLED.gauge,
    tailBack: TAIL_BACK,
    crossing: crossS,
    snow,
    lamp,
    thin: env.tier >= 3,
  });
  object.add(wake.object);
  /** the team is off the slab; the snow has settled; the marks have gone */
  const GONE = crossS + wake.hang;
  const TOTAL = crossS + wake.fade + 0.5;

  const STILL = env.tier >= 4;
  let last = 0;
  let began = -1;
  /** the run before this one, while its marks may still show */
  let before = -1e4;
  let drawn = false;
  const pt = { x: 0, z: 0, hx: 1, hz: 0 };
  /** a check may hold the crossing at a moment of its own */
  let held: number | null = null;
  const lampAt = new THREE.Vector3(), lampAim = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3(), vp = new THREE.Vector3(), vq = new THREE.Vector3();
  const TAU = Math.PI * 2;
  const knot = (lead: number, k: number, out: THREE.Vector3) => {
    line.at(lead - knotBack(k), pt);
    out.set(pt.x, terrain.heightAt(pt.x, pt.z) + LINE_Y, pt.z);
  };
  const set = (e: number) => {
    const lead = GAIT.speed * e - NOSE;
    const team = e <= crossS;
    if (team !== drawn) { dogs.visible = sled.visible = rope.visible = team; drawn = team; }
    wake.set(e, e + (began - before));
    if (!team) { lamp.set(lampAt, lampAim, 0); return; }
    for (let i = 0; i < COUNT; i++) {
      line.at(lead - dogBack(i), pt);
      const sd = i % 2 ? -1 : 1;
      const x = pt.x - pt.hz * LATERAL * sd, z = pt.z + pt.hx * LATERAL * sd;
      live[i * 8] = x;
      live[i * 8 + 1] = terrain.heightAt(x, z);
      live[i * 8 + 2] = z;
      live[i * 8 + 4] = pt.hx;
      live[i * 8 + 5] = pt.hz;
    }
    liveBuf.needsUpdate = true;
    uStride.value = e * GAIT.freq;

    // the sled rides the ground under its runners, and rocks a little as it glides
    // It swings on its bridle to either side of the dogs' line (dogs-wake.ts swayAt): its runners' heels and
    // their fronts both stand on that curve, so the marks it leaves are exactly where it ran.
    const sSled = lead - SLED_BACK;
    line.at(sSled + SLED.tail, pt);
    const swT = swayAt(sSled + SLED.tail);
    const tx = pt.x - pt.hz * swT, tz = pt.z + pt.hx * swT;
    line.at(sSled + SLED.front, pt);
    const swF = swayAt(sSled + SLED.front);
    const fx = pt.x - pt.hz * swF, fz = pt.z + pt.hx * swF;
    const run = Math.hypot(fx - tx, fz - tz);
    const hx = (fx - tx) / run, hz = (fz - tz) / run;
    const ox = tx - hx * SLED.tail, oz = tz - hz * SLED.tail;
    const y0 = terrain.heightAt(ox, oz);
    const yF = terrain.heightAt(ox + hx * 0.9, oz + hz * 0.9), yB = terrain.heightAt(ox - hx * 1.3, oz - hz * 1.3);
    const pitch = Math.atan2(yF - yB, 2.2) + 0.009 * Math.sin(TAU * 1.9 * e) + 0.005 * Math.sin(TAU * 3.3 * e + 1);
    const roll = 0.013 * Math.sin(TAU * 1.3 * e + 2) + 0.006 * Math.sin(TAU * 2.9 * e);
    vx.set(hx * Math.cos(pitch), Math.sin(pitch), hz * Math.cos(pitch));
    vz.set(-hz, 0, hx);
    vy.crossVectors(vz, vx);
    vz.multiplyScalar(Math.cos(roll)).addScaledVector(vy, Math.sin(roll));
    vy.crossVectors(vz, vx);
    sled.matrix.makeBasis(vx, vy, vz).setPosition(ox, (y0 + yF + yB) / 3 + 0.005 * Math.sin(TAU * 2.3 * e), oz);
    sled.matrixWorldNeedsUpdate = true;
    const give = 0.03 + 0.022 * Math.sin(TAU * 1.15 * e + 0.4) + 0.012 * Math.sin(TAU * 2.6 * e + 1.9);
    uGive.value = give;

    // the lamp at his brow looks where he looks: at the ground just ahead of his leaders. It comes on with the
    // leaders at the edge, so its pool is not on the ice before there is a team to throw it.
    lampAt.set(SLED.lamp[0], SLED.lamp[1] - give, SLED.lamp[2]).applyMatrix4(sled.matrix);
    line.at(lead + AIM_AHEAD, pt);
    lampAim.set(pt.x, terrain.heightAt(pt.x, pt.z), pt.z);
    const arrived = Math.min(1, Math.max(0, (lead + 2.5) / 7));
    lamp.set(lampAt, lampAim, arrived * arrived * (3 - 2 * arrived));
    for (let k = 0; k < PAIRS; k++) {
      line.at(lead - k * GAP, pt);
      lamp.body(k, pt.x, pt.z);
    }
    lamp.body(PAIRS, ox + hx * 0.15, oz + hz * 0.15);

    // the gangline, knot to knot, and the bridle to the sled's bow
    for (let k = 0; k < ROPES; k++) {
      knot(lead, k, vp);
      if (k + 1 < ROPES) knot(lead, k + 1, vq);
      else vq.set(SLED.bridle[0], SLED.bridle[1], 0).applyMatrix4(sled.matrix);
      vx.subVectors(vq, vp);
      vz.set(-vx.z, 0, vx.x).normalize().multiplyScalar(0.014);
      vy.set(0, 0.014, 0);
      rope.setMatrixAt(k, m4.makeBasis(vx, vy, vz).setPosition(vp));
    }
    rope.instanceMatrix.needsUpdate = true;
  };

  const self: Dogs = {
    object,
    get running() { return began >= 0 && (STILL || last - began <= GONE); },
    run() {
      if (self.running) return false;
      before = began >= 0 ? began : -1e4;
      began = last;
      object.visible = true;
      drawn = false;
      dogs.visible = sled.visible = rope.visible = false;
      // the lowest tier is one still: the team is shown where it is in the middle of the lake
      set(STILL ? crossS * 0.5 : 0);
      return true;
    },
    update(dt, t) {
      // a clock that jumps (a tab left and come back to) only moves the crossing on; nothing here integrates
      void dt;
      last = t;
      if (began < 0 || STILL) return;
      // a clock stepped back to before the run shows its first moment
      const e = held ?? Math.max(0, t - began);
      if (e > TOTAL) {
        began = -1;
        object.visible = false;
        return;
      }
      set(e);
    },
  };

  // for the checks: where the team is, and a way to hold the crossing at a moment
  if (typeof window !== 'undefined') {
    const where = (s: number) => { const o = { x: 0, z: 0, hx: 0, hz: 0 }; line.at(s, o); return o; };
    (window as unknown as { __dogs?: unknown }).__dogs = {
      length: line.length,
      seconds: crossS,
      ends: [where(0), where(line.length)],
      triangles: dm.triangles * COUNT + sm.triangles + ROPES * 12,
      parts: { dog: dm.triangles, sled: sm.triangles, get people() { return figureTriangles; }, wake: wake.triangles, lamp: lamp.triangles },
      at: where,
      lead: (e: number) => GAIT.speed * e - NOSE,
      /** hold the crossing e seconds in (null lets it run on); draw a frame afterwards (setView does) */
      hold(e: number | null) { held = e; },
      /** where things are e seconds in: the lead pair's station, the sled's middle, the lamp */
      where(e: number) {
        const lead = GAIT.speed * e - NOSE;
        const a = where(lead), b = where(lead - SLED_BACK);
        return { lead: [a.x, 0.4, a.z], sled: [b.x, 0.6, b.z], lamp: [b.x + b.hx * SLED.lamp[0], SLED.lamp[1], b.z + b.hz * SLED.lamp[0]], heading: [a.hx, a.hz], onSnow: snow(a.x, a.z) };
      },
    };
  }
  return self;
}
