// What the team leaves behind it, and only where there is snow to leave it in: a low spray thrown back by every
// paw as it leaves the ground and off the runners, which hangs a second or so, drifts down the wind and thins;
// and on the ground two runner lines with the paws' marks in pairs between them, which the wind fills in over
// about twenty seconds. On bare ice there is nothing to throw: a few chips of ice glitter and are gone.
//
// Nothing is simulated. Every paw's footfall is known from the gait (the stride it is on, the moment it touches,
// where it stands), so every clump of snow is laid out once with the moment it is kicked up, and its place
// afterwards is a formula of its age; the marks are one ribbon lying on the ground along the line, drawn from
// the same footfalls and shown from the moment each thing has passed each point of it. So a held clock, a
// stepped clock and a running one all show the same wake.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, cameraViewMatrix, cameraWorldMatrix, clamp, exp, float, fract, fwidth, length, max, mix, mx_noise_float, normalize, positionWorld,
  pow, select, sin, smoothstep, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { Env } from './env';
import { snowNode } from './dogs-ground';
import type { Lamp } from './dogs-lamp';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface WakeLine {
  length: number;
  at(s: number, out: { x: number; z: number; hx: number; hz: number }): void;
}

export interface WakeOptions {
  /** metres a second, and how far the lead pair's station is along the line when the run begins */
  speed: number;
  lead0: number;
  /** strides a second of a dog of size 1, and the share of a stride a paw is down */
  freq: number;
  duty: number;
  /** the dogs: station behind the lead's, metres to the side of the line, size, the stride it starts on, legs swapped */
  dogs: { back: number; side: number; size: number; phase: number; swap: boolean }[];
  /** a stride's four footfalls in the dog's own frame: the phase it touches at, metres ahead of the station, metres to the side */
  falls: { touch: number; x: number; z: number; hind: boolean }[];
  /** the runners: half their gauge, and how far behind the lead station their tails are */
  gauge: number;
  tailBack: number;
  /** seconds for the whole team to cross */
  crossing: number;
  /** how much snow lies at x, z: 0 bare ice .. 1 */
  snow(x: number, z: number): number;
  lamp: Lamp;
  /** half the spray and no marks (tier 3) */
  thin: boolean;
  /** how hard a paw and a runner throw the snow, 1 at a gallop (left out: 1): a trotting paw lifts more than it
   *  drives, and throws fewer clumps, not so far */
  kick?: number;
}

export interface Wake {
  object: THREE.Object3D;
  /** seconds since this run began, and since the one before it (its marks may still be fading) */
  set(elapsed: number, before: number): void;
  /** seconds a clump lasts at most, and seconds the marks take to go */
  hang: number;
  fade: number;
  triangles: number;
}

const HANG = 1.7;
const FADE = 20;

/**
 * The sled does not run on rails: it swings on its bridle, a hand's breadth to either side of the dogs' line
 * over ten metres or so. Metres to the side at a station of the line; the runners' marks are this curve.
 */
const SWAY: [number, number, number][] = [[0.085, (2 * Math.PI) / 12.5, 0.9], [0.04, (2 * Math.PI) / 6.7, 2.6]];
export const swayAt = (s: number): number => SWAY.reduce((a, [amp, k, ph]) => a + amp * Math.sin(k * s + ph), 0);
const swayNode = (s: N): N => SWAY.reduce((a: N, [amp, k, ph]) => a.add(sin(s.mul(k).add(ph)).mul(amp)), float(0) as N);

