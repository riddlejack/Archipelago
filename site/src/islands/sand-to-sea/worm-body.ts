// Sand to sea island, the worm toy: the worm and the thumper as geometry. The inspiration is named: the sandworms and
// the thumper of Denis Villeneuve's Dune films. One mesh, built straight down -y (y = -s, s metres behind the lip) and
// carried in the vertex stage onto the spine (worm-path.ts), whose samples and frames come in a small float texture
// each frame.
//  - The hide: narrow rings of plate, as the films' worm has (4 m behind the head, 5 to 7 m down the body), each rising
//    from the joint under the one ahead of it to a proud, worn trailing edge that overhangs the next, their edges
//    wandering round the body. Each ring is broken round the body into slabs by cracks that run along it, every slab
//    its own tone and its own small tilt; lumps and pits on them; a few long scars gouged across several rings, paler
//    where they have cut the crust. Sand is packed into the joints and the cracks in patches (a full band of it hoops
//    the body like a barrel) and lies on whatever faces up; while it comes out of the dune, loose sand runs off it.
//  - The maw at 1:1: the hide rolls over a thick crusted lip whose crest stands at broken levels; inside, the opening is
//    layered, seven folds stepping down a funnel into the throat, each fold's crest fringed with two staggered rows of
//    fine pale teeth pointing in and down (a baleen of needles, about 1,800), going dark down the throat.
//  - The light: sand-toned, the hide a greyed, darkened sand; under it the lit dunes' warm bounce, strongest where it
//    faces down; where it stands in sand, a coat of sand over the last few metres; at its silhouette, where dust hangs,
//    its edge melts into the dust's colour.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, clamp, cross, dot, exp, float, floor, fract, int, ivec2, max, min, mix, normalize, positionGeometry, positionWorld,
  cameraPosition, saturate, select, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3,
} from 'three/tsl';
import { filteredPulsePeriodic } from '../tsl-helpers';
import { SAND, noiseTaps } from './sand';
import { SPINE } from './worm-path';
import { WORM, coreR } from './worm-shape';
import type { SandSim } from './worm-sim';

const AROUND = 144;
const TAU = Math.PI * 2;
function lcg(seed: number) { let v = seed; return () => ((v = (v * 16807) % 2147483647) / 2147483647); }
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The rings of plate: where each begins (s), how proud its edge stands, how its edge wanders, its slabs round it. */
const PLATES = (() => {
  const rnd = lcg(17);
  const out: { at: number; proud: number; w: number[]; wander: number; slabs: number }[] = [];
  for (let at = 6.5, k = 0; at < WORM.length; k++) {
    out.push({ at, proud: 0.45 + rnd() * 0.55, w: [rnd() * TAU, rnd() * TAU, 1 + Math.floor(rnd() * 3), 4 + Math.floor(rnd() * 4)], wander: 0, slabs: 16 + Math.floor(rnd() * 9) });
    at += k < 6 ? 3.6 + rnd() * 0.9 : 4.8 + rnd() * 1.9;
  }
  out.push({ at: WORM.length + 6, proud: 0.4, w: [0, 0, 1, 4], wander: 0, slabs: 18 });
  for (let k = 1; k < out.length - 1; k++) out[k].wander = Math.min(0.6, 0.16 * Math.min(out[k].at - out[k - 1].at, out[k + 1].at - out[k].at));
  return out;
})();
/** Where the plates' trailing edges are (s), for the pour. */
export const EDGES = PLATES.slice(0, 24).map((p, k) => (PLATES[k + 1]?.at ?? p.at + 5) - 0.4);
const edgeAt = (k: number, phi: number) => {
  const p = PLATES[k];
  return p.at + p.wander * (Math.sin(phi * p.w[2] + p.w[0]) + 0.45 * Math.sin(phi * p.w[3] + p.w[1]));
};

