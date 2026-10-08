// Sand to sea island, the worm toy: the worm and the thumper as geometry. The inspiration is named: the sandworms and
// the thumper of Denis Villeneuve's Dune films. One body of revolution: a ringed hide (plates a third of the body's
// width long, each one's leading edge proud of the plate before it, sand packed in the joints), a thick lip, and a
// gullet lined with rows of thin crystalline teeth leaning inward. Its origin is the middle of the maw at the lip; the
// body hangs down -y from there, long enough that its tail never leaves the sand.
import * as THREE from 'three/webgpu';
import { atan, attribute, cos, float, mix, normalWorld, normalize, positionLocal, saturate, sin, smoothstep, step, transformNormalToView, vec3 } from 'three/tsl';
import { SAND, SAND_BOUNCE, noiseTaps } from './sand';
import type { WormUniforms } from './worm-sand';

export const WORM = {
  /** the maw's radius at the lip, metres (40 m across) */
  mawR: 20,
  bodyR: 19,
  /** one plate of the hide, metres along the body */
  segment: 13,
  /** how far the lip stands above the untouched sand at the top of the breach */
  rise: 125,
  /** body built below the lip */
  length: 215,
  /** the funnel's rim, in maw radii */
  rimK: 1.6,
};

const AROUND = 80;
/** The body's own radius `s` metres below the lip, under its plates: a swell behind the head, then a slow taper. */
export const bodyRadius = (s: number) => {
  const t = Math.min(1, Math.max(0, (s - 34) / 70));
  return WORM.bodyR + 1.5 * Math.exp(-(((s - 17) / 13) ** 2)) - 1.1 * t * t * (3 - 2 * t);
};
/** The body is not a ruled tube: its axis wanders a few metres on the way down. [x, z] at `s` metres below the lip. */
export const bendAt = (s: number): [number, number] => {
  const k = Math.max(0, s) / (Math.max(0, s) + 22);
  return [6.5 * Math.sin(Math.max(0, s) / 46) * k, 4.5 * (1 - Math.cos(Math.max(0, s) / 35)) * k];
};
const HEAD = 5; // metres of lip and collar before the first plate

/** How proud of the body the hide stands `s` metres below the lip, and how much sand is packed there (0..1). */
function plate(s: number): [number, number] {
  const u = ((s - HEAD) / WORM.segment) % 1;
  const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // a rounded band: up over its leading shoulder, a long back that falls a little, down into the joint
  const proud = 1.3 * sm(-0.02, 0.11, u) * (1 - 0.3 * sm(0.15, 0.8, u)) * (1 - sm(0.8, 0.97, u)) - 0.45 * sm(0.84, 0.97, u);
  const joint = Math.min(1, Math.max(0, (u - 0.8) / 0.14)) + (u < 0.02 ? 0.8 : 0);
  return [proud, Math.min(1, joint)];
}

