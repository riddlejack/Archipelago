// Flags: the pole, and the cloth in the day's own wind. In a calm it hangs down its pole in folds; from about a gentle breeze it lifts, and in a
// strong one it stands out and snaps. Where they fly: photocopy/flags.py, and whoever tells a `flag` in a place file.
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, clamp, cos, cross, float, floor, length, max, mix, mod, normalize, oneMinus, positionGeometry, select, sin, renderGroup, smoothstep, sqrt, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { solid } from './casters';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** The tip of the pole, the way it points, its length, how wide the cloth is, and whose it is. */
export type FlagRow = [x: number, y: number, z: number, dx: number, dy: number, dz: number, long: number, wide: number, country: string];
/** how high a cloth is to its width, where it is not two to three */
const HIGH: Record<string, number> = { us: 0.6, ca: 0.5, gb: 0.6, ch: 1, va: 1, au: 0.5, nz: 0.5, be: 0.87, dk: 0.757, no: 0.727, se: 0.625, fi: 0.611, de: 0.6, br: 0.7, mx: 0.571, ie: 0.5, hu: 0.5, is: 0.72, qa: 0.393, il: 0.727, pl: 0.625, ar: 0.625 };
const CELL = [512, 320] as const;

export class Flags {
  readonly group = new THREE.Group();
  readonly count: number;
  /** resolves when their colours are there */
  readonly here: Promise<void>;

  private readonly time = uniform(0).setGroup(renderGroup) as N;