/** The lip's crest stands at broken levels round the maw: slabs of crust a few metres wide, steps between them. */
const crestRnd = lcg(29);
const CREST = Array.from({ length: 23 }, () => (crestRnd() - 0.5) * 1.3);
const crestAt = (phi: number) => {
  const x = (phi / TAU) * CREST.length;
  const i = Math.floor(x), f = x - i;
  const a = CREST[i % CREST.length], b = CREST[(i + 1) % CREST.length];
  return a + (b - a) * sm(0.72, 1, f); // flat slabs, short steep steps
};

/** The inside of the maw: the funnel's radius `s` metres in, and its folds (each a ridge that teeth stand on). */
const FOLDS = [2.3, 4.5, 7.0, 9.9, 13.2, 16.9, 21.0];
const funnelR = (s: number) => 18.3 - 11.2 * Math.pow(Math.max(0, s - 0.8) / 27, 0.85);
const foldR = (s: number) => {
  let d = 0;
  for (const f of FOLDS) { const x = (s - f) / 0.75; d += 1.25 * Math.exp(-x * x) - 0.35 * Math.exp(-(((s - f - 1.1) / 0.6) ** 2)); }
  return funnelR(s) - d;
};
const THROAT = 28;

export function wormUniforms() {
  return {
    /** 0..1 loose sand still lying on the hide (it runs off as the body clears the dune) */
    dusted: uniform(0),
    /** how thick the dust hangs round the body, 0..1 (its edge melts into it) */
    haze: uniform(0),
    /** seconds of the sequence */
    tau: uniform(0),
  };
}
export type BodyUniforms = ReturnType<typeof wormUniforms>;

export interface BodyOptions {
  U: BodyUniforms;
  noise: THREE.Texture;
  sim: SandSim;
  /** the sand simulation's rectangle: node (0, 0) in the world, the distance between nodes; the nodes across and along */
  origin: any;
  size: any;
  sunDir: [number, number, number];
}

