// Geysers and hot springs (photocopy/geysers.py). A geyser's water is thrown: what is at some height now left the vent a known while ago, so whatever is drawn
// at (across, when it left) flies as water does, fast from the ground, slow at the top, and in single shots that each get as far as they were thrown.
// It comes down as a curtain that the wind draws out, and steam comes off all of it, rises, drifts and is gone, sooner on a warm day than on a cold one.
// Pools and vents steam by the day's air as well. All of it is marched through, as the sky's clouds and the spray of a fall are (falls.ts).
import * as THREE from 'three/webgpu';
import {
  Break, Discard, Fn, If, Loop, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fract, int, length, max, min, mix, normalize,
  oneMinus, renderGroup, sin, screenCoordinate, screenUV, select, smoothstep, sqrt, texture3D, uniform, varying, vec2, vec3, vec4,
} from './nodes';
import { bubbleTexture } from './noise';
import type { Weave } from './falls-weave';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const G = 9.81;
/** columns drawn at once, and pools and vents that steam */
const COLUMNS = 6, BREATHS = 48;

export interface SpringsDoc {
  /** x, y, z, metres high, metres wide, seconds from one eruption to the next, how long one lasts, when the first begins; the first of them goes up as the world opens */
  vents: number[][];
  /** x, y, z, half its length, half its breadth, the way it lies */
  pools: number[][];
}

/** Where no one sets foot: under what a geyser throws, and right by a hot vent (geysers.py `scald`). */
export function scalding(doc: { springs?: SpringsDoc }): (x: number, z: number) => boolean {
  const near = (doc.springs?.vents ?? []).map((v) => [v[0], v[2], (v[3] >= 4 ? 3 + 0.33 * v[3] : 0.8 + v[4]) ** 2]);
  return (x, z) => near.some(([u, v, r]) => (u - x) ** 2 + (v - z) ** 2 < r);
}

interface Vent { x: number; y: number; z: number; high: number; wide: number; wait: number; lasts: number; start: number; first: boolean; /** one shot, or minutes of them */ shot: boolean; air: number }

export class Springs {
  readonly group = new THREE.Group();
  private readonly clock = uniform(0).setGroup(renderGroup);
  readonly phase = uniform(0).setGroup(renderGroup);
  /** the way the wind blows, and how fast */
  private readonly wind = uniform(new THREE.Vector3(1, 0, 3)).setGroup(renderGroup);
  /** seconds that steam lasts, and how thick it stands */
  private readonly steam = uniform(new THREE.Vector2(12, 1)).setGroup(renderGroup);
  private readonly vents: Vent[];
  private readonly column: THREE.InstancedBufferGeometry;
  private readonly breath: THREE.InstancedBufferGeometry;
  private began: number | null = null;
  /** a picture is taken with the first of them at its highest */
  private readonly still = /[?&](hold|still)\b/.test(globalThis.location?.search ?? '');

  constructor(private readonly doc: SpringsDoc, private readonly sky: Sky, private readonly viewZ: (at: N) => N, private readonly weave: Weave) {
    this.vents = doc.vents.map((v, i) => ({ x: v[0], y: v[1], z: v[2], high: v[3], wide: v[4], wait: v[5], lasts: v[6], start: v[7], first: i === 0 && v[3] >= 4, shot: v[6] < 15 && v[3] >= 4, air: 2 * Math.sqrt((2 * v[3]) / G) }));
    this.column = boxes(['at', 'how'], COLUMNS);
    this.breath = boxes(['at', 'how'], BREATHS);
    const steam = new THREE.Mesh(this.breath, this.breathing()), water = new THREE.Mesh(this.column, this.thrown());
    steam.renderOrder = 7.1; water.renderOrder = 7.2;
    for (const m of [steam, water]) { m.frustumCulled = false; this.group.add(m); }
    this.group.name = 'springs';
    this.group.frustumCulled = false; // whoever looks among the water's own meshes for a surface to float on passes this by
  }

  /** Seconds since this vent's last eruption began. */
  private since(v: Vent, t: number): number {
    if (v.high <= 0) return -1;
    if (v.first && this.still) return v.shot ? v.air * 0.5 : v.lasts * 0.3;
    const s = t - (v.first ? (v.shot ? 2.5 : -0.12 * v.lasts) : v.start);
    return s < 0 ? -1 : s % Math.max(v.wait, 1);
  }