  constructor(rows: FlagRow[], sky: Sky) {
    this.group.name = 'flags';
    this.count = rows.length;
    if (!rows.length) { this.here = Promise.resolve(); return; }
    const time = this.time;
    const kinds = [...new Set(rows.map((r) => r[8]))], cols = Math.ceil(Math.sqrt(kinds.length)), lines = Math.ceil(kinds.length / cols), cv = new OffscreenCanvas(CELL[0] * cols, CELL[1] * lines), g = cv.getContext('2d')!;
    const tex = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    this.here = Promise.all(kinds.map(async (k, i) => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}flags/${k}.webp`);
        if (r.ok) g.drawImage(await createImageBitmap(await r.blob()), (i % cols) * CELL[0], Math.floor(i / cols) * CELL[1], CELL[0], CELL[1]);
      } catch { /* a bare pole then */ }
    })).then(() => { tex.needsUpdate = true; });

    const at: number[] = [], way: number[] = [], own: number[] = [];
    rows.forEach((r, i) => { at.push(r[0], r[1], r[2], r[6]); way.push(r[3], r[4], r[5], r[7]); own.push(kinds.indexOf(r[8]), HIGH[r[8]] ?? 0.667, (i * 0.618) % 1); });
    const sets = (geo: THREE.BufferGeometry): THREE.InstancedBufferGeometry => {
      const o = new THREE.InstancedBufferGeometry();
      o.index = geo.index; for (const k of ['position', 'normal', 'uv']) o.setAttribute(k, geo.attributes[k]);
      o.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); o.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(way), 4)); o.setAttribute('own', new THREE.InstancedBufferAttribute(new Float32Array(own), 3));
      o.instanceCount = rows.length;
      return o;
    };
    const tip = attribute('at', 'vec4') as N, dir = attribute('way', 'vec4') as N, mine = attribute('own', 'vec3') as N;

    // the pole, thinner toward its tip, with a gilded ball on it
    const pole = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.2 });
    solid(pole);
    const line = new THREE.LatheGeometry([[0.5, 0], [0.5, 0.96], [0.3, 0.985], [0.9, 0.988], [1.35, 0.993], [0.9, 0.998], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 8), thick = tip.w.mul(0.008).add(0.022) as N;
    const side = normalize(cross(dir.xyz, select(dir.y.abs().greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0)))) as N, over = cross(dir.xyz, side) as N, p = positionGeometry as N, slim = mix(thick, thick.mul(0.55), p.y) as N;
    pole.positionNode = tip.xyz.add(dir.xyz.mul(p.y.sub(1).mul(tip.w).add(0.12))).add(side.mul(p.x).add(over.mul(p.z)).mul(slim));
    const pn = attribute('normal', 'vec3') as N;
    pole.normalNode = normalize(cameraViewMatrix.mul(vec4(varying(side.mul(pn.x).add(over.mul(pn.z)).add(dir.xyz.mul(pn.y))) as N, 0)).xyz);
    const top = varying(p.y) as N;
    pole.colorNode = mix(vec3(0.62, 0.62, 0.60), vec3(0.75, 0.48, 0.12), smoothstep(0.984, 0.987, top));
    const poles = new THREE.Mesh(sets(line), pole);

    // the cloth: `u` from the pole outward, `v` up the hoist
    const cloth = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
    solid(cloth);
    const q = uv() as N, u = q.x as N, v = q.y as N, wide = dir.w as N, high = wide.mul(mine.y) as N, gust = sin(time.mul(0.31).add(mine.z.mul(40)).add(tip.x.mul(0.02))).mul(0.5).add(sin(time.mul(0.83).add(mine.z.mul(17))).mul(0.3)) as N;
    const blow = length(sky.wind) as N, felt = max(0, blow.mul(gust.mul(0.35).add(1))) as N, lift = smoothstep(0.8, 7.5, felt) as N;
    // the way it flies turns a little with each gust; from a wall it cannot go into it
    const turn = gust.mul(0.22).add(mine.z.sub(0.5).mul(0.2)) as N, w0 = normalize(sky.wind.add(vec2(0.001, 0))) as N, w1 = vec2(w0.x.mul(cos(turn)).sub(w0.y.mul(sin(turn))), w0.x.mul(sin(turn)).add(w0.y.mul(cos(turn)))) as N;
    const out = vec2(dir.x, dir.z) as N, into = max(0, w1.dot(out).negate()).mul(select(length(out).greaterThan(0.2), float(1.6), float(0))) as N, fly = normalize(w1.add(out.mul(into)).add(out.mul(0.15))) as N;
    const droop = oneMinus(lift).mul(1.36).add(0.07) as N, ahead = vec3(fly.x, 0, fly.y) as N, along = ahead.mul(cos(droop)).sub(vec3(0, 1, 0).mul(sin(droop))) as N, across = vec3(fly.y.negate(), 0, fly.x) as N;
    // waves run out along it, larger toward the free end; hanging, it lies in folds that hardly move
    const speed = felt.mul(0.9).add(1.2) as N, k = 5.4 as unknown as N, far = u.mul(wide) as N, a1 = far.mul(k).div(wide.div(1.6)).sub(time.mul(speed).mul(1.7)).add(mine.z.mul(6.3)).add(v.mul(0.9)) as N, a2 = far.mul(11.5).div(wide.div(1.6)).sub(time.mul(speed).mul(3.1)).add(v.mul(2.2)) as N;
    const big = u.mul(wide).mul(mix(float(0.075), float(0.085), lift)).mul(smoothstep(0, 0.25, u)) as N, fine = big.mul(0.28).mul(lift) as N, fold = sin(v.mul(9).add(u.mul(7)).add(mine.z.mul(20))).mul(oneMinus(lift)).mul(u).mul(wide).mul(0.10) as N;
    const off = sin(a1).mul(big).add(sin(a2).mul(fine)).add(fold) as N, slope = cos(a1).mul(big).mul(5.4 * 1.6).add(cos(a2).mul(fine).mul(11.5 * 1.6)).div(wide) as N;
    // hoisted by one edge the free end sinks, and the lower corner with it
    const sag = u.mul(u).mul(wide).mul(0.10).mul(oneMinus(lift.mul(0.6))) as N, room = float(0.10);
    cloth.positionNode = tip.xyz.sub(dir.xyz.mul(oneMinus(v).mul(high).add(room))).add(along.mul(far).mul(float(1).sub(sqrt(max(0, slope.mul(slope).mul(0.12)))))).add(across.mul(off)).sub(vec3(0, 1, 0).mul(sag));
    const flat = normalize(cross(along, dir.xyz)) as N, n = varying(normalize(flat.sub(along.mul(slope.mul(flat.dot(across).sign()))))) as N;
    const nv = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz) as N;
    cloth.normalNode = nv.mul(select(nv.z.greaterThan(0), float(1), float(-1)));
    const kind = varying(mine.x) as N, cell = vec2(mod(kind.add(0.5).floor(), cols), floor(kind.add(0.5).floor().div(cols))) as N, on = varying(q) as N;
    const look = texture(tex, vec2(cell.x.add(clamp(on.x, 0.004, 0.996)).div(cols), oneMinus(cell.y.add(oneMinus(clamp(on.y, 0.004, 0.996))).div(lines)))) as N;
    // woven stuff takes a little off every colour, and a hem runs round it
    const hem = oneMinus(smoothstep(0, 0.012, on.x.min(oneMinus(on.x)).min(on.y).min(oneMinus(on.y)))) as N;
    cloth.opacityNode = look.a; cloth.alphaTest = 0.5; // Ohio's and Nepal's are not four-cornered
    cloth.colorNode = look.rgb.mul(0.86).mul(oneMinus(hem.mul(0.18)));
    const sheet = new THREE.PlaneGeometry(1, 1, 28, 8), sheets = new THREE.Mesh(sets(sheet), cloth);
    for (const m of [poles, sheets]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); }
  }

  update(clock: number): void { this.time.value = clock; }
}