export function createWorm(o: BodyOptions) {
  const { U } = o;
  // ---- the spine texture: four rows (position and taper; tangent; the two axes across) of SPINE.count samples
  const spineData = new Float32Array(SPINE.count * 4 * 4);
  const spineTex = new THREE.DataTexture(spineData, SPINE.count, 4, THREE.RGBAFormat, THREE.FloatType);
  spineTex.minFilter = spineTex.magFilter = THREE.NearestFilter;
  spineTex.generateMipmaps = false;
  spineTex.needsUpdate = true;

  // ---- geometry
  const P: number[] = [], N: number[] = [], A: number[] = [], Bq: number[] = [], I: number[] = [];
  /** rows round the body: (phi) => [radius, s, kind, plateU, plateId, joint, lip] */
  type Row = (phi: number) => [number, number, number, number, number, number, number];
  const rows: Row[] = [];
  // the tail end, closed
  rows.push(() => [0.01, WORM.length + 6, 0, 0.5, PLATES.length - 1, 0, 0]);
  const US = [0.985, 0.955, 0.92, 0.86, 0.76, 0.62, 0.47, 0.33, 0.2, 0.1, 0.045, 0.012];
  for (let k = PLATES.length - 2; k >= 0; k--) {
    const p = PLATES[k];
    for (const u of US) {
      rows.push((phi) => {
        const top = edgeAt(k, phi), s = top + u * (edgeAt(k + 1, phi) - top);
        const proud = p.proud * (1 + 0.25 * Math.sin(phi * p.w[2] + p.w[1]));
        // up out of the joint, a long back that stands prouder towards its edge, the edge worn round, the undercut
        const f = -0.4 + (0.4 + proud * (0.25 + 0.75 * sm(0.05, 0.86, u))) * sm(0, 0.06, u) * (1 - sm(0.9, 0.995, u));
        const joint = Math.max(1 - sm(0, 0.08, u), sm(0.9, 0.98, u));
        return [coreR(s) + f, s, 0, u, k, joint, 0];
      });
    }
  }
  // the lip: the hide rolls up over a thick crest (at broken levels) and down into the maw
  const LIP: [number, number, number, number][] = [ // [s, radius, kind, lip share]
    [5.6, 19.9, 0, 0.1], [4.6, 20.35, 0, 0.3], [3.6, 20.8, 0, 0.5], [2.6, 21.15, 0, 0.7], [1.7, 21.38, 0, 0.85], [0.9, 21.45, 0, 1],
    [0.2, 21.25, 0, 1], [-0.35, 20.75, 0, 1], [-0.6, 20.1, 0, 1], [-0.62, 19.5, 1, 1], [-0.4, 18.95, 1, 1], [0.1, 18.55, 1, 0.9], [0.8, 18.35, 1, 0.7],
  ];
  for (const [s0, r0, kind, lip] of LIP) rows.push((phi) => [r0 * (1 + 0.006 * Math.sin(phi * 7 + 1)), s0 + crestAt(phi) * lip * (s0 < 1.2 ? 1 : 0.5), kind, 0, -1, 0, lip]);
  // the folds and the throat
  for (let s = 1.2; s <= THROAT; s += s < 22 ? 0.32 : 0.9) rows.push(() => [foldR(s), s, 1, 0, -1, 0, 0]);
  rows.push(() => [3.2, THROAT + 2.5, 1, 0, -1, 0, 0], () => [0.01, THROAT + 3.5, 1, 0, -1, 0, 0]);

  const nr = rows.length;
  const cols = AROUND + 1;
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < cols; i++) {
      const phi = (i / AROUND) * TAU;
      const [r, s, kind, u, id, joint, lip] = rows[j](phi);
      P.push(r * Math.cos(phi), -s, r * Math.sin(phi));
      A.push(i / AROUND, s, u, kind);
      Bq.push(id, joint, lip, s);
    }
  }
  const at = (j: number, i: number) => { const k = (Math.min(nr - 1, Math.max(0, j)) * cols + ((i + AROUND) % AROUND)) * 3; return new THREE.Vector3(P[k], P[k + 1], P[k + 2]); };
  for (let j = 0; j < nr; j++) {
    for (let i = 0; i < cols; i++) {
      const nn = at(j + 1, i).sub(at(j - 1, i)).cross(at(j, i + 1).sub(at(j, i - 1)));
      if (nn.lengthSq() < 1e-12) nn.set(0, j < nr / 2 ? -1 : 1, 0);
      nn.normalize();
      N.push(nn.x, nn.y, nn.z);
    }
  }
  for (let j = 0; j < nr - 1; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      I.push(a, c, b, b, c, d);
    }
  }
  // the teeth: two staggered rows on each fold's crest, pointing in towards the axis and down the throat; long at the
  // lip, shorter and steeper going down; no two alike, so their tips are a ragged fringe
  const rnd = lcg(7);
  FOLDS.forEach((f, fi) => {
    for (let row = 0; row < 2; row++) {
      const s0 = f - 0.25 + row * 0.42;
      const rr = foldR(s0) + 0.05;
      const count = Math.round((TAU * rr) / 0.62);
      const len = (3.2 - fi * 0.28) * (row ? 0.8 : 1);
      const down = (24 + fi * 5 + row * 6) * (Math.PI / 180);
      for (let k = 0; k < count; k++) {
        const phi = ((k + row * 0.5 + (rnd() - 0.5) * 0.45) / count) * TAU;
        const yaw = (rnd() - 0.5) * 0.24;
        const L = len * (0.6 + rnd() * 0.6), w = 0.13 + rnd() * 0.09;
        const radial = new THREE.Vector3(Math.cos(phi + yaw), 0, Math.sin(phi + yaw));
        const base = new THREE.Vector3(rr * Math.cos(phi), -s0, rr * Math.sin(phi));
        // in towards the axis, and down (-y is down the throat)
        const dir = radial.clone().multiplyScalar(-Math.cos(down)).add(new THREE.Vector3(0, -Math.sin(down), 0)).normalize();
        const bend = radial.clone().multiplyScalar(-Math.cos(down + 0.35)).add(new THREE.Vector3(0, -Math.sin(down + 0.35), 0)).normalize();
        const t1 = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));
        const t2 = new THREE.Vector3().crossVectors(dir, t1).normalize();
        const mid = base.clone().addScaledVector(dir, L * 0.55);
        const tip = mid.clone().addScaledVector(bend, L * 0.45);
        const turn = rnd() * TAU;
        const ringAt = (c: THREE.Vector3, wr: number) => [0, 1, 2].map((q) => c.clone().addScaledVector(t1, wr * Math.cos(turn + q * 2.094)).addScaledVector(t2, wr * Math.sin(turn + q * 2.094)));
        const r0 = ringAt(base, w), r1 = ringAt(mid, w * 0.45);
        const tone = rnd();
        const put = (v: THREE.Vector3, nn: THREE.Vector3, tipK: number) => {
          P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); A.push(phi / TAU, s0, 0, 2); Bq.push(tone, 0, tipK, s0);
        };
        const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ka: number, kb: number, kc: number, centre: THREE.Vector3) => {
          const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
          const mid3 = a.clone().add(b).add(c).multiplyScalar(1 / 3);
          const v0 = P.length / 3;
          if (nn.dot(mid3.sub(centre)) < 0) { nn.negate(); put(a, nn, ka); put(c, nn, kc); put(b, nn, kb); }
          else { put(a, nn, ka); put(b, nn, kb); put(c, nn, kc); }
          I.push(v0, v0 + 1, v0 + 2);
        };
        for (let q = 0; q < 3; q++) {
          const a0 = r0[q], b0 = r0[(q + 1) % 3], a1 = r1[q], b1 = r1[(q + 1) % 3];
          face(a0, b0, b1, 0, 0, 0.55, base.clone().lerp(mid, 0.5));
          face(a0, b1, a1, 0, 0.55, 0.55, base.clone().lerp(mid, 0.5));
          face(a1, b1, tip, 0.55, 0.55, 1, mid.clone().lerp(tip, 0.4));
        }
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geometry.setAttribute('wa', new THREE.Float32BufferAttribute(A, 4));
  geometry.setAttribute('wb', new THREE.Float32BufferAttribute(Bq, 4));
  geometry.setIndex(I);

  // ---- the bend: each vertex carried to its place on the spine, in the plane across the spine there
  const g = positionGeometry;
  const sAlong = g.y.negate();
  const f = sAlong.sub(SPINE.from).div(SPINE.step);
  const i0 = clamp(floor(f), 0, SPINE.count - 2);
  const k = clamp(f.sub(i0), 0, 1);
  const iA = int(i0), iB = int(i0).add(1);
  const row = (r: number) => mix(texture(spineTex).load(ivec2(iA, int(r))), texture(spineTex).load(ivec2(iB, int(r))), k);
  const sp = row(0), tg = normalize(row(1).xyz), nx = normalize(row(2).xyz), bz = normalize(row(3).xyz);
  const taper = sp.w;
  const world = sp.xyz.add(nx.mul(g.x.mul(taper))).add(bz.mul(g.z.mul(taper)));
  const n0 = attribute('normal', 'vec3');
  const bent = varying(normalize(nx.mul(n0.x).add(tg.mul(n0.y)).add(bz.mul(n0.z))));
  const along = varying(tg);
  const roundW = varying(normalize(cross(tg, bent)));
  // how high over the simulated sand this point stands (far over it outside the simulation's rectangle)
  const ni = world.x.sub(o.origin.x).div(o.origin.z), nj = world.z.sub(o.origin.y).div(o.origin.z);
  const inRect = ni.greaterThanEqual(0).and(ni.lessThan(o.size.x.sub(1))).and(nj.greaterThanEqual(0)).and(nj.lessThan(o.size.y.sub(1)));
  const sandY = o.sim.state.load(ivec2(int(clamp(ni.add(0.5), 0, o.size.x.sub(1))), int(clamp(nj.add(0.5), 0, o.size.y.sub(1))))).x;
  const above = varying(select(inRect, world.y.sub(sandY), float(1e4)));

  const wa = attribute('wa', 'vec4'), wb = attribute('wb', 'vec4');
  const aroundU = wa.x, sV = wa.y, plateU = wa.z, kind = wa.w;
  const plateId = wb.x, joint = wb.y, lip = wb.z;
  const isIn = step(0.5, kind).mul(float(1).sub(step(1.5, kind)));
  const isTooth = step(1.5, kind);
  const isHide = float(1).sub(isIn).sub(isTooth);

  // ---- the hide's patterns, in metres round the body (a) and along it (s); every noise turns round the body whole
  const taps = noiseTaps(o.noise);
  const circ = float(TAU).mul(float(WORM.bodyR));
  const aM = aroundU.mul(circ);
  // slabs: each ring broken round the body into 16 to 24 by cracks that run along it, their lines wandering
  const slabs = floor(fract(sin(plateId.mul(12.9898)).mul(43758.5453)).mul(9)).add(16);
  const wander = taps.at(aroundU.mul(64 * 2), sV.div(2.6), 0.13, 0.71).x.mul(0.32);
  const q = aroundU.mul(slabs).add(wander).add(plateId.mul(0.37));
  const slabId = floor(q);
  const crackW = float(0.3).div(circ.div(slabs)); // a crack 30 cm wide, as a share of a slab
  const crack = filteredPulsePeriodic(0, crackW, q.add(crackW.mul(0.5)), 1).mul(isHide).mul(smoothstep(0.05, 0.2, plateU)).mul(float(1).sub(smoothstep(0.86, 0.94, plateU)));
  const h1 = (x: any) => fract(sin(x.mul(127.1)).mul(43758.5453));
  const slabTone = h1(slabId.add(plateId.mul(31.7))).sub(0.5).mul(2);
  const tilt = vec2(h1(slabId.mul(1.7).add(plateId.mul(7.3))).sub(0.5), h1(slabId.mul(2.9).add(plateId.mul(3.1))).sub(0.5)).mul(0.38);
  // lumps (1.6 m) and pits (0.4 m)
  const lumps = taps.at(aroundU.mul(64 * 5), sV.div(1.6), 0.61, 0.29);
  const pits = taps.at(aroundU.mul(64 * 18), sV.div(0.45), 0.29, 0.83);
  const pit = smoothstep(0.32, 0.55, pits.z).mul(isHide);
  // scars: long gouges across several rings
  const srnd = lcg(41);
  let scar: any = float(0);
  for (let n = 0; n < 16; n++) {
    const a0 = srnd() * TAU * WORM.bodyR, s0 = 10 + srnd() * 200, ang = (srnd() - 0.5) * 1.3, len = 14 + srnd() * 40, w = 0.35 + srnd() * 0.8;
    const da = Math.sin(ang), ds = Math.cos(ang);
    // the gap round the body, wrapped to the nearer way round
    const ra = fract(aM.sub(a0).div(circ).add(0.5)).sub(0.5).mul(circ);
    const rs = sV.sub(s0);
    const t = clamp(ra.mul(da).add(rs.mul(ds)), 0, len);
    const dd = vec2(ra.sub(t.mul(da)), rs.sub(t.mul(ds))).length();
    scar = max(scar, float(1).sub(smoothstep(w * 0.4, w, dd)));
  }
  scar = scar.mul(isHide).mul(float(1).sub(lip));

  // ---- colours (linear)
  const sandA = vec3(...SAND.albedo);
  const grey = dot(sandA, vec3(0.2126, 0.7152, 0.0722));
  const hideA = mix(sandA, vec3(grey), 0.5).mul(0.42);
  let hide: any = hideA.mul(float(1).add(slabTone.mul(0.32)).add(lumps.w.mul(0.16))).mul(float(1).sub(pit.mul(0.4)));
  hide = mix(hide, hide.mul(0.3), crack);
  hide = mix(hide, mix(hideA, vec3(grey).mul(0.5), 0.4).mul(1.3), scar.mul(0.8)); // abraded, paler
  // the lip's crust is darker and grittier; the lip's inner roll goes towards the flesh
  hide = mix(hide, hide.mul(0.78), lip.mul(0.6));
  // sand: packed in the joints and cracks in patches, lying on what faces up, loose while it comes out of the dune
  const patchy = smoothstep(-0.15, 0.35, taps.at(aroundU.mul(64 * 3), sV.div(3.5), 0.41, 0.17).y.add(lumps.x.mul(0.4)));
  const upFacing = smoothstep(0.25, 0.75, bent.y);
  const loose = U.dusted.mul(smoothstep(-0.3, 0.3, taps.at(aroundU.mul(64 * 6), sV.div(5).add(U.tau.mul(1.3)), 0.77, 0.47).z.add(0.15)));
  const grain = taps.at(aroundU.mul(64 * 30), sV.div(0.25), 0.51, 0.33).x;
  const sandK = saturate(joint.mul(patchy).mul(0.9).add(crack.mul(patchy).mul(0.7)).add(upFacing.mul(0.55).mul(patchy.mul(0.6).add(0.4))).add(loose.mul(0.85)))
    .mul(isHide).mul(float(1).sub(scar.mul(0.6)));
  const sandC = sandA.mul(0.86).mul(float(1).add(grain.mul(0.12)));
  let outside: any = mix(hide, sandC, sandK);
  // where it stands in the sand: a coat of sand over the last few metres, broken at its top
  const coat = float(1).sub(smoothstep(0.5, 4.5, above.add(lumps.y.mul(1.4))));
  outside = mix(outside, sandA.mul(0.9), coat.mul(isHide.add(isIn.mul(0.5))));
  // inside: the folds dark grey-brown with a little blood in them, going black down the throat
  const depthIn = max(sV, 0);
  const fleshA = mix(vec3(0.13, 0.07, 0.05), vec3(0.075, 0.04, 0.03), saturate(taps.at(aroundU.mul(64 * 4), sV.div(0.8), 0.19, 0.91).y.add(0.5)));
  const flesh = fleshA.mul(exp(depthIn.div(-9)).mul(0.9).add(0.1)).mul(mix(float(1), float(0.55), lip));
  // teeth: pale and glassy, amber at the root
  const tipK = wb.z;
  const toothA = mix(vec3(0.42, 0.32, 0.19), vec3(0.78, 0.73, 0.6), smoothstep(0.1, 0.8, tipK)).mul(wb.x.mul(0.2).add(0.85)).mul(exp(depthIn.div(-26)));
  const col = mix(mix(outside, flesh, isIn), toothA, isTooth);

  // ---- normal: the plates' own form, each slab tilted, lumps, a crease in the cracks, the scar's walls
  const crease = crack.mul(0.6);
  const bump = roundW.mul(lumps.x.mul(0.22).add(tilt.x).add(crease)).add(along.mul(lumps.z.mul(0.18).add(tilt.y))).mul(isHide);
  const nWorld = normalize(bent.add(bump).add(roundW.mul(taps.at(aroundU.mul(64 * 4), sV.div(0.7), 0.09, 0.37).x.mul(0.25)).mul(isIn)));

  const m = new THREE.MeshPhysicalNodeMaterial();
  m.positionNode = world;
  m.colorNode = col;
  m.normalNode = transformNormalToView(nWorld);
  m.roughnessNode = mix(mix(float(0.92), float(0.55), isIn), float(0.32), isTooth);
  m.metalness = 0;
  m.specularIntensityNode = mix(mix(float(0.18), float(0.45), isIn), float(0.7), isTooth);
  // the light under it: the lit dunes' warm bounce, strongest where it faces down; deep in the maw, little of any of it
  const down = saturate(nWorld.y.negate().mul(0.6).add(0.4));
  const deepK = exp(depthIn.div(-6)).mul(isIn.add(isTooth)).add(isHide);
  m.aoNode = mix(float(0.75), float(0.35), isIn.add(isTooth).mul(0.7)).mul(deepK.mul(0.85).add(0.15));
  const bounce = vec3(0.075, 0.034, 0.008).mul(down).mul(deepK);
  // the teeth pass light: their sunward side glows a little in the throat's shade
  const glow = col.mul(0.05).mul(isTooth).mul(deepK);
  // the silhouette melts into the dust that hangs round it
  const V = normalize(cameraPosition.sub(positionWorld));
  const edge = smoothstep(0.55, 0.95, float(1).sub(abs(dot(nWorld, V))));
  const melt = edge.mul(U.haze).mul(float(1).sub(smoothstep(30, 90, above))).mul(isHide);
  m.emissiveNode = col.mul(bounce).add(glow).add(vec3(0.5, 0.33, 0.16).mul(melt).mul(0.28));
  m.colorNode = mix(col, col.mul(0.4), melt.mul(0.5));
  const mesh = new THREE.Mesh(geometry, m);
  mesh.name = 'worm';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  /** Hand the spine (worm-path.ts spineAt) to the GPU. */
  const setSpine = (pos: Float32Array, tan: Float32Array, nrm: Float32Array, bin: Float32Array) => {
    const n = SPINE.count * 4;
    spineData.set(pos, 0); spineData.set(tan, n); spineData.set(nrm, 2 * n); spineData.set(bin, 3 * n);
    spineTex.needsUpdate = true;
  };
  const dispose = () => spineTex.dispose();
  return { mesh, setSpine, dispose };
}

