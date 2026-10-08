// Sand to sea island: sand leaving the crests. In Jack's dune photographs (DSC_5104, DSC_5106) a soft veil stands off
// every crest line and trails into the lee; this is that veil, as a few thousand soft sprites. Each one is launched
// from a brink, carried downwind at the record's speed, lofted a little and let fall along the slip face, and its
// whole flight is a function of the clock and its own seed (no simulation state, so it is the same on WebGPU and the
// WebGL2 fallback, and the stage can hold or step the clock exactly). Lit by the one sun: dust scatters light forward,
// so the veil glows when the camera looks towards the sun and is only a faint tan haze with the sun behind.
//
// What is one value for a whole sprite (its fade, its gust, the light it scatters) is worked out once at its corners
// and carried to its pixels; only the soft disc is drawn per pixel. Near a crest the quads lie dozens deep, and before
// this each of their pixels worked the sprite's whole flight out again. The gusts are the sand's own (sand.ts,
// gustNoise), read from the same noise tile, so a brink streams while the streamers under it run.
import * as THREE from 'three/webgpu';
import {
  cameraPosition, cross, dot, float, fract, instancedBufferAttribute, max, mix, mx_noise_float, normalize, pow,
  smoothstep, texture, uniform, uv, varying, vec2, vec3,
} from 'three/tsl';
import { gustNoise, noiseTaps } from './sand';

export interface PlumeOptions {
  /** brink points: x, y, z in world metres and a strength 0..1, four numbers each */
  emitters: Float32Array;
  /** sprites in the air at once */
  count: number;
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  /** the modelled wind at 10 m, metres a second */
  windMs: number;
  /** unit vector to the sun */
  sunDir: [number, number, number];
  /** the ground's height as a texture (metres in .r) over a rectangle, so a sprite never sinks into the slope */
  ground?: { tex: THREE.Texture; min: [number, number]; size: [number, number] };
  /** noise.png, the tile the sand reads its gusts from (sand.ts): the veil reads the same gusts */
  noise: THREE.Texture;
  seed?: number;
}