export function createWorm(o: { U: WormUniforms; noise: THREE.Texture }) {
  // the profile, tail to lip up the outside, over the lip, down the gullet: [radius, y, kind, sand]
  // kind 0 the hide, 1 the lip's inside and the gullet, 2 a tooth
  const prof: [number, number, number, number][] = [];
  const rows = [0.985, 0.95, 0.9, 0.85, 0.78, 0.62, 0.45, 0.28, 0.14, 0.09, 0.05, 0.02, 0];
  const plates = Math.floor((WORM.length - HEAD) / WORM.segment);
  for (let k = plates - 1; k >= 0; k--) {
    for (const u of rows) {
      const s = HEAD + (k + u) * WORM.segment;
      const [proud, joint] = plate(s + 1e-4);
      prof.push([bodyRadius(s) + proud, -s, 0, joint]);
    }
  }
  for (const [s, r, sand] of [[4.2, 20.2, 0.5], [3, 20.55, 0.2], [1.8, 20.5, 0.1], [0.8, 20.1, 0.2], [0.25, 19.5, 0.5]]) prof.push([r, -s, 0, sand]);
  prof.push([18.9, 0, 0, 0.7], [18.2, -0.15, 1, 0.5]);
  const gullet = (z: number) => 17.9 - 11.5 * Math.pow(z / 34, 0.8);
  for (let z = 0.8; z <= 34; z += z < 8 ? 1.2 : 2.6) prof.push([gullet(z), -z, 1, 0]);
  prof.push([3, -35.5, 1, 0], [0.01, -36, 1, 0]);

  const P: number[] = [], N: number[] = [], K: number[] = [], I: number[] = [];
  const n = prof.length;
  for (let j = 0; j < n; j++) {
    const a = prof[Math.max(0, j - 1)], b = prof[Math.min(n - 1, j + 1)];
    let nr = b[1] - a[1], ny = -(b[0] - a[0]);
    const l = Math.hypot(nr, ny) || 1;
    nr /= l; ny /= l;
    for (let i = 0; i < AROUND; i++) {
      const phi = (i / AROUND) * Math.PI * 2, c = Math.cos(phi), s = Math.sin(phi);
      const [bx, bz] = bendAt(-prof[j][1]);
      P.push(prof[j][0] * c + bx, prof[j][1], prof[j][0] * s + bz);
      N.push(nr * c, ny, nr * s);
      K.push(prof[j][2], -prof[j][1], prof[j][3]);
    }
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * AROUND + i, b = j * AROUND + ((i + 1) % AROUND), c = a + AROUND, d = b + AROUND;
      I.push(a, c, b, b, c, d);
    }
  }
  // the teeth: needles on the gullet's wall, in rows that thin and shorten going down
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ROWS: [number, number, number][] = [[0.9, 5.2, 0.42], [2.6, 4.8, 0.36], [4.6, 4.4, 0.3], [7, 4.0, 0.26], [9.8, 3.5, 0.2], [13, 3.0, 0.16], [16.8, 2.5, 0.12]];
  ROWS.forEach(([z, len, lean], row) => {
    const rr = gullet(z) + 0.3;
    const count = Math.round((2 * Math.PI * rr) / 1.25);
    for (let k = 0; k < count; k++) {
      const phi = ((k + (row % 2) * 0.5 + (rnd() - 0.5) * 0.3) / count) * Math.PI * 2;
      const c = Math.cos(phi), s = Math.sin(phi);
      const el = lean + (rnd() - 0.5) * 0.16, L = len * (0.8 + rnd() * 0.4), w = 0.3 + rnd() * 0.12;
      const base = new THREE.Vector3(rr * c + bendAt(z)[0], -z, rr * s + bendAt(z)[1]);
      const dir = new THREE.Vector3(-c * Math.cos(el), Math.sin(el), -s * Math.cos(el));
      const t1 = new THREE.Vector3(-s, 0, c), t2 = new THREE.Vector3().crossVectors(dir, t1);
      const apex = base.clone().addScaledVector(dir, L);
      const mid = base.clone().addScaledVector(dir, L * 0.3);
      const corners = [0, 1, 2, 3].map((q) => base.clone().addScaledVector(t1, (q === 0 || q === 3 ? -w : w)).addScaledVector(t2, (q < 2 ? -w : w)));
      for (let q = 0; q < 4; q++) {
        const A = corners[q], B = corners[(q + 1) % 4];
        const nn = new THREE.Vector3().crossVectors(B.clone().sub(A), apex.clone().sub(A)).normalize();
        const flip = nn.dot(A.clone().add(B).multiplyScalar(0.5).sub(mid)) < 0;
        if (flip) nn.negate();
        const v0 = P.length / 3;
        for (const v of flip ? [A, apex, B] : [A, B, apex]) { P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); K.push(2, z, 0); }
        I.push(v0, v0 + 1, v0 + 2);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geometry.setAttribute('wk', new THREE.Float32BufferAttribute(K, 3));
  geometry.setIndex(I);

  const wk = attribute('wk', 'vec3');
  const kind = wk.x, down = wk.y, packed = wk.z;
  const phi = atan(positionLocal.z, positionLocal.x);
  const taps = noiseTaps(o.noise);
  const turn = 64 / (2 * Math.PI); // the bearing in noise cells, one turn of the tile round the body
  // long striations down each plate, and blotches
  const stri = taps.at(phi.mul(turn * 4), down.div(11), 0.21, 0.55);
  const blot = taps.at(phi.mul(turn), down.div(4.5), 0.7, 0.13);
  const fine = taps.at(phi.mul(turn * 12), down.div(1.7), 0.44, 0.9);
  const tone = saturate(stri.x.mul(0.9).add(blot.y.mul(0.8)).add(fine.z.mul(0.5)).add(0.5));
  const hide = mix(vec3(0.4, 0.245, 0.11), vec3(0.7, 0.45, 0.2), tone);
  // sand: packed in the joints for good, and loose on every plate while it comes up out of the dune
  const sandCol = vec3(...SAND.albedo).mul(0.86);
  const lying = smoothstep(0.1, 0.7, normalWorld.y).mul(0.6);
  const loose = o.U.dusted.mul(saturate(blot.z.mul(1.6).add(stri.w).add(0.55)));
  const sandK = saturate(packed.mul(saturate(fine.x.mul(1.2).add(0.85))).add(lying).add(loose));
  const outside = mix(hide, sandCol, sandK);
  const flesh = mix(vec3(0.3, 0.14, 0.075), vec3(0.016, 0.007, 0.005), smoothstep(0, 20, down));
  const tooth = vec3(0.78, 0.76, 0.66);
  const isIn = step(0.5, kind), isTooth = step(1.5, kind);
  const col = mix(mix(outside, flesh, isIn), tooth, isTooth);
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.colorNode = col;
  // the hide is ridged along its length: the striations lean the light a little round the body
  const ridge = fine.x.mul(0.55).add(stri.y.mul(0.5)).mul(float(1).sub(isIn)).mul(float(1).sub(sandK.mul(0.6)));
  m.normalNode = transformNormalToView(normalize(normalWorld.add(vec3(sin(phi).negate(), 0, cos(phi)).mul(ridge))));
  m.roughnessNode = mix(mix(float(0.9), float(0.7), isIn), float(0.28), isTooth);
  m.metalness = 0;
  m.specularIntensity = 0.3;
  // it stands among lit dunes: the same warm bounce the sand's shaded faces get, and a share of the sky
  m.aoNode = float(0.7);
  m.emissiveNode = col.mul(vec3(...SAND_BOUNCE)).mul(mix(float(2.2), float(0.5), isIn));
  const mesh = new THREE.Mesh(geometry, m);
  mesh.name = 'worm';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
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
