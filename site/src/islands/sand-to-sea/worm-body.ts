// Sand to sea island, the worm toy: the worm and the thumper as geometry. The inspiration is named: the sandworms and
// the thumper of Denis Villeneuve's Dune films. One mesh, built straight and bent in the vertex stage along a spine:
//  - a thick lip the hide rolls into, its crown uneven, round a gullet that goes dark;
//  - rows of long thin teeth on the gullet's wall, a thousand of them, leaning in over the throat (the first rows stand
//    a little proud of the lip, so the mouth has bristles from the side as well);
//  - a hide of plates of uneven length, short behind the head, each one's skirt lapping the next like a snake's
//    scales, their edges wandering round the body, sand packed in the joints; a shoulder behind the head and a taper.
// The spine: it never stands plumb. A lean about the place it crosses the sand, a slow wander that belongs to the body
// (so the hole shifts as the body slides through it), and a cant of the head. Its origin is the middle of the maw at
// the lip; the body hangs down -y from there, long enough that its tail never leaves the sand.
import * as THREE from 'three/webgpu';
import { atan, attribute, cos, cross, float, max, mix, normalize, positionGeometry, saturate, sin, smoothstep, step, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { SAND, SAND_BOUNCE, noiseTaps } from './sand';
import type { WormUniforms } from './worm-sand';

export const WORM = {
  /** the maw's radius at the lip, metres (40 m across; the lip's crest stands at 22.8) */
  mawR: 20,
  bodyR: 19,
  /** how far the lip stands above the untouched sand at the top of the breach */
  rise: 125,
  /** body built below the lip */
  length: 215,
  /** the funnel's rim, in maw radii */
  rimK: 1.6,
  /** how far the first teeth stand above the lip */
  crown: 5,
};

const AROUND = 96;
const HEAD = 9; // metres of lip and neck before the first plate
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The body under its plates `s` metres below the lip: a neck under the lip, a shoulder behind it, then a taper. */
const core = (s: number) => WORM.bodyR + 2.2 * Math.exp(-(((s - 32) / 18) ** 2)) - 2.6 * sm(50, 170, s);
/** The body's outline `s` metres below the lip, for the hole in the sand: the plates' mean, and the lip's crest. */
export const bodyRadius = (s: number) => core(s) + 0.55 + 3.3 * Math.exp(-(((s - 3.2) / 4) ** 2));

/** The head cants over this many metres of body. */
const CANT_OVER = 55;
/** The body's own wander: [x, z] at `s` metres below the lip. */
export const bendAt = (s: number): [number, number] => {
  const q = Math.max(0, s), k = q / (q + 30);
  return [8 * Math.sin(q / 44) * k, 6 * (1 - Math.cos(q / 36)) * k];
};
/** Where the spine is, [x, z] from the thumper, `h` metres above the untouched sand and `s` metres below the lip. */
export const spineAt = (h: number, s: number, lean: { x: number; y: number }, cant: { x: number; y: number }): [number, number] => {
  const b = bendAt(s), m = Math.max(0, CANT_OVER - s), k = (m * m) / (2 * CANT_OVER);
  return [lean.x * h + b[0] + cant.x * k, lean.y * h + b[1] + cant.y * k];
};
/** The same in the shader. */
export function spineNode(U: WormUniforms, h: any, s: any): any {
  const q = max(s, 0), k = q.div(q.add(30));
  const bend = vec2(sin(q.div(44)).mul(8), float(1).sub(cos(q.div(36))).mul(6)).mul(k);
  const m = max(float(CANT_OVER).sub(s), 0);
  return U.lean.mul(h).add(bend).add(U.cant.mul(m.mul(m).div(2 * CANT_OVER)));
}

function lcg(seed: number) { let v = seed; return () => ((v = (v * 16807) % 2147483647) / 2147483647); }

/** The plates: where each begins (metres below the lip), how proud its skirt stands, its tone, and how its edge
 *  wanders round the body (never by more than a fifth of the shorter plate beside it). */
const PLATES = (() => {
  const rnd = lcg(11);
  const out: { at: number; proud: number; tone: number; w: number[]; wander: number }[] = [];
  for (let at = HEAD, k = 0; at < WORM.length; k++) {
    out.push({ at, proud: 0.3 + rnd() * rnd() * 1.5, tone: rnd() * 2 - 1, w: [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3, 1 + Math.floor(rnd() * 3), 4 + Math.floor(rnd() * 4)], wander: 0 });
    at += k < 3 ? 4 + rnd() * 2.5 : 5 + rnd() * rnd() * 14 + (k % 4 === 0 ? 4 : 0);
  }
  out.push({ at: WORM.length + 8, proud: 0.6, tone: 0, w: [0, 0, 0, 1, 4], wander: 0 });
  for (let k = 1; k < out.length - 1; k++) out[k].wander = Math.min(1.5, 0.2 * Math.min(out[k].at - out[k - 1].at, out[k + 1].at - out[k].at));
  return out;
})();
/** Where the skirts are, metres below the lip (sand pours from them). */
export const SKIRTS = PLATES.slice(1, 12).map((p) => p.at);
const edgeAt = (k: number, phi: number) => {
  const p = PLATES[k];
  return p.at + p.wander * (Math.sin(phi * p.w[3] + p.w[0]) + 0.45 * Math.sin(phi * p.w[4] + p.w[1]));
};

/** The lip from the first joint over its crest and down its inside: [metres below the lip's top, radius, sand, lip]. */
const LIP_OUT: [number, number, number, number][] = [
  [8.4, 19.5, 0.5, 0.15], [7.4, 20.3, 0.3, 0.4], [6.3, 21.3, 0.15, 0.7], [5.2, 22.15, 0.1, 0.9], [4.1, 22.65, 0.08, 1], [3.2, 22.8, 0.08, 1],
  [2.2, 22.6, 0.12, 1], [1.3, 22.0, 0.2, 1], [0.6, 21.1, 0.35, 1], [0.15, 20.0, 0.5, 1],
];
const LIP_IN: [number, number][] = [[0.3, 18.9], [1.0, 18.1], [2.2, 17.6], [3.8, 17.4]];
const LIP_DEEP = 3.8;
const gullet = (z: number) => 17.4 - 11.4 * Math.pow(Math.max(0, z - LIP_DEEP) / 31, 0.8);
/** The gullet's wall `z` metres below the lip's top. */
const wall = (z: number) => {
  if (z >= LIP_DEEP) return gullet(z);
  let a: [number, number] = [0, 19.6];
  for (const b of LIP_IN) { if (z <= b[0]) return a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]); a = b; }
  return 17.4;
};