/** A small deterministic generator, so every load draws the same veil. */
function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createCrestPlumes(o: PlumeOptions) {
  const rnd = mulberry(o.seed ?? 20250403);
  const n = o.emitters.length / 4;
  // each sprite belongs to one brink point for good; stronger brinks get more of them
  const cum = new Float32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) { total += o.emitters[i * 4 + 3]; cum[i] = total; }
  const emit = new Float32Array(o.count * 4);
  const seed = new Float32Array(o.count * 4);
  for (let i = 0; i < o.count; i++) {
    const r = rnd() * total;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    emit.set(o.emitters.subarray(lo * 4, lo * 4 + 4), i * 4);
    seed.set([rnd(), rnd(), rnd(), rnd()], i * 4);
  }
  const aEmit = instancedBufferAttribute(new THREE.InstancedBufferAttribute(emit, 4), 'vec4');
  const aSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seed, 4), 'vec4');

  const u = {
    time: uniform(0),
    amount: uniform(1.0), // 0 a still day, 1 the modelled afternoon
    wind: uniform(new THREE.Vector2(o.windTo[0], o.windTo[1])),
    windMs: uniform(o.windMs),
    sun: uniform(new THREE.Vector3(...o.sunDir)),
    sunColor: uniform(new THREE.Color().setRGB(1.0, 0.9, 0.74)),
  };
  const wind3 = vec3(u.wind.x, 0, u.wind.y);
  const side3 = cross(wind3, vec3(0, 1, 0));

  const life = aSeed.x.mul(3.4).add(4.2); // seconds in the air
  const age = fract(u.time.div(life).add(aSeed.y)); // 0 at the brink, 1 gone
  const tau = age.mul(life);
  // launched at about half the 10 m wind and slowing as it drops out of the stream behind the crest
  const speed = u.windMs.mul(0.5).mul(aSeed.z.mul(0.5).add(0.75));
  const run = speed.mul(tau).mul(float(1).sub(age.mul(0.35)));
  const loft = aSeed.w.mul(1.1).add(0.6).mul(tau).sub(tau.mul(tau).mul(0.24)); // up a metre or three, then down
  const wander = mx_noise_float(vec3(aSeed.x.mul(40), aSeed.y.mul(40), tau.mul(0.6))).mul(tau).mul(0.55);
  const start = aEmit.xyz.add(side3.mul(aSeed.w.sub(0.5).mul(6.0))).add(wind3.mul(aSeed.z.sub(0.5).mul(3.0)));
  const flight = start.add(wind3.mul(run)).add(side3.mul(wander)).add(vec3(0, 1, 0).mul(loft.add(0.25)));
  const sizeNear = mix(1.4, 6.5, pow(age, 0.7)).mul(aSeed.z.mul(0.6).add(0.7));
  // From across the slab a sprite of a few metres is a few pixels: the veil would be a row of dots along each brink.
  // So a sprite is never drawn smaller than about a dozen pixels, and is made that much fainter: from far the veil
  // is one soft band, from near it is what it was.
  const far = cameraPosition.sub(aEmit.xyz).length().mul(0.0052).mul(age.mul(0.9).add(0.55));
  const size = max(sizeNear, far);
  const thin = sizeNear.div(size).pow(1.5);
  let pos: any = flight;
  if (o.ground) {
    const g = texture(o.ground.tex, vec2(flight.x, flight.z).sub(vec2(...o.ground.min)).div(vec2(...o.ground.size))).r;
    pos = vec3(flight.x, max(flight.y, g.add(size.mul(0.22))), flight.z);
  }
  // the wind comes in gusts that travel down the slab; a brink only streams while one is passing
  const along = aEmit.x.mul(u.wind.x).add(aEmit.z.mul(u.wind.y));
  const across = aEmit.z.mul(u.wind.x).sub(aEmit.x.mul(u.wind.y));
  const gust = smoothstep(-0.3, 0.5, gustNoise(noiseTaps(o.noise), along, across, u.time, u.windMs));

  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  m.positionNode = pos;
  m.scaleNode = size;
  const d = uv().sub(0.5).length().mul(2);
  const soft = pow(smoothstep(1.0, 0.0, d), 1.6);
  const fade = smoothstep(0.0, 0.16, age).mul(pow(float(1).sub(age), 1.4));
  // a sprite within a few metres of the lens would show as a soft disc: it thins out before it gets there
  const clear = smoothstep(7, 30, cameraPosition.sub(pos).length());
  const strength = varying(fade.mul(gust.mul(0.55).add(0.45)).mul(aEmit.w.mul(0.6).add(0.4)).mul(clear).mul(thin)); // one for the sprite
  m.opacityNode = soft.mul(strength).mul(u.amount).mul(0.1);
  // forward scattering (Henyey-Greenstein, g about 0.6): brightest when the sun is behind the veil
  const toEye = normalize(cameraPosition.sub(pos));
  const c = dot(toEye, u.sun.negate());
  const g = 0.5;
  const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
  // (in the photographs the veil is the sand's own tan, a shade darker than the pale sky behind it, and only glows
  // close to the sun's direction)
  // (and from above, over a lit back, it must not read as a dark fur along the brink: its own tone is the lit sand's)
  m.colorNode = varying(vec3(0.86, 0.6, 0.31).add(u.sunColor.mul(vec3(0.9, 0.7, 0.45)).mul(hg).mul(0.3))); // one for the sprite
  m.fog = false;

  const sprites = new THREE.Sprite(m);
  sprites.count = o.count;
  sprites.frustumCulled = false;
  sprites.renderOrder = 200; // after the ground and the water
  return Object.assign(sprites, { plumeUniforms: u });
}

/**
 * Brink points of a heightfield: where the ground has been rising along the wind and then falls away at more than
 * about 24 degrees. `h(x, z)` is the ground in metres; the rectangle is scanned every `step` metres.
 */
export function findBrinks(
  h: (x: number, z: number) => number, min: [number, number], max_: [number, number], windTo: [number, number],
  step = 3, keep?: (x: number, z: number) => boolean,
) {
  const out: number[] = [];
  const [wx, wz] = windTo;
  const d = 4;
  for (let z = min[1]; z <= max_[1]; z += step) {
    for (let x = min[0]; x <= max_[0]; x += step) {
      if (keep && !keep(x, z)) continue;
      const y = h(x, z);
      const up = h(x - wx * d, z - wz * d), down = h(x + wx * d, z + wz * d), down2 = h(x + wx * d * 2, z + wz * d * 2);
      const fall = (y - down) / d, fall2 = (down - down2) / d, rise = (y - up) / d;
      // (thresholds for a 2 m heightfield, which rounds a brink off)
      if (rise > -0.04 && fall > 0.12 && fall2 > 0.34) out.push(x, y, z, Math.min(1, (fall2 - 0.22) * 2.2));
    }
  }
  return new Float32Array(out);
}