  /** `t` seconds, `warm` degrees outside and `damp` its relative humidity, 0 to 1. */
  update(eye: THREE.Vector3, t: number, warm: number, damp: number): void {
    this.began ??= t;
    this.clock.value = t % 4096;
    const w = this.sky.wind.value as THREE.Vector2, U = Math.max(w.length(), 0.01);
    this.wind.value.set(w.x / U, w.y / U, Math.min(Math.max(U, 0.7), 14));
    const cold = Math.min(1.25, Math.max(0.05, (29 - warm) / 26)) * (0.75 + 0.5 * damp);
    this.steam.value.set(5 + 26 * cold, 0.25 + 0.85 * cold);
    const up: { d: number; a: number[]; b: number[] }[] = [];
    for (const v of this.vents) {
      const s = this.since(v, t - this.began);
      if (s < 0) continue;
      const pours = v.shot ? 0.56 * v.air : v.lasts; // how long the vent throws: one shot's last drops leave as its first are at the top
      if (s > pours + v.air + (v.high < 4 ? 1 : 25)) continue;
      const d = Math.hypot(v.x - eye.x, v.y - eye.y, v.z - eye.z);
      if (v.high / d < 0.004) continue;
      // it takes a while to get as high as it can, and dies down over the second half
      const e = v.shot ? 1 : Math.min(1, 0.3 + (0.7 * s) / (0.1 * v.lasts)) * (1 - 0.72 * THREE.MathUtils.smoothstep(s, 0.5 * v.lasts, v.lasts));
      up.push({ d, a: [v.x, v.y, v.z, v.high * e], b: [v.wide, s, pours, v.shot ? 1 : 0] });
    }
    up.sort((p, q) => q.a[3] / q.d - p.a[3] / p.d);
    fill(this.column, up.slice(0, COLUMNS).sort((p, q) => q.d - p.d));
    const rest: typeof up = [], near = (x: number, y: number, z: number, r: number, h: number) => { const d = Math.max(Math.hypot(x - eye.x, y - eye.y, z - eye.z), 1); return { d, big: (r + h) / d }; };
    for (const p of this.doc.pools) { const r = Math.sqrt(p[3] * p[4]), h = (0.7 + 0.085 * r) * (0.6 + 0.9 * cold), q = near(p[0], p[1], p[2], r, h); if (q.big > 0.004) rest.push({ d: q.d, a: [p[0], p[1], p[2], h], b: [p[3], p[4], p[5], 1] }); }
    for (const v of this.vents) { const h = (1 + 1.1 * v.wide + 0.1 * Math.sqrt(v.high)) * (0.5 + 1.3 * cold), q = near(v.x, v.y, v.z, 0.5, h); if (q.big > 0.006) rest.push({ d: q.d, a: [v.x, v.y, v.z, h], b: [0.35 + 0.8 * v.wide, 0.35 + 0.8 * v.wide, 0, 1.5] }); }
    rest.sort((p, q) => (q.a[3] + q.b[0]) / q.d - (p.a[3] + p.b[0]) / p.d);
    fill(this.breath, rest.slice(0, BREATHS).sort((p, q) => q.d - p.d));
  }

  /** Light from all round, with less blue in it, as in falls.ts: it has gone from drop to drop. */
  private round(y: number): N {
    const all = this.sky.around(float(y)).toVar();
    return mix(all, vec3(dot(all, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(1.01, 1, 0.985)), 0.6);
  }
  private pale(): N { return mix(vec3(1), vec3(this.sky.key.y).div(vec3(this.sky.key).max(1e-4)).clamp(0.6, 1.6), 0.5); }

  /** The box round an instance, laid along the wind: x downwind, y up, z across, from the vent. `size` gives its middle and half its size. */
  private boxed(m: THREE.MeshBasicNodeMaterial, size: (a: N, b: N) => { C: N; E: N }, turned: (a: N, b: N) => N): void {
    m.vertexNode = Fn(() => {
      const a = attribute('at', 'vec4') as N, b = attribute('how', 'vec4') as N, { C, E } = size(a, b), q = (attribute('position', 'vec3') as N).mul(2).mul(E).add(C).toVar(), t = turned(a, b);
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(a.x.add(t.x.mul(q.x)).add(t.y.mul(q.z)), a.y.add(q.y), a.z.add(t.y.mul(q.x)).sub(t.x.mul(q.z)), 1));
    })();
  }