export function createWake(terrain: Terrain, env: Env, line: WakeLine, o: WakeOptions): Wake {
  const object = new THREE.Group();
  const half = terrain.size / 2;
  const uNow = uniform(0);
  const uBefore = uniform(1e4);
  const pt = { x: 0, z: 0, hx: 1, hz: 0 };
  let h = 20250324;
  const r = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };

  // ---- the spray ----
  let clumps = 0;
  const kick = o.kick ?? 1;
  {
    const data: number[] = [];
    /** one clump: where and when it leaves the ground, how it is thrown, how long it lasts, how big, how much (below 0: a chip of ice) */
    const emit = (x: number, z: number, born: number, vx: number, vy: number, vz: number, life: number, size: number, much: number) => {
      data.push(x, terrain.heightAt(x, z) + 0.02, z, born, vx, vy, vz, life, r() * 100, size, much, r() < 0.5 ? -1 : 1);
    };
    // the paws: each footfall on snow throws a few clumps back as the paw drives and leaves
    for (const d of o.dogs) {
      const period = d.size / o.freq;
      const last = Math.ceil(o.crossing / period) + 2;
      for (let n = -2; n <= last; n++) for (const f of o.falls) {
        const touch = (n + f.touch - d.phase) * period;
        if (touch < -1 || touch > o.crossing) continue;
        const s = o.speed * touch + o.lead0 - d.back + f.x * d.size;
        if (s < 0.3 || s > line.length - 0.3) continue;
        line.at(s, pt);
        const a = d.side + f.z * d.size * (d.swap ? -1 : 1);
        const x = pt.x - pt.hz * a, z = pt.z + pt.hx * a;
        const snow = o.snow(x, z);
        const down = o.duty * period;
        if (snow > 0.25) {
          const count = Math.round(((f.hind ? 4 : 3) - (o.thin ? 2 : 0)) * kick);
          for (let k = 0; k < count; k++) {
            const back = (0.9 + 2.7 * r()) * (f.hind ? 1.15 : 0.85) * kick, up = (0.45 + 2.0 * r() * r()) * kick, out = (r() - 0.5) * 1.5 * kick;
            emit(x, z, touch + (0.3 + 0.8 * r()) * down, -pt.hx * back - pt.hz * out, up, -pt.hz * back + pt.hx * out, HANG * (0.32 + 0.56 * r()), (0.15 + 0.2 * r()) * (0.5 + 0.5 * kick), 0.45 + 0.55 * snow);
          }
        } else if (r() < 0.4) {
          const back = 0.4 + 2.2 * r(), out = (r() - 0.5) * 2.4;
          emit(x, z, touch + r() * down, -pt.hx * back - pt.hz * out, 0.7 + 1.7 * r(), -pt.hz * back + pt.hx * out, 0.22 + 0.3 * r(), 0.6 + 0.8 * r(), -1);
        }
      }
    }
    // the runners: a low tail off each one's heel, and what its length shoulders aside
    const rate = o.thin ? 50 : 100;
    for (let i = 0; i < o.crossing * rate; i++) {
      const e = (i + r()) / rate;
      const side = i % 2 ? -1 : 1;
      const heel = r() < 0.62;
      const s = o.speed * e + o.lead0 - (heel ? o.tailBack + 0.1 * r() : o.tailBack - 0.5 - 1.6 * r());
      if (s < 0.3 || s > line.length - 0.3) continue;
      line.at(s, pt);
      const a = swayAt(s) + side * o.gauge;
      const x = pt.x - pt.hz * a, z = pt.z + pt.hx * a;
      const snow = o.snow(x, z);
      if (snow > 0.25) {
        const back = (heel ? 0.3 + 1.5 * r() : 0.3 * r()) * kick, out = (heel ? (r() - 0.5) * 0.9 : side * (0.5 + 1.3 * r())) * kick, up = (0.3 + (heel ? 1.5 : 0.8) * r() * r()) * kick;
        emit(x, z, e, -pt.hx * back - pt.hz * out, up, -pt.hz * back + pt.hx * out, HANG * (0.4 + 0.6 * r()), 0.17 + 0.22 * r(), 0.45 + 0.55 * snow);
      } else if (r() < 0.3) {
        const back = 0.3 + 1.6 * r(), out = side * (0.2 + 1.6 * r());
        emit(x, z, e, -pt.hx * back - pt.hz * out, 0.5 + 1.4 * r(), -pt.hz * back + pt.hx * out, 0.2 + 0.3 * r(), 0.6 + 0.8 * r(), -1);
      }
    }
    clumps = data.length / 12;

    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    geo.setIndex(quad.getIndex());
    geo.instanceCount = Math.max(1, clumps);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(clumps ? data : new Array(12).fill(-1e3)), 12);
    geo.setAttribute('pBorn', new THREE.InterleavedBufferAttribute(buf, 4, 0));
    geo.setAttribute('pThrow', new THREE.InterleavedBufferAttribute(buf, 4, 4));
    geo.setAttribute('pKind', new THREE.InterleavedBufferAttribute(buf, 4, 8));

    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const pBorn = attribute('pBorn', 'vec4') as N, pThrow = attribute('pThrow', 'vec4') as N, pKind = attribute('pKind', 'vec4') as N;
    const age = (uNow as N).sub(pBorn.w).toVar();
    const life = pThrow.w;
    const chip = pKind.z.lessThan(0);
    const there = smoothstep(0, 0.03, age).mul(smoothstep(life, life.mul(0.25), age));
    // snow is light: the throw is spent against the air in a quarter of a second, then the clump hangs, sinks
    // and goes with the wind. A chip of ice is not: it flies and falls.
    const TAU = 0.27;
    const spent = float(1).sub(exp(age.mul(-1 / TAU))).mul(TAU);
    const wind = env.uWind as N;
    const drift = (env.uWindSpeed as N).mul(0.3).mul(max(age.sub(0.12), 0));
    const flown = select(chip, age, spent);
    const fall = select(chip, age.mul(age).mul(4.9), age.mul(age).mul(0.3));
    const centre = vec3(
      pBorn.x.add(pThrow.x.mul(flown)).add(wind.x.mul(drift)),
      max(pBorn.y.add(pThrow.y.mul(flown)).sub(fall), pBorn.y),
      pBorn.z.add(pThrow.z.mul(flown)).add(wind.y.mul(drift)),
    ).toVar();
    const away = length(cameraPosition.sub(centre));
    const grown = float(0.3).add(float(1).sub(exp(age.mul(-1 / 0.55))).mul(1.5)).mul(pKind.y);
    // a chip is a point: it keeps about a pixel and a half at the orbit's distance
    const size = select(chip, max(pKind.y.mul(0.035), away.mul(0.00042)), grown).mul(smoothstep(-0.02, 0.0, age));
    // a fresh clump is drawn out the way it was thrown
    const flight = cameraViewMatrix.mul(vec4(pThrow.xyz, 0)).xy;
    const along = normalize(flight.add(vec2(1e-4, 0)));
    const drawn = float(1).add(exp(age.mul(-1 / 0.16)).mul(length(pThrow.xyz)).mul(select(chip, float(0.25), float(0.55))));
    const corner = (attribute('position', 'vec3') as N).xy;
    const turned = along.mul(corner.x.mul(drawn)).add(vec2(along.y.negate(), along.x).mul(corner.y)).mul(size);
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
    const upv = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    // a clump sits on the snow: its lower edge does not sink far into the ground
    m.positionNode = centre.add(right.mul(turned.x)).add(upv.mul(turned.y.add(size.mul(0.28))));
    const inside = smoothstep(0, 0.5, float(half).sub(abs(centre.x))).mul(smoothstep(0, 0.5, float(half).sub(abs(centre.z))));
    const show = there.mul(inside).toVarying();
    const ageV = age.toVarying();
    const seed = pKind.x.toVarying();
    const much = pKind.z.toVarying();
    // lit by the sky like the snow it came from, a little brighter for being in the air; and by the lamp where
    // it flies through the beam
    const lamp = o.lamp.glow(centre).toVarying();
    m.colorNode = (() => {
      const p = uv().sub(0.5).mul(2);
      const d = length(p);
      // clumps and grains, not a cloud: the body is broken into specks that hold their edges
      const grain = mx_noise_float(vec3(p.x.mul(2.6).add(seed), p.y.mul(2.6).sub(ageV.mul(0.5)), seed.mul(1.7)));
      const fine = mx_noise_float(vec3(p.x.mul(7.5).sub(seed), p.y.mul(7.5), ageV.mul(0.8).add(seed)));
      const body = smoothstep(1.0, 0.2, d.add(grain.mul(0.3)));
      const speck = smoothstep(-0.15, 0.3, grain.mul(0.55).add(fine.mul(0.6)));
      const snow = body.mul(speck.mul(0.7).add(0.3)).mul(much).mul(0.8);
      const sky = (o.lamp.snowNow as N).mul(1.55);
      const flake = vec4(sky.add(lamp.mul(0.8)), snow.mul(show));
      const glint = float(1).sub(smoothstep(0.15, 1.0, d));
      const twinkle = sin(ageV.mul(47).add(seed.mul(9))).mul(0.5).add(0.5);
      const ice = vec4((o.lamp.snowNow as N).mul(5).add(lamp.mul(2.2)).add(vec3(0.02, 0.035, 0.04)), glint.mul(glint).mul(twinkle.mul(0.75).add(0.25)).mul(show));
      return select(much.lessThan(0), ice, flake);
    })();
    const spray = new THREE.Mesh(geo, m);
    spray.frustumCulled = false;
    spray.renderOrder = 200;
    object.add(spray);
  }

  // ---- the marks ----
  let ribbon = 0;
  if (!o.thin) {
    const W = 0.58;
    const STEP = 0.25;
    const n = Math.max(2, Math.ceil(line.length / STEP));
    const pos = new Float32Array((n + 1) * 3 * 3), uvs = new Float32Array((n + 1) * 3 * 2);
    const idx: number[] = [];
    // the ribbon rides the highest ground a hand round each of its points, so no hummock comes through it
    const top = (x: number, z: number) => Math.max(terrain.heightAt(x, z), terrain.heightAt(x + 0.13, z), terrain.heightAt(x - 0.13, z), terrain.heightAt(x, z + 0.13), terrain.heightAt(x, z - 0.13));
    for (let i = 0; i <= n; i++) {
      const s = 0.12 + (i / n) * (line.length - 0.24);
      line.at(s, pt);
      for (let j = 0; j < 3; j++) {
        const a = (j - 1) * W;
        const x = pt.x - pt.hz * a, z = pt.z + pt.hx * a;
        const k = i * 3 + j;
        pos[k * 3] = x;
        pos[k * 3 + 1] = top(x, z) + 0.016;
        pos[k * 3 + 2] = z;
        uvs[k * 2] = a;
        uvs[k * 2 + 1] = s;
      }
      if (i < n) for (let j = 0; j < 2; j++) {
        const a = i * 3 + j;
        idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    ribbon = idx.length / 3;
    // a mark is a shadow and a lip in the snow, so it is drawn as one: the ribbon multiplies what the ground has
    // already put on the screen (darker in a groove, a little brighter on what was pushed up beside it)
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.ZeroFactor;
    m.blendDst = THREE.SrcColorFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    m.colorNode = (() => {
      const across = uv().x.toVar(), along = uv().y.toVar();
      const px = fwidth(across).toVar();
      // each point of the line is marked when a thing has gone by it; then the wind fills the mark in
      const fresh = (age: N): N => smoothstep(0, 0.05, age).mul(pow(clamp(float(1).sub(age.div(FADE)), 0, 1), 1.5));
      const passed = (back: N | number): N => {
        const t = along.add(back).sub(o.lead0).div(o.speed);
        return max(fresh((uNow as N).sub(t)), fresh((uBefore as N).sub(t)));
      };

      // the runners: two grooves that wander with the sled, cut deeper in soft snow than over crust
      const off = across.sub(swayNode(along)).toVar();
      const dr = abs(abs(off).sub(o.gauge)).toVar();
      const HALF = 0.021;
      const groove = float(1).sub(smoothstep(float(HALF), max(px, 0.006).add(HALF), dr)).mul(clamp(float(HALF * 2).div(px.add(1e-4)), 0.4, 1));
      const bite = mx_noise_float(vec2(along.mul(1.1), off.mul(0.2).add(select(off.greaterThan(0), float(3.7), float(9.1))))).mul(0.3).add(0.7);
      const lip = smoothstep(max(px, 0.006).mul(2).add(HALF + 0.07), float(HALF + 0.012), dr).mul(float(1).sub(groove));
      const ran = passed(o.tailBack);

      // the paws: every footfall of every dog, in the pairs a gallop leaves (two hind, two fore, a stride apart)
      let print: N = float(0), heap: N = float(0);
      const right = across.greaterThan(0);
      for (let k = 0; k < o.dogs.length; k += 2) {
        const a = o.dogs[k].side > 0 ? o.dogs[k] : o.dogs[k + 1], b = o.dogs[k].side > 0 ? o.dogs[k + 1] : o.dogs[k];
        const pick = (f: (d: typeof a) => number): N => select(right, float(f(a)), float(f(b)));
        const stride = pick((d) => (o.speed / o.freq) * d.size);
        const been = passed(pick((d) => d.back));
        for (const f of o.falls) {
          const at = pick((d) => (o.speed / o.freq) * d.size * (f.touch - d.phase) + o.lead0 - d.back + f.x * d.size);
          const lane = pick((d) => d.side + f.z * d.size * (d.swap ? -1 : 1));
          const da = fract(along.sub(at).div(stride).add(0.5)).sub(0.5).mul(stride).toVar();
          const dc = across.sub(lane).toVar();
          const q = da.mul(da).mul(1 / (0.066 * 0.066)).add(dc.mul(dc).mul(1 / (0.05 * 0.05)));
          const pock = float(1).sub(smoothstep(0.45, 1.2, q));
          // the snow the paw drove back as it left
          const db = da.add(0.085);
          const pile = float(1).sub(smoothstep(0.3, 1.6, db.mul(db).mul(1 / (0.06 * 0.06)).add(dc.mul(dc).mul(1 / (0.075 * 0.075)))));
          print = max(print, pock.mul(been));
          heap = max(heap, pile.mul(been));
        }
      }
      // marks smaller than a pixel go to a general scuffing of the lane, which is what they are from far off
      const small = smoothstep(0.02, 0.06, px);
      const lanes = float(1).sub(smoothstep(0.28, 0.5, abs(off)));
      const scuff = mx_noise_float(vec2(along.mul(5.3), across.mul(8.1))).mul(0.5).add(0.5).mul(lanes).mul(passed(o.dogs[o.dogs.length - 1].back));
      const trod = mix(print.mul(0.5), scuff.mul(0.3), small).add(scuff.mul(0.1));
      const raised = mix(heap.mul(float(1).sub(print)).mul(0.2), float(0), small);

      const snow = snowNode(terrain, positionWorld.xz);
      const ends = smoothstep(0, 0.6, float(half).sub(abs(positionWorld.x))).mul(smoothstep(0, 0.6, float(half).sub(abs(positionWorld.z))));
      const dark = max(groove.mul(bite).mul(ran).mul(0.62), trod.mul(float(1).sub(groove.mul(ran))));
      const bright = max(lip.mul(ran).mul(0.2), raised);
      const f = float(1).sub(dark).mul(bright.add(1));
      return vec4(mix(vec3(1), vec3(f), snow.mul(ends)), 1);
    })();
    const marks = new THREE.Mesh(geo, m);
    marks.frustumCulled = false;
    marks.renderOrder = 150;
    object.add(marks);
  }

  return {
    object,
    set(elapsed, before) {
      uNow.value = elapsed;
      uBefore.value = before;
    },
    hang: HANG,
    fade: FADE,
    triangles: ribbon + 2 * clumps,
  };
}
