// Lamps and headlights as a road mirrors them. The map in lamplight.ts knows how much light falls on a spot but not from where;
// the stones of a worn road, seen from low down, throw much of it straight on, and draw a long streak toward whoever looks.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, cameraPosition, clamp, dot, float, max, mix, normalize, oneMinus, renderGroup, smoothstep, uniform, uniformArray, vec2, vec3 } from './nodes';
import { lampStrength, type Light } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const MOST = 14, REACH = 170;
const where = Array.from({ length: MOST }, () => new THREE.Vector4()), tone = Array.from({ length: MOST }, () => new THREE.Vector4());
const lampsN = (uniformArray as N)(where, 'vec4').setGroup(renderGroup), tonesN = (uniformArray as N)(tone, 'vec4').setGroup(renderGroup), many = uniform(0, 'int').setGroup(renderGroup) as N;

/** The same lamps for whoever asks what stands before them (finish.ts). */
export const nearLamps = { many, at: (i: N): N => lampsN.element(i), tone: (i: N): N => tonesN.element(i) };

/** What a car shines with: where, which way it faces, and how brightly it is braking. */
export interface Beam { x: number; y: number; z: number; yaw: number; kind: string; lights?: number }

const picked: { d: number; at: [number, number, number]; tone: readonly number[]; much: number; /** a car's: turned this way */ yaw: number | null }[] = [];
const eye = new THREE.Vector3(), ahead = new THREE.Vector3();
/** Choose the ones that matter from here: near, and before the eye rather than behind it, for a streak lies between the two. */
export function chooseGlints(camera: THREE.Camera, lamps: readonly Light[], cars: readonly Beam[], dark: number): void {
  many.value = 0;
  if (dark < 0.02) return;
  camera.getWorldPosition(eye);
  camera.getWorldDirection(ahead);
  picked.length = 0;
  const flat = Math.hypot(ahead.x, ahead.z) || 1, far = (x: number, z: number): number => {
    const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz), along = (dx * ahead.x + dz * ahead.z) / flat;
    return d + Math.max(0, d - along) * 1.3;
  };
  for (const l of lamps) { const d = far(l.x, l.z); if (d < REACH) picked.push({ d, at: [l.x, l.y, l.z], tone: l.tone, much: l.lumen, yaw: null }); }
  for (const c of cars) {
    // the two lamps of a car run into one streak a few metres off; only those whose face is toward the eye
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = eye.x - c.x, dz = eye.z - c.z, d = far(c.x, c.z);
    if (d < REACH * 0.6 && (dx * s + dz * k) > 0.3 * Math.hypot(dx, dz)) picked.push({ d, at: [c.x + s * 2, c.y + 0.68, c.z + k * 2], tone: [1, 0.9, 0.76], much: 1.6, yaw: c.yaw });
  }
  picked.sort((a, b) => a.d - b.d);
  // the last of them comes and goes unseen
  const n = Math.min(MOST, picked.length), end = Math.min(REACH, picked[MOST]?.d ?? REACH);
  for (let i = 0; i < n; i++) {
    const p = picked[i], m = p.much * dark * THREE.MathUtils.smoothstep(end - p.d, 0, end * 0.2);
    where[i].set(...p.at, p.yaw ?? 9);
    tone[i].set(p.tone[0] * m, p.tone[1] * m, p.tone[2] * m, p.yaw === null ? 0 : 1);
  }
  many.value = n;
}

/** Light of all of them thrown on toward the eye from p, a surface that faces n; `shine` from 0, dry and rough, to 1, tar just poured.
 *  A pass over the finished frame says itself where the eye is (`from`), and water how smooth it lies (`film`). */
export const glints = (p0: N, n0: N, shine0: N, from: N = cameraPosition, film: N | null = null): N => (Fn as N)(() => {
  const p = vec3(p0).toVar(), n = vec3(n0).toVar(), sum = vec3(0).toVar(), v = normalize(from.sub(p)).toVar();
  const a = float(film ?? mix(float(0.6), float(0.13), clamp(shine0, 0, 1))).toVar(), a2 = a.mul(a).toVar(), nv = max(dot(n, v), 0.02).toVar();
  // a dry road scatters nearly all of it: of a dipped beam only a faint sheen comes on to the eye, and wet it is the whole streak
  const dry = film ? vec2(1) : mix(vec2(0.55, 0.07), vec2(1), smoothstep(0.75, 1.15, shine0)).toVar();
  If(many.greaterThan(0), () => {
    Loop({ start: 0, end: many, type: 'int' }, ({ i }: { i: N }) => {
      const w = lampsN.element(i).toVar(), c = tonesN.element(i).toVar(), to = w.xyz.sub(p).toVar(), d2 = max(dot(to, to), 0.3).toVar(), l = to.div(d2.sqrt()).toVar();
      const h = normalize(l.add(v)).toVar(), nl = max(dot(n, l), 0).toVar(), nh = clamp(dot(n, h), 0, 1), f = nh.mul(nh).mul(a2.sub(1)).add(1);
      const see = float(0.5).div(max(nl.mul(nv.mul(oneMinus(a2)).add(a)).add(nv.mul(nl.mul(oneMinus(a2)).add(a))), 1e-3));
      // a street lamp is hooded; a headlight throws its light ahead, and low
      const hood = smoothstep(0.10, 0.34, l.y).mul(dry.x), front = smoothstep(0.35, 0.97, l.x.mul(w.w.sin()).add(l.z.mul(w.w.cos())).negate()).mul(2.2).mul(dry.y);
      sum.addAssign(c.rgb.mul(mix(hood, front, c.w)).mul(a2.div(f.mul(f))).mul(see).mul(float(0.04).add(float(0.96).mul(float(1).sub(clamp(dot(v, h), 0, 1)).pow(5)))).mul(nl).div(d2));
    });
  });
  return sum.mul(lampStrength).mul(4.5);
})();
