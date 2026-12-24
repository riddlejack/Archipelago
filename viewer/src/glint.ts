// Lamps and headlights as a road mirrors them. The map in lamplight.ts knows how much light falls on a spot but not from where;
// the stones of a worn road, seen from low down, throw much of it straight on, and draw a long streak toward whoever looks.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, abs, cameraPosition, clamp, dot, float, length, max, mix, normalize, oneMinus, renderGroup, smoothstep, uniform, uniformArray, vec2, vec3 } from './nodes';
import { lampStrength, type Light } from './lamplight';
import { TELLS, type Pane } from './spill';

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

// ---- And lit boards and shop windows, which are no points but walls of light. The stones of a road lie at all slants round the
// level, and from low down it is enough of them that lie just so: every board draws a broad streak of its own colour toward the eye.
const WALLS = 12, FAR = 220;
const walls = Array.from({ length: WALLS * 3 }, () => new THREE.Vector4()), wallsN = (uniformArray as N)(walls, 'vec4').setGroup(renderGroup), stand = uniform(0, 'int').setGroup(renderGroup) as N;
let shining: Pane[] = [];
export const setSheen = (panes: Pane[]): void => { shining = panes; };
const chosen: { w: number; p: Pane }[] = [];
/** Choose the walls of light that take up most of what is seen round the ground before the eye. */
export function chooseSheen(camera: THREE.Camera, dark: number): void {
  stand.value = 0;
  if (dark < 0.02 || !shining.length) return;
  camera.getWorldPosition(eye);
  camera.getWorldDirection(ahead);
  const flat = Math.hypot(ahead.x, ahead.z) || 1, ax = ahead.x / flat, az = ahead.z / flat, x0 = eye.x + ax * 9, z0 = eye.z + az * 9;
  chosen.length = 0;
  for (const p of shining) {
    const dx = p.x - x0, dz = p.z - z0, d2 = dx * dx + dz * dz, before = dx * p.dz - dz * p.dx; // how far before its face the ground is
    if (d2 > FAR * FAR || before < 0.5) continue;
    const d = Math.sqrt(d2), on = (dx * ax + dz * az) / (d + 1);
    if (on < -0.1) continue;
    const m = Math.max(p.tone[0], p.tone[1], p.tone[2]), w = m * p.wide * (p.high - p.low) * (before / d) * (0.15 + on) / (d2 + 60) * (1 - d / FAR);
    chosen.push({ w, p });
  }
  chosen.sort((a, b) => b.w - a.w);
  const n = Math.min(WALLS, chosen.length), last = chosen[WALLS]?.w ?? 0;
  for (let i = 0; i < n; i++) {
    const { w, p } = chosen[i], k = dark * THREE.MathUtils.smoothstep(w, last, last * 1.5 + 1e-9), c = p.board === undefined ? p.tone : TELLS[p.board] ?? p.tone, g = p.ground ?? 0;
    walls[i * 3].set(p.x, p.z, g + p.low, g + p.high);
    walls[i * 3 + 1].set(p.dx * p.wide / 2, p.dz * p.wide / 2, 0, 0);
    walls[i * 3 + 2].set(c[0] * k, c[1] * k, c[2] * k, 0);
  }
  stand.value = n;
}

/** Their light thrown on toward the eye from p, ground that faces n and whose stones slant by about `a`. For each it is the share of the
 *  stones that lie so that they mirror some spot of it: slants aside between its two ends, and along between its foot and its top. */
export const sheen = (p0: N, n0: N, a0: N): N => (Fn as N)(() => {
  const p = vec3(p0).toVar(), n = vec3(n0).toVar(), a = float(a0).toVar(), sum = vec3(0).toVar(), v = normalize(cameraPosition.sub(p)).toVar();
  const away = normalize(v.xz.negate().add(1e-6)).toVar(), aside = vec2(away.y.negate(), away.x), own = vec2(dot(n.xz, away), dot(n.xz, aside)).div(max(n.y, 0.2)).toVar();
  const slant = (to: N): N => { const l = normalize(to).toVar(); return vec2(dot(l.xz.add(v.xz), away), dot(l.xz.add(v.xz), aside)).div(max(l.y.add(v.y), 0.02)).sub(own).div(a); };
  const upTo = (x: N): N => x.div(x.mul(x).add(1).sqrt()).mul(0.5);
  If(stand.greaterThan(0), () => {
    Loop({ start: 0, end: stand, type: 'int' }, ({ i }: { i: N }) => {
      const m = wallsN.element(i.mul(3)).toVar(), half = wallsN.element(i.mul(3).add(1)).xy.toVar(), c = wallsN.element(i.mul(3).add(2)).rgb, dx = m.xy.sub(p.xz).toVar();
      const before = dx.x.mul(half.y).sub(dx.y.mul(half.x)).div(length(half).max(1e-3)).toVar(), low = max(m.z.sub(p.y), 0.05).toVar(), high = max(m.w.sub(p.y), 0.06).toVar(), mid = low.add(high).mul(0.5);
      If(before.greaterThan(0.05), () => {
        const l = slant(vec3(dx.x.sub(half.x), mid, dx.y.sub(half.y))).toVar(), r = slant(vec3(dx.x.add(half.x), mid, dx.y.add(half.y))).toVar(), b = slant(vec3(dx.x, low, dx.y)).toVar(), t = slant(vec3(dx.x, high, dx.y)).toVar();
        const share = abs(upTo(l.y).sub(upTo(r.y))).mul(abs(upTo(b.x).sub(upTo(t.x))));
        const h = normalize(normalize(vec3(dx.x, mid, dx.y)).add(v)), turned = float(0.04).add(float(0.96).mul(oneMinus(clamp(dot(v, h), 0, 1)).pow(5)));
        // seen from low down one stone stands before the next
        sum.addAssign(c.mul(share).mul(turned).mul(v.y.div(v.y.add(a.mul(0.35)))).mul(smoothstep(0, 1.5, before)));
      });
    });
  });
  return sum.mul(lampStrength).mul(2 / 15);
})();