export function createWorm(o: { U: WormUniforms; noise: THREE.Texture }) {
  const { U } = o;
  // rows from the tail to the lip up the outside, over the lip, down the gullet. Each gives, at a bearing,
  // [radius, y, kind, sand, tone, under, lip]: kind 0 the hide, 1 the lip's inside and the gullet (2 is a tooth).
  type Row = (phi: number) => [number, number, number, number, number, number, number];
  const rows: Row[] = [];
  const US = [0.985, 0.96, 0.93, 0.86, 0.72, 0.55, 0.38, 0.22, 0.11, 0.05, 0.02, 0];
  for (let k = PLATES.length - 2; k >= 0; k--) {
    const p = PLATES[k];
    for (const u of k === PLATES.length - 2 ? [1, ...US] : US) {
      rows.push((phi) => {
        const top = edgeAt(k, phi), s = top + u * (edgeAt(k + 1, phi) - top);
        const proud = p.proud * (1 + 0.3 * Math.sin(phi * p.w[3] + p.w[2]));
        // up out of the joint, a long back that stands prouder towards its skirt, and the skirt's undercut
        const f = -0.35 + (0.35 + proud * (0.3 + 0.7 * sm(0.07, 0.84, u))) * sm(0, 0.07, u) * (1 - sm(0.935, 1, u));
        const joint = Math.max(1 - sm(0, 0.06, u), sm(0.93, 0.99, u));
        return [core(s) + f, -s, 0, joint, p.tone, Math.max(1 - sm(0.02, 0.2, u), sm(0.9, 0.97, u)), 0];
      });
    }
  }
  // the crown is uneven: the lip stands higher and thicker in places
  const crownY = (phi: number) => 0.5 * Math.sin(phi * 3 + 1.2) + 0.4 * Math.sin(phi * 7 + 4) * Math.sin(phi + 0.6) + 0.3 * Math.sin(phi * 13 + 2) + 0.15 * Math.sin(phi * 23);
  const crownR = (phi: number) => 1 + 0.012 * Math.sin(phi * 7 + 3) + 0.006 * Math.sin(phi * 17);
  for (const [s, r, sand, lip] of LIP_OUT) rows.push((phi) => [r * (1 + (crownR(phi) - 1) * lip), -s + crownY(phi) * lip * lip, 0, sand, 0, 0, lip]);
  for (const [z, r] of LIP_IN) rows.push((phi) => [r * crownR(phi), -z + crownY(phi) * (1 - z / LIP_DEEP), 1, z < 1 ? 0.4 : 0.1, 0, 0, 1 - z / 4]);
  for (let z = 5; z <= 34; z += z < 10 ? 1.3 : 2.6) rows.push(() => [gullet(z), -z, 1, 0, 0, 0, 0]);
  rows.push(() => [3, -35.5, 1, 0, 0, 0, 0], () => [0.01, -36, 1, 0, 0, 0, 0]);

  const P: number[] = [], N: number[] = [], K: number[] = [], Q: number[] = [], I: number[] = [];
  const n = rows.length;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < AROUND; i++) {
      const phi = (i / AROUND) * Math.PI * 2;
      const v = rows[j](phi);
      P.push(v[0] * Math.cos(phi), v[1], v[0] * Math.sin(phi));
      K.push(v[2], -v[1], v[3]);
      Q.push(v[4], v[5], v[6]);
    }
  }
  // normals from the surface itself (the edges wander, so no ring is a circle of one height)
  const at = (j: number, i: number) => { const k = (Math.min(n - 1, Math.max(0, j)) * AROUND + ((i + AROUND) % AROUND)) * 3; return new THREE.Vector3(P[k], P[k + 1], P[k + 2]); };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < AROUND; i++) {
      const nn = at(j + 1, i).sub(at(j - 1, i)).cross(at(j, i + 1).sub(at(j, i - 1))).normalize();
      N.push(nn.x, nn.y, nn.z);
    }
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < AROUND; i++) {
      const a = j * AROUND + i, b = j * AROUND + ((i + 1) % AROUND), c = a + AROUND, d = b + AROUND;
      I.push(a, c, b, b, c, d);
    }
  }
  // the teeth: three-sided needles on the gullet's wall in staggered rows, long and steep at the lip, shorter and
  // flatter going down; no two alike in length or bearing, so their tips are a ragged ring and not a saw
  const rnd = lcg(7);
  const ROWS: [number, number, number][] = [
    [0.9, 7.6, 0.72], [2.0, 7.2, 0.62], [3.2, 6.8, 0.52], [4.6, 6.2, 0.42], [6.2, 5.6, 0.33], [8.2, 5.0, 0.26], [10.6, 4.3, 0.19], [13.4, 3.7, 0.13],
    [16.7, 3.1, 0.09], [20.4, 2.5, 0.05],
  ];
  ROWS.forEach(([z, len, lift], row) => {
    const rr = wall(z) + 0.3;
    const count = Math.round((2 * Math.PI * rr) / 0.8);
    for (let k = 0; k < count; k++) {
      const phi = ((k + (row % 2) * 0.5 + (rnd() - 0.5) * 0.5) / count) * Math.PI * 2;
      const yaw = phi + (rnd() - 0.5) * 0.26;
      const el = lift + (rnd() - 0.5) * 0.2, L = len * (0.62 + rnd() * 0.6), w = 0.2 + rnd() * 0.13;
      const base = new THREE.Vector3(rr * Math.cos(phi), -z + crownY(phi) * Math.max(0, 1 - z / LIP_DEEP), rr * Math.sin(phi));
      const dir = new THREE.Vector3(-Math.cos(yaw) * Math.cos(el), Math.sin(el), -Math.sin(yaw) * Math.cos(el));
      const t1 = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw)), t2 = new THREE.Vector3().crossVectors(dir, t1);
      const apex = base.clone().addScaledVector(dir, L);
      const mid = base.clone().addScaledVector(dir, L * 0.3);
      const turn = rnd() * 6.3;
      const corners = [0, 1, 2].map((q) => base.clone().addScaledVector(t1, w * Math.cos(turn + q * 2.094)).addScaledVector(t2, w * Math.sin(turn + q * 2.094)));
      const tone = rnd();
      for (let q = 0; q < 3; q++) {
        const A = corners[q], B = corners[(q + 1) % 3];
        const nn = new THREE.Vector3().crossVectors(B.clone().sub(A), apex.clone().sub(A)).normalize();
        const flip = nn.dot(A.clone().add(B).multiplyScalar(0.5).sub(mid)) < 0;
        if (flip) nn.negate();
        const v0 = P.length / 3;
        for (const v of flip ? [A, apex, B] : [A, B, apex]) { P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z); K.push(2, z, 0); Q.push(tone, 0, v === apex ? 1 : 0); }
        I.push(v0, v0 + 1, v0 + 2);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geometry.setAttribute('wk', new THREE.Float32BufferAttribute(K, 3));
  geometry.setAttribute('wq', new THREE.Float32BufferAttribute(Q, 3));
  geometry.setIndex(I);

  // the bend: every vertex is carried to its own place on the spine, in the plane across the spine there
  const g = positionGeometry;
  const down0 = g.y.negate();
  const h = U.lipY.sub(U.groundY).add(g.y);
  const here = spineNode(U, h, down0);
  const slope = spineNode(U, h.add(1), down0.sub(1)).sub(spineNode(U, h.sub(1), down0.add(1))).mul(0.5);
  const T = normalize(vec3(slope.x, 1, slope.y));
  const Nx = normalize(vec3(1, 0, 0).sub(T.mul(T.x)));
  const Bz = cross(Nx, T);
  const n0 = attribute('normal', 'vec3');
  const bent = varying(normalize(Nx.mul(n0.x).add(T.mul(n0.y)).add(Bz.mul(n0.z))));
  const around = varying(Bz.mul(cos(atan(g.z, g.x))).sub(Nx.mul(sin(atan(g.z, g.x))))); // round the body, in the world
  const along = varying(T);

  const wk = attribute('wk', 'vec3'), wq = attribute('wq', 'vec3');
  const kind = wk.x, down = wk.y, packed = wk.z;
  const phi = atan(g.z, g.x);
  const taps = noiseTaps(o.noise);
  const turn = 64 / (2 * Math.PI); // the bearing in noise cells, one turn of the tile round the body
  // long striations down each plate, blotches, fine grain, and wrinkles that run round the body
  const stri = taps.at(phi.mul(turn * 3), down.div(4.2), 0.21, 0.55);
  const blot = taps.at(phi.mul(turn), down.div(4.5), 0.7, 0.13);
  const fine = taps.at(phi.mul(turn * 9), down.div(0.8), 0.44, 0.9);
  const wrinkle = taps.at(phi.mul(turn * 2), down.div(0.9), 0.09, 0.37);
  const isIn = step(0.5, kind), isTooth = step(1.5, kind);
  const lip = wq.z.mul(float(1).sub(isTooth));
  const tone = saturate(stri.x.mul(0.45).add(blot.y.mul(0.8)).add(fine.z.mul(0.35)).add(wq.x.mul(0.25)).add(0.5));
  // scars: the deepest striations are dark cracks
  const crack = smoothstep(0.3, 0.62, stri.z.mul(0.7).add(fine.x.mul(0.45))).mul(float(1).sub(isIn));
  let hide: any = mix(vec3(0.3, 0.19, 0.095), vec3(0.6, 0.4, 0.2), tone);
  hide = hide.mul(float(1).sub(crack.mul(0.35)));
  // sand: packed in the joints for good, and loose on every plate while it comes up out of the dune
  const sandCol = vec3(...SAND.albedo).mul(0.86);
  const lying = smoothstep(0.1, 0.7, bent.y).mul(0.6);
  const loose = U.dusted.mul(saturate(blot.z.mul(1.6).add(stri.w).add(0.55)));
  // (the joints hold it in patches, in the skirt's shade: a full band of bright sand would hoop the body like a barrel)
  const sandK = saturate(packed.mul(smoothstep(-0.25, 0.45, blot.x.add(fine.x.mul(0.5)))).mul(0.75).add(lying).add(loose)).mul(float(1).sub(crack.mul(0.5)));
  const outside = mix(hide, sandCol, sandK).mul(float(1).sub(wq.y.mul(0.5)));
  // inside: the lip's wet red-brown folds, going to black down the gullet
  const folds = saturate(fine.y.mul(0.9).add(stri.y.mul(0.6)).add(0.5));
  const flesh = mix(mix(vec3(0.34, 0.16, 0.085), vec3(0.2, 0.085, 0.045), folds), vec3(0.014, 0.006, 0.004), smoothstep(1.5, 17, down));
  // teeth: pale and glassy, amber at the root
  const tooth = mix(vec3(0.6, 0.5, 0.33), vec3(0.94, 0.92, 0.82), smoothstep(0, 0.5, wq.z)).mul(wq.x.mul(0.2).add(0.85));
  const col = mix(mix(outside, flesh, isIn), tooth, isTooth);
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.positionNode = vec3(here.x, h, here.y).add(Nx.mul(g.x)).add(Bz.mul(g.z));
  m.colorNode = col;
  // the hide is ridged along its length and wrinkled across it; the lip is creased where the hide rolls in
  const soft = float(1).sub(isTooth).mul(float(1).sub(sandK.mul(0.6).mul(float(1).sub(isIn))));
  const ridge = fine.x.mul(0.55).add(stri.y.mul(0.5)).add(crack.mul(0.5)).mul(mix(float(1), float(1.5), lip)).mul(soft);
  const crease = wrinkle.x.mul(0.5).add(blot.w.mul(0.2)).mul(float(1).sub(lip.mul(0.6))).mul(soft).mul(float(1).sub(isIn));
  m.normalNode = transformNormalToView(normalize(bent.add(around.mul(ridge)).add(along.mul(crease))));
  m.roughnessNode = mix(mix(float(0.95), float(0.62), isIn), float(0.2), isTooth);
  m.metalness = 0;
  m.specularIntensityNode = mix(float(0.12), float(0.6), isTooth);
  // it stands among lit dunes: the same warm bounce the sand's shaded faces get, and a share of the sky; the teeth
  // take more of it than their colour would (light comes through them), so the ring of them is pale in the lip's shade
  m.aoNode = float(0.7);
  m.emissiveNode = col.mul(vec3(...SAND_BOUNCE)).mul(mix(mix(float(2.2), float(0.5), isIn), float(7), isTooth));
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