  private ray(a: N, t: N): { ray: N; o: N; r: N; own: N; turn: N; local: (p: N) => N } {
    const local = (p: N) => vec3(p.x.mul(t.x).add(p.z.mul(t.y)), p.y, p.x.mul(t.y).sub(p.z.mul(t.x))), ray = looking().toVar();
    const o = local(cameraPosition.sub(a.xyz)).toVar(), r = local(ray).toVar(), ahead = cameraViewMatrix.mul(vec4(ray, 0)).z.negate();
    const grain = dot(screenCoordinate.xy.floor(), vec2(12.9898, 78.233)).mod(6.2831853);
    return { ray, o, r, own: this.viewZ(screenUV).div(ahead).toVar(), turn: fract(sin(grain).mul(43758.5453)).add(this.phase).toVar(), local };
  }

  /** The water of an eruption and the steam that comes off it. */
  private thrown(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide /* laid along the wind the box is mirrored, so these are its far sides */ }), sky = this.sky, bubbles = bubbleTexture();
    const A = varying(attribute('at', 'vec4')) as N, B = varying(attribute('how', 'vec4')) as N, wind = this.wind as N, steam = this.steam as N;
    const lift = (H: N) => sqrt(H.max(0.1)).mul(0.52).add(0.7); // how fast the steam climbs
    const long = (H: N) => min(wind.z.mul(steam.x).mul(1.1), H.mul(2.3)).add(H.mul(0.15));
    const tall = (H: N) => H.mul(1.15).add(min(lift(H).mul(long(H)).div(wind.z), H.mul(1.3))).add(1);
    const size = (a: N) => { const H = a.w, L = long(H), T = tall(H), back = H.mul(0.24).add(1); return { C: vec3(L.sub(back).mul(0.5), T.mul(0.5).sub(0.2), 0), E: vec3(L.add(back).mul(0.5), T.mul(0.5).add(0.2), H.mul(0.62).add(1.2)) }; };
    this.boxed(m, size, () => wind.xy);
    const STEPS = 18, FINE = 14;
    m.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), H = a.w.toVar(), { C, E } = size(a), { ray, o, r, own, turn, local } = this.ray(a, wind.xy);
      const inv = vec3(1).div(select(r.abs().lessThan(1e-5), vec3(1e-5), r)).toVar(), cut = (c: N, e: N) => { const t0 = c.sub(e).sub(o).mul(inv).toVar(), t1 = c.add(e).sub(o).mul(inv).toVar(), lo = min(t0, t1), hi = max(t0, t1); return vec2(max(max(lo.x, lo.y), max(lo.z, 0)), min(min(hi.x, hi.y), min(hi.z, own))).toVar(); };
      const all = cut(C, E);
      If(all.y.lessThanEqual(all.x), () => { Discard(); });
      const v0 = sqrt(H.mul(2 * G)).toVar(), s = b.y.toVar(), shot = b.w.toVar(), t = this.clock, sun = local(sky.sunDir).toVar(), seed = fract(a.x.mul(0.137).add(a.z.mul(0.291))).toVar();
      // how broad the shaft is: a pipe's jet opens as it climbs and thins out again toward its top, and one shot out of a pool is a cone
      const broad = (y: N) => mix(b.x.add(H.mul(y.mul(float(1.3).sub(y)).mul(0.115).add(0.014))), H.mul(oneMinus(y).mul(0.08).add(0.035)).add(b.x.mul(0.25)), shot);
      const drawn = min(wind.z, 9).mul(0.75).toVar(), hang = v0.div(G).toVar(); // how far a second takes the falling drops, and how long up takes
      // ---- the water, in the slim part of the box where it is
      const reach = drawn.mul(hang).add(H.mul(0.16)).add(b.x).toVar(), side = H.mul(0.17).add(b.x.mul(1.5)).add(0.2);
      const jet = cut(vec3(reach.sub(side).mul(0.5), H.mul(0.53), 0), vec3(reach.add(side).mul(0.5), H.mul(0.57), side));
      // Up close it is no cloud but water: strands and clots, as in a fall (falls-weave.ts), only that these go up. They are laid on a sheet through the shaft, a little before its middle.
      const flat = length(r.xz).max(0.05).toVar(), mids = dot(o.xz, r.xz).negate().div(flat.mul(flat)).toVar(), y0 = o.y.add(r.y.mul(mids)).div(H).clamp(-0.08, 0.98).toVar(), R0 = broad(y0).toVar();
      y0.assign(o.y.add(r.y.mul(mids.sub(R0.mul(0.5).div(flat)))).div(H).clamp(-0.08, 0.98));
      // (they climb at one speed on that sheet: drawn out by the true one, five times as great at the foot as near the top, clots came out as organ pipes)
      const pace = v0.mul(0.62).toVar(), age0 = y0.mul(H).div(pace).toVar(), tall0 = mix(float(6), float(9), shot).div(pace).toVar(), bent = texture3D(bubbles, fract(vec3(o.x.mul(r.z).sub(o.z.mul(r.x)).div(flat).mul(0.16), y0.mul(H).mul(0.13).sub(t.mul(0.8)), seed))).level(0).toVar();
      const u0 = o.x.mul(r.z).sub(o.z.mul(r.x)).div(flat).div(R0).mul(broad(float(0.4))).add(seed.mul(97)).add(bent.a.sub(0.5).mul(0.45)).toVar(), old = y0.mul(0.9).add(2.2).toVar(), left0 = t.sub(age0).toVar();
      const wa = this.weave.at(u0, left0, old, 0.55, tall0.mul(0.8)).toVar(), wb = this.weave.at(u0.mul(1.05).add(5.3), left0.mul(1.13).add(0.9), old, 0.22, tall0.mul(0.9)).toVar(), wc = this.weave.at(u0.add(2.7), left0.mul(1.3).add(2.3), old, 0.085, tall0).toVar();
      const lump = wa.x.sub(0.62).mul(0.5).add(wb.x.sub(0.62).mul(0.6)).add(wc.x.sub(0.62).mul(0.45)).toVar(), relief = wa.z.sub(0.5).mul(0.6).add(wb.z.sub(0.5).mul(0.8)).add(wc.z.sub(0.5).mul(0.6)).toVar(), leans = wa.w.add(wb.w).add(wc.w.mul(0.6)).toVar();
      const wet = float(1).toVar(), white = vec2(0).toVar(), at = float(0).toVar(), sum = float(1e-4).toVar();
      If(jet.y.greaterThan(jet.x), () => {
        const step = jet.y.sub(jet.x).div(FINE).toVar();
        Loop({ start: int(0), end: int(FINE), type: 'int' }, ({ i }: N) => {
          const d = jet.x.add(step.mul(float(i).add(turn.fract()))).toVar(), p = o.add(r.mul(d)).toVar(), y = p.y.div(H).clamp(0, 1.2).toVar(), slow = sqrt(oneMinus(y).max(0)).toVar();
          // going up: it left so long ago (and a geyser throws in bursts, now broad, now slim, which climb one after the other)
          const ago = hang.mul(oneMinus(slow)).toVar(), left = s.sub(ago), R = broad(y).mul(mix(texture3D(bubbles, fract(vec3(seed, t.sub(ago).mul(0.29), 0.37))).level(0).a.mul(1.5).add(0.25).clamp(0.55, 1.35), float(1), shot)).toVar(), u = vec2(p.x.sub(drawn.mul(0.10).mul(ago)), p.z).div(R).toVar(), off = length(u).toVar();
          // no cone but a few thick jets thrown each its own way, with air between them, farther apart the higher they are
          const way = u.div(off.max(0.05)).mul(smoothstep(0, 0.35, off)).mul(0.21).toVar(), jets = texture3D(bubbles, fract(vec3(way.x.add(seed), t.sub(ago).mul(0.11), way.y.add(0.5)))).level(0).a.toVar();
          off.divAssign(mix(float(1), smoothstep(0.3, 0.66, jets).mul(1.2).add(0.25), smoothstep(0, 0.3, y).mul(mix(float(0.7), float(1), shot))));
          const n = texture3D(bubbles, fract(vec3(u.x.mul(0.10).add(seed), t.sub(ago).mul(0.34), u.y.mul(0.10)))).level(0).toVar(), f = texture3D(bubbles, fract(vec3(u.x.mul(0.21), t.sub(ago).mul(0.95).add(seed), u.y.mul(0.21)))).level(0).toVar(), e = texture3D(bubbles, fract(vec3(u.x.mul(0.42), t.sub(ago).mul(2.3), u.y.mul(0.42).add(seed)))).level(0).toVar();
          const goes = smoothstep(-0.1, 0.15, left).mul(oneMinus(smoothstep(b.z.sub(0.2), b.z.add(0.25), left))).toVar();
          // each shot gets as far as it was thrown, the middle ones farthest
          const top = float(1.03).sub(off.mul(off).mul(mix(float(0.42), float(0.34), shot))).sub(n.a.sub(0.32).max(0).mul(mix(float(1.5), float(1.1), shot))).sub(f.g.mul(0.16)).sub(e.g.mul(0.1)).toVar();
          const body = smoothstep(1.12, 0.78, off.add(f.a.sub(0.5).mul(0.9).add(n.r.sub(0.5).mul(0.5)).add(e.a.sub(0.5).mul(1.5)).mul(smoothstep(0.1, 0.85, off).mul(0.75).add(0.25)))).mul(smoothstep(0, 0.1, top.sub(y))).mul(goes)
            .mul(smoothstep(0, 0.035, p.y.div(H).add(0.012).sub(off.mul(off).mul(f.a.sub(0.5).mul(0.22).add(e.a.sub(0.5).mul(0.14)).add(0.06))))).toVar(); // (it wells up out of the pool in lumps: its foot is no ruled line)
          // coming down again, drawn out by the wind: small drops far, big ones hardly
          const down = hang.mul(slow.add(1)).toVar(), blown = drawn.mul(hang).mul(slow).mul(0.9).add(R.mul(1.1)).toVar(), q = p.x.add(R.mul(0.4)).div(blown).toVar(), wideZ = R.mul(1.25).add(H.mul(0.02));
          const g = texture3D(bubbles, fract(vec3(p.x.div(H.mul(0.34)).add(seed), t.sub(down).mul(0.42), p.z.div(H.mul(0.34))))).level(0).toVar();
          const rained = smoothstep(-0.1, 0.12, q).mul(oneMinus(smoothstep(0.35, 1.05, q))).mul(smoothstep(1.25, 0.4, p.z.abs().div(wideZ))).mul(smoothstep(-0.1, 0.25, s.sub(down))).mul(oneMinus(smoothstep(b.z, b.z.add(0.5), s.sub(down)))).mul(smoothstep(1, 0.8, y.add(q.max(0).mul(0.25)).add(g.a.sub(0.5).mul(0.35)))).mul(smoothstep(0.28, 0.75, g.r.mul(0.6).add(g.a.mul(0.7)))).toVar();
          // where it lands it dashes up white
          const dash = exp(p.y.div(H.mul(0.018).add(0.2)).negate()).mul(smoothstep(1.3, 0.3, length(vec2(p.x.sub(reach.mul(0.2)).div(reach.mul(0.4)), p.z.div(side.mul(0.75)))))).mul(smoothstep(0.35, 0.8, g.a.mul(0.6).add(f.g.mul(0.6)))).mul(smoothstep(0, 0.5, s)).mul(oneMinus(smoothstep(b.z.add(hang), b.z.add(hang.mul(2.2)), s))).toVar();
          const thick = body.mul(mix(float(2.6), float(1.5), y)).add(rained.mul(0.42)).add(dash.mul(0.5)).mul(2.2).div(H.mul(0.055).add(b.x.mul(0.6))).toVar();
          const gone = exp(thick.mul(step).mul(smoothstep(0, 0.4, own.sub(d))).negate()).toVar(), got = wet.mul(oneMinus(gone)).toVar();
          // its lumps are light on the side the sun is on and dim on the other
          const face = dot(vec3(u.x, 0.25, u.y), sun).mul(0.42).add(f.a.sub(0.45).mul(0.9)).add(e.a.sub(0.5).mul(1.3)).add(n.r.sub(0.5).mul(0.5)).toVar();
          const lit = smoothstep(-0.7, 0.8, face).mul(0.62).add(0.38).mul(mix(float(0.8), float(1), body.min(1))).toVar();
          white.addAssign(vec2(got.mul(lit), got.mul(mix(float(0.74), float(1.05), smoothstep(-0.6, 0.7, face)))));
          at.addAssign(d.mul(got)); sum.addAssign(got);
          wet.mulAssign(gone);
          If(wet.lessThan(0.01), () => { Break(); });
        });
      });
      const solid = oneMinus(wet).toVar(), torn = solid.mul(smoothstep(-0.32, 0.12, lump.add(solid.mul(1.7)).sub(0.75))).toVar(), across = vec2(r.z, r.x.negate()).div(flat); // whole at its heart, in shreds at its sides
      white.mulAssign(torn.div(solid.max(1e-3)));
      white.mulAssign(vec2(lump.mul(0.75).add(relief.mul(0.8)).add(leans.mul(dot(across, sun.xz)).mul(1.1)), lump.mul(0.45).add(relief.mul(0.55))).add(1).clamp(0.3, 1.5));
      wet.assign(oneMinus(torn));
      const mid = select(sum.greaterThan(0.01), at.div(sum), float(1e6)).toVar();
      // ---- and the steam before and behind it
      const step = all.y.sub(all.x).div(STEPS).toVar(), W = lift(H).toVar(), front = float(1).toVar(), back = float(1).toVar(), g0 = vec2(0).toVar(), g1 = vec2(0).toVar(), sunny = float(1).toVar();
      const toLight = normalize(sun.add(vec3(0, 0.35, 0))).mul(0.10).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int' }, ({ i }: N) => {
        const d = all.x.add(step.mul(float(i).add(turn.fract()))).toVar(), p = o.add(r.mul(d)).toVar(), rj = H.mul(0.075).add(b.x).toVar();
        const age = max(p.x.add(rj.mul(0.6)), 0).div(wind.z).toVar(), low = W.mul(0.42).mul(age).add(H.mul(0.02)), high = W.mul(age).mul(0.95).add(H.mul(mix(float(0.98), float(0.8), shot))).toVar();
        const wide = rj.mul(1.15).add(W.mul(age).mul(0.33)).toVar(), c = p.z.div(wide).toVar(), h = p.y.sub(low).div(high.sub(low)).toVar();
        // each size of billow goes with the wind and climbs, the small ones turning over faster
        const big = vec3(p.x.sub(wind.z.mul(t).mul(0.92)), p.y.sub(W.mul(t).mul(0.8)), p.z).div(H.mul(0.42).add(2.5)).add(seed).toVar(), sm = vec3(p.x.sub(wind.z.mul(t).mul(0.85)), p.y.sub(W.mul(t).mul(1.15)), p.z).div(H.mul(0.17).add(0.8)).toVar();
        const n = texture3D(bubbles, fract(big)).level(0).toVar(), f = texture3D(bubbles, fract(sm.add(n.a.mul(0.35)))).level(0).toVar();
        const since = s.sub(age).toVar(), made = smoothstep(-0.5, 1.2, since).mul(oneMinus(smoothstep(b.z.add(hang.mul(0.6)), b.z.add(hang.mul(1.6)).add(1), since))).toVar();
        const shape = exp(c.mul(c).mul(-1.7)).mul(smoothstep(-0.12, 0.25, h)).mul(oneMinus(smoothstep(0.72, 1.12, h.add(n.a.sub(0.5).mul(0.5))))).mul(smoothstep(rj.mul(-1.5), rj.mul(0.6), p.x)).mul(exp(age.div(steam.x).mul(-1.7))).mul(made).toVar();
        const billow = n.a.mul(4.6).add(n.r.mul(1.2)).add(f.g.mul(1.0)).add(f.a.mul(2.4)).add(f.b.sub(0.5).mul(1.6)).sub(float(4.7).add(age.div(steam.x).mul(1.7))).add(shape.mul(1.35)).max(0).toVar();
        const edge = smoothstep(1, 0.8, p.sub(C).div(E).abs()).toVar(), dens = shape.mul(billow).mul(edge.x).mul(edge.y).mul(edge.z).mul(steam.y).mul(exp(age.div(steam.x).mul(-7)).mul(3).add(2.2)).div(wide).mul(smoothstep(0, 1.5, own.sub(d))).mul(smoothstep(0.5, 6, d)).toVar();
        const gone = exp(dens.mul(step).negate()).toVar(), before = d.lessThan(mid), got = front.mul(select(before, float(1), back.mul(wet))).mul(oneMinus(gone)).toVar();
        const turned = clamp(n.a.sub(texture3D(bubbles, fract(big.add(toLight))).level(0).a).mul(4.5).add(f.a.sub(0.5).mul(0.9)).add(0.9), float(0.5), float(1.4)).toVar();
        const through = exp(shape.mul(billow.mul(0.55).add(0.2)).mul(dot(vec3(age.mul(0.1).sub(0.5), h.mul(2).sub(1), c), sun).mul(-0.9).add(0.55).max(0)).mul(-1.5));
        if (sky.shade) If(i.mod(6).equal(0), () => { sunny.assign(sky.shade!.at(cameraPosition.add(ray.mul(d)))); });
        const light = vec2(got.mul(through).mul(sunny), got.mul(mix(float(0.72), float(1.06), h.clamp(0, 1)))).mul(turned);
        If(before, () => { g0.addAssign(light); front.mulAssign(gone); }).Else(() => { g1.addAssign(light); back.mulAssign(gone); });
        If(front.mul(back).lessThan(0.02), () => { Break(); });
      });
      const alpha = oneMinus(front.mul(wet).mul(back)).toVar();
      If(alpha.lessThan(0.003), () => { Discard(); });
      const day = sky.key.mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).mul(this.pale()).toVar(), fore = clamp(dot(ray, sky.sunDir), 0, 1).toVar(), sky1 = this.round(0.72).toVar(), shone = sky.shade ? sky.shade.at(a.xyz.add(vec3(0, H.mul(0.6), 0))) : float(1);
      // steam throws most light onward and so blazes against the sun; the water is thicker, and white from every side
      const col = day.mul(g0.x.add(g1.x)).mul(fore.pow(6).mul(1.5).add(0.5)).add(sky1.mul(g0.y.add(g1.y)).mul(1.05)).mul(0.72).add(day.mul(white.x).mul(shone).mul(fore.pow(6).mul(0.6).add(0.78)).add(sky1.mul(white.y).mul(1.1)).mul(0.66).mul(front)).toVar();
      return vec4(col.div(alpha.max(0.004)), alpha);
    })();
    return m;
  }

  /** The steam that a pool or a vent gives off day and night, low over it and away with the wind. */
  private breathing(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.FrontSide /* laid along the wind the box is mirrored, so these are its far sides */ }), sky = this.sky, bubbles = bubbleTexture();
    const A = varying(attribute('at', 'vec4')) as N, B = varying(attribute('how', 'vec4')) as N, wind = this.wind as N, steam = this.steam as N;
    const lean = () => min(wind.z.div(1.5), 2.6), size = (a: N, b: N) => { const h = a.w, R = max(b.x, b.y), away = lean().mul(h).mul(2.2); return { C: vec3(away.mul(0.5), h.mul(1.5).sub(0.1), 0), E: vec3(R.add(away.mul(0.5)).add(h.mul(0.6)), h.mul(1.5).add(0.1), R.add(h.mul(0.9))) }; };
    this.boxed(m, size, () => wind.xy);
    const STEPS = 9;
    m.colorNode = Fn(() => {
      const a = A.toVar(), b = B.toVar(), h = a.w.toVar(), { C, E } = size(a, b), { ray, o, r, own, turn, local } = this.ray(a, wind.xy), t = this.clock;
      const inv = vec3(1).div(select(r.abs().lessThan(1e-5), vec3(1e-5), r)).toVar(), t0 = C.sub(E).sub(o).mul(inv).toVar(), t1 = C.add(E).sub(o).mul(inv).toVar(), lo = min(t0, t1), hi = max(t0, t1);
      const from = max(max(lo.x, lo.y), max(lo.z, 0)).toVar(), till = min(min(hi.x, hi.y), min(hi.z, own)).toVar();
      If(till.lessThanEqual(from), () => { Discard(); });
      const step = till.sub(from).div(STEPS).toVar(), left = float(1).toVar(), glow = float(0).toVar(), k = lean().toVar(), way = local(vec3(sinOf(b.z.add(Math.PI / 2)), 0, sinOf(b.z))).toVar(), S = h.mul(2.2).add(max(b.x, b.y).mul(0.3)).add(0.6).toVar(), seed = fract(a.x.mul(0.137).add(a.z.mul(0.291))).toVar();
      Loop({ start: int(0), end: int(STEPS), type: 'int' }, ({ i }: N) => {
        const d = from.add(step.mul(float(i).add(turn.fract()))).toVar(), p = o.add(r.mul(d)).toVar(), y = p.y.max(0).div(h).toVar();
        // what is up here rose from some way upwind
        const x = p.x.sub(k.mul(h).mul(y).mul(0.8)).toVar(), e = length(vec2(x.mul(way.x).add(p.z.mul(way.z)).div(b.x.add(y.mul(h).mul(0.3))), x.mul(way.z).sub(p.z.mul(way.x)).div(b.y.add(y.mul(h).mul(0.3))))).toVar();
        const q = vec3(p.x.sub(p.y.mul(k)).sub(wind.z.mul(0.55).mul(t)).mul(0.55), p.y.sub(t.mul(0.75)).mul(0.8), p.z).div(S).add(seed).toVar(), n = texture3D(bubbles, fract(q.mul(0.42))).level(0).toVar(), f = texture3D(bubbles, fract(q.mul(1.15).add(n.a.mul(0.4)))).level(0).toVar();
        const shape = smoothstep(1.12, 0.55, e).mul(exp(y.mul(-1.5))).mul(smoothstep(3, 2, y)).toVar(), wisp = n.a.mul(3.4).add(f.a.mul(2.2)).add(f.g.mul(0.4)).sub(2.95).add(shape.mul(0.6)).max(0.05).toVar();
        const gone = exp(shape.mul(wisp).mul(b.w).mul(steam.y).mul(0.24).div(h.add(0.6)).mul(step).mul(smoothstep(0, 0.6, own.sub(d))).mul(smoothstep(0.3, 5, d)).negate()).toVar(), got = left.mul(oneMinus(gone));
        glow.addAssign(got.mul(clamp(f.a.sub(0.5).mul(0.7).add(y.mul(0.12)).add(0.9), float(0.6), float(1.25))));
        left.mulAssign(gone);
      });
      const alpha = oneMinus(left).toVar();
      If(alpha.lessThan(0.003), () => { Discard(); });
      const day = sky.key.mul(smoothstep(-0.02, 0.06, sky.sunDir.y)).mul(this.pale()), fore = clamp(dot(ray, sky.sunDir), 0, 1), shone = sky.shade ? sky.shade.at(a.xyz.add(vec3(0, h, 0))) : float(1);
      return vec4(day.mul(fore.pow(6).mul(1.6).add(0.5)).mul(shone).add(this.round(0.7)).mul(0.72).mul(glow.div(alpha)), alpha);
    })();
    return m;
  }
}

const sinOf = (v: N): N => sin(v);

function boxes(names: string[], many: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1);
  g.setAttribute('position', box.getAttribute('position'));
  g.setIndex(box.getIndex());
  for (const n of names) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(many * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  return g;
}

function fill(g: THREE.InstancedBufferGeometry, rows: { a: number[]; b: number[] }[]): void {
  const a = g.getAttribute('at') as THREE.InstancedBufferAttribute, b = g.getAttribute('how') as THREE.InstancedBufferAttribute;
  rows.forEach((r, i) => { a.set(r.a, i * 4); b.set(r.b, i * 4); });
  a.needsUpdate = b.needsUpdate = true;
  g.instanceCount = rows.length;
}

/** The way this pixel looks. */
function looking(): N {
  const p = screenUV.mul(vec2(2, -2)).add(vec2(-1, 1)), v = vec3(p.x.div(cameraProjectionMatrix[0].x), p.y.div(cameraProjectionMatrix[1].y), -1);
  return normalize(cameraViewMatrix.transpose().mul(vec4(v, 0)).xyz);
}