/** The thumper: a slender stake two metres tall, a foot flange on the sand, and a weight on a rod that pumps. */
export function createThumper() {
  const v = (r: number, y: number) => new THREE.Vector2(r, y);
  const body = new THREE.LatheGeometry([
    v(0.001, -0.75), v(0.03, -0.62), v(0.034, -0.02), v(0.17, -0.02), v(0.17, 0.03), v(0.085, 0.05), v(0.07, 0.16),
    v(0.07, 0.62), v(0.09, 0.64), v(0.09, 0.7), v(0.07, 0.72), v(0.07, 1.18), v(0.1, 1.22), v(0.115, 1.3), v(0.115, 1.52),
    v(0.09, 1.56), v(0.04, 1.58), v(0.028, 1.6), v(0.028, 1.98), v(0.001, 1.98),
  ], 20);
  const weight = new THREE.LatheGeometry([v(0.03, 0), v(0.12, 0.02), v(0.13, 0.08), v(0.13, 0.3), v(0.1, 0.34), v(0.03, 0.35)], 20);
  const m = new THREE.MeshStandardNodeMaterial({ color: new THREE.Color().setRGB(0.1, 0.095, 0.09), roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide });
  m.emissiveNode = vec3(0.008, 0.006, 0.004); // the dunes' bounce on its shaded side
  const group = new THREE.Group();
  const stake = new THREE.Mesh(body, m);
  const head = new THREE.Mesh(weight, m);
  stake.castShadow = head.castShadow = true;
  stake.receiveShadow = head.receiveShadow = true;
  group.add(stake, head);
  group.name = 'thumper';
  /** `lift` 0..1: the weight's height on its rod. */
  const pump = (lift: number) => { head.position.y = 1.58 + lift * 0.3; };
  pump(0);
  return { group, pump };
}
