// The light street lamps throw, faked: one map of the near ring that anything can look its own light up in. Beside it on the same
// sheet lies what sunlit walls throw across the street (thrown.ts), as ground shaders are short of places to bind more.
import * as THREE from 'three/webgpu';
import { Fn, If, clamp, dot, float, length, max, min, normalize, mix, oneMinus, renderGroup, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from './nodes';
import type { Ring } from './load';
import type { Sky } from './sky';
import { aside, later } from './aside';
import { MOST } from './lamp-sums';
import type { Pane } from './spill';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const SIZE = 1024, PLAN = 512, WIDE = SIZE + PLAN * 3 + SIZE;
/** the plan of the town (across-town.ts): metres it is wide, and the height at which a byte is full, whose square root it holds */
export const TOWN = 1800, TOWN_HIGH = 640, TOWN_SIDE = SIZE;
const sheet = new Uint8Array(WIDE * SIZE * 4);
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
const map = texture(blank) as N, frame = uniform(new THREE.Vector3(0, 0, 1e-9)).setGroup(renderGroup) as N, power = uniform(0).setGroup(renderGroup) as N;
/** the lowest ground of the ring and how far it rises from there, metres */
const ground = uniform(new THREE.Vector2(0, 1)).setGroup(renderGroup) as N;
/** how strong a lamp is to an eye open as wide as this one */
export const lampStrength = power;
/** Lamps indoors, after dark: a surface emitting its own colour times this looks well lit, whatever the eye is open to. */
export const indoors = uniform(0).setGroup(renderGroup) as N;
/** and in shops. On a square full of lit boards the eye closes, and rooms at home go dim with the street; but a shop there is lit to be seen beside them: two to four times as light within as the pavement. */
export const inShops = uniform(0).setGroup(renderGroup) as N;
/** In each frame: how wide the eye is open. */
export const shopsLit = (eye: number): void => { inShops.value = indoors.value * Math.min(2.6, Math.max(1, 1 / Math.max(eye, 0.05))); };

/** the sun's own light on what faces it, kept here for what the walls throw on */
export const thrownKey = uniform(new THREE.Vector3()).setGroup(renderGroup) as N;
/** and what a sunlit pavement sends up */
export const floorKey = uniform(new THREE.Vector3()).setGroup(renderGroup) as N;
/** 1 while the finish darkens what lies between houses, 0 where it doesn't */
export const hollowed = uniform(0).setGroup(renderGroup) as N;
/** what lit boards throw on upright things counts by this: nought by day and where there are none */
const boardKey = uniform(0).setGroup(renderGroup) as N;
let boarded = false;
const lampAt = (x: N, z: N): N => vec2(x.sub(frame.x).mul(frame.z).clamp(0, 1 - 0.5 / SIZE).mul(SIZE / WIDE), z.sub(frame.y).mul(frame.z));

/**
 * How much of the sky before it a surface at p that looks along n still sees between the houses, 1 all of it. High on a front
 * nearly everything, at its foot in a narrow street a sliver: so shade deepens on the way down.
 */
export const openSky = (at0: N, n0: N, above0: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), above = max(float(above0), 0).toVar();
  const uv = vec2(p.x.add(n.x.mul(1.2)).sub(frame.x), p.z.add(n.z.mul(1.2)).sub(frame.y)).mul(frame.z).toVar(), held = uv.clamp(0.5 / PLAN, 1 - 0.5 / PLAN).toVar(), inside = step(length(uv.sub(held)), 1e-6);
  const at = (row: number): N => map.sample(vec2(held.x.mul(PLAN).add(SIZE + PLAN).div(WIDE), held.y.mul(PLAN).add(row * PLAN).div(SIZE))).level(0);
  // to the east, south, west and north: the height of what stands highest against the sky there, and how far off it is
  const high = at(0).mul(64).sub(above).max(0).toVar(), far = at(1).mul(40).max(1).toVar(), hid = high.div(sqrt(high.mul(high).add(far.mul(far)))).toVar();
  const flat = vec4(max(n.x, 0), max(n.z, 0), max(n.x.negate(), 0), max(n.z.negate(), 0)).add(max(n.y, 0).mul(0.5)).toVar(), w = flat.mul(flat).toVar();
  return mix(float(1), oneMinus(dot(hid, w).div(dot(w, vec4(1)).max(1e-3))), inside);
})();

/**
 * What sunlit walls and pavements round about throw on a surface at p that looks along n, `above` metres over the ground, as the sun stands
 * now. Multiply by the colour of what it falls on. It is even over a metre or two: ask at the surface, no matter how rough.
 */
export const thrownLight = (at0: N, n0: N, above0: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), above = max(float(above0), 0).toVar();
  // from a step before the wall, clear of the house it belongs to
  const uv = vec2(p.x.add(n.x.mul(1.2)).sub(frame.x), p.z.add(n.z.mul(1.2)).sub(frame.y)).mul(frame.z).toVar(), held = uv.clamp(0.5 / PLAN, 1 - 0.5 / PLAN).toVar(), inside = step(length(uv.sub(held)), 1e-6);
  const at = (row: number): N => map.sample(vec2(held.x.mul(PLAN).add(SIZE).div(WIDE), held.y.mul(PLAN).add(row * PLAN).div(SIZE))).level(0);
  const a = at(0).toVar(), b = at(1).toVar(), way = a.xy.mul(255).sub(128).div(127).toVar(), much = length(way).toVar(), far = max(b.w.mul(40), 1.5).toVar();
  const low = a.z.mul(64).sub(above).toVar(), high = a.w.mul(64).sub(above).toVar(), farLow = length(vec2(far, low)).toVar(), farHigh = length(vec2(far, high)).toVar();
  const upright = max(dot(n.xz, way), 0).mul(max(high.div(farHigh).sub(low.div(farLow)), 0)), level = max(n.y, 0).mul(much).mul(max(far.div(length(vec2(far, max(low, 0)))).sub(far.div(length(vec2(far, max(high, 0))))), 0));
  // the pavement: from below, so that a wall sees half of it, a lintel's underside all and the ground none; less from high up
  const flat = vec4(max(n.x, 0), max(n.z, 0), max(n.x.negate(), 0), max(n.z.negate(), 0)).add(max(n.y.negate(), 0).mul(0.5)).toVar(), w = flat.mul(flat).toVar();
  const under = dot(map.sample(vec2(held.x.mul(PLAN).add(SIZE + PLAN * 2).div(WIDE), held.y.mul(PLAN).div(SIZE))).level(0), w).div(dot(w, vec4(1)).max(1e-3));
  const up = floorKey.mul(under).mul(oneMinus(n.y).clamp(0, 2)).mul(oneMinus(above.div(length(vec2(above, 12)))));
  // one wall's paint does not stain the next: most of what it throws has been to the pavement and other walls first, and half of any wall is glass, trim and grime
  const paint = b.rgb.mul(b.rgb).toVar(), thrown = mix(paint, vec3(dot(paint, vec3(0.2126, 0.7152, 0.0722))), 0.6);
  // half of it, as a wall sees it, and a third more for what goes to and fro between the two
  const sum = thrown.mul(thrownKey).mul(upright.add(level)).mul(smoothstep(0.012, 0.03, much)).add(up).mul(inside).mul((0.5 * 1.33) / Math.PI).toVar();
  // after dark the lit boards across the way, strongest as high as they hang
  If(boardKey.greaterThan(0), () => {
    const c = map.sample(vec2(held.x.mul(PLAN).add(SIZE + PLAN * 2).div(WIDE), held.y.mul(PLAN).add(PLAN).div(SIZE))).level(0), from = c.gb.mul(255).sub(128).div(127).toVar(), off = c.a.mul(64).sub(above).div(28);
    sum.addAssign(vec3(1, 0.96, 0.97).mul(max(dot(n.xz, from), 0).mul(length(from)).mul(16).mul(boardKey).div(off.mul(off).add(1)).mul(inside)));
  });
  return sum;
})();

/** How high p, a step before its face n, stands over the street, for whoever knows only where it is. */
export const overStreet = (at0: N, n0: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), uv = vec2(p.x.add(n.x.mul(1.2)).sub(frame.x), p.z.add(n.z.mul(1.2)).sub(frame.y)).mul(frame.z).clamp(0.5 / PLAN, 1 - 0.5 / PLAN);
  return p.y.sub(map.sample(vec2(uv.x.mul(PLAN).add(SIZE + PLAN * 2).div(WIDE), uv.y.mul(PLAN).add(PLAN).div(SIZE))).level(0).r.mul(ground.y).add(ground.x)).max(0);
})();

/** Light from lamps falling at p, which is `above` metres over the ground. Multiply by the colour of what it falls on. */
export function lampLight(p: N, above: N | null = null): N {
  const l = map.sample(lampAt(p.x, p.z)).level(0).rgb, e = l.mul(l).mul(power).mul(MOST / 2);
  if (!above) return e;
  // over the lamps it is dark
  const over = max(above.sub(4.5), 0).div(2.4);
  return e.div(over.mul(over).add(1));
}

/** The lamps themselves, as what is polished mirrors them: light that comes along d to p, which is `above` metres over the ground. They all hang at one height here. */
export function lampHeads(p: N, d: N, above: N, reach: N): N {
  const t = max(float(7).sub(above), 0.5).div(max(d.y, 0.05)).toVar(), l = map.sample(lampAt(p.x.add(d.x.mul(t)), p.z.add(d.z.mul(t)))).level(0);
  return l.rgb.mul(l.rgb).div(dot(l.rgb, l.rgb).add(1e-3)).mul(l.a.mul(l.a)).mul(step(t, min(reach, 70))).mul(power).mul(7);
}

/**
 * The same on something with a shape, somebody say, whose surface looks along n: the map is brighter toward a lamp, and how fast
 * tells how far aside it hangs. Lit from there, by what the ground throws back, and a little by everything round about.
 */
export const lampShape = (at0: N, n0: N, above0: N): N => (Fn as N)(() => {
  // worked out before the condition: what is first met inside one is nought to everybody outside it
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), above = float(above0).toVar();
  const at = (x: number, z: number): N => { const l = map.sample(lampAt(p.x.add(x), p.z.add(z))).level(0).rgb; return dot(l, l); };
  const lamp = vec3(0).toVar();
  If(power.greaterThan(0), () => {
    const e = at(0, 0).add(3e-5).toVar(), aside = vec2(at(0.9, 0).sub(at(-0.9, 0)), at(0, 0.9).sub(at(0, -0.9))).div(e.mul(1.8)).mul(2.2).toVar();
    aside.mulAssign(min(float(1), float(1.8).div(length(aside).max(1e-3))));
    const to = normalize(vec3(aside.x, 1, aside.y)).toVar(), front = clamp(dot(n, to).add(0.18).div(1.18), 0, 1).div(to.y);
    lamp.assign(lampLight(p, above).mul(front.mul(0.92).add(oneMinus(n.y).mul(0.10)).add(0.12)));
  });
  return lamp;
})();

/**
 * What a pane at p mirrors of the sunlit fronts across the street, looking along `ray`: their light, and in w how much of it is
 * there, nought where the ray meets the sky, or a wall in the shade.
 */
export const mirrored = (at0: N, ray0: N, n0: N, above0: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), ray = vec3(ray0).toVar(), n = vec3(n0).toVar(), above = max(float(above0), 0).toVar();
  const uv = vec2(p.x.add(n.x.mul(1.2)).sub(frame.x), p.z.add(n.z.mul(1.2)).sub(frame.y)).mul(frame.z).toVar(), held = uv.clamp(0.5 / PLAN, 1 - 0.5 / PLAN).toVar(), inside = step(length(uv.sub(held)), 1e-6);
  const at = (row: number): N => map.sample(vec2(held.x.mul(PLAN).add(SIZE).div(WIDE), held.y.mul(PLAN).add(row * PLAN).div(SIZE))).level(0);
  const a = at(0).toVar(), b = at(1).toVar(), way = a.xy.mul(255).sub(128).div(127).toVar(), much = length(way).toVar(), to = way.div(much.max(1e-3)), far = max(b.w.mul(40), 1.5).toVar();
  const speed = dot(ray.xz, to).toVar(), y = above.add(ray.y.mul(far.div(speed.max(0.05)))).toVar(), soft = far.mul(0.02).add(0.15);
  const hit = smoothstep(a.z.mul(64).sub(soft), a.z.mul(64).add(soft), y).mul(oneMinus(smoothstep(a.w.mul(64).sub(soft), a.w.mul(64).add(soft), y))).mul(smoothstep(0.08, 0.25, speed)).mul(smoothstep(0.02, 0.05, much)).mul(inside);
  return vec4(b.rgb.mul(b.rgb).mul(thrownKey).mul(0.75 / Math.PI), hit);
})();

/**
 * What stands across from a surface at p that looks along n, the way `ray` goes: how far off, how high over the street (what is higher
 * than the map can tell, as towers are), and 1 where the map knows.
 */
export const across = (at0: N, n0: N, ray0: N): N => (Fn as N)(() => {
  const p = vec3(at0).toVar(), n = vec3(n0).toVar(), ray = vec3(ray0).toVar();
  const uv = vec2(p.x.add(n.x.mul(1.2)).sub(frame.x), p.z.add(n.z.mul(1.2)).sub(frame.y)).mul(frame.z).toVar(), held = uv.clamp(0.5 / PLAN, 1 - 0.5 / PLAN).toVar(), inside = step(length(uv.sub(held)), 1e-6);
  const at = (row: number): N => map.sample(vec2(held.x.mul(PLAN).add(SIZE + PLAN).div(WIDE), held.y.mul(PLAN).add(row * PLAN).div(SIZE))).level(0);
  const tops = at(0).mul(64).toVar(), high = mix(tops, vec4(130), step(63.5, tops)), far = at(1).mul(40).max(2), flat = vec4(max(ray.x, 0), max(ray.z, 0), max(ray.x.negate(), 0), max(ray.z.negate(), 0)).toVar(), w = flat.mul(flat).add(1e-6).toVar(), all = dot(w, vec4(1));
  return vec3(dot(far, w).div(all), dot(high, w).div(all), inside);
})();

export interface Light { x: number; y: number; z: number; ground: number; lumen: number; tone: [number, number, number] }

/** Shop windows and lit boards: they stay as they are while lamps are hung up and taken away. */
let panes: Pane[] = [], spill: Float32Array | null = null;
export const setPanes = (list: Pane[]): void => { panes = list; spill = null; };

export const paned = (): boolean => panes.length > 0;

/** How many times the map was asked for: an answer that a later question has overtaken is not laid out. */
let asked = 0;

/** Work the map out for these lamps, aside (lamp-sums.ts). The first picture waits for it; when a lamp is hung up later the map follows some frames on. */
export function castLamps(lights: Light[], ring: Ring, glow = 1): void {
  const own = ++asked, from = panes;
  later(aside('lampsCast', {
    size: SIZE, x0: ring.cx - ring.half, z0: ring.cz - ring.half, cell: (ring.half * 2) / SIZE, spill, panes: spill ? [] : panes, glow,
    lights: lights.map(({ x, y, z, ground, lumen, tone }) => ({ x, y, z, ground, lumen, tone })),
  }).then((got) => {
    if (from === panes) spill = got.spill;
    if (got.boards && from === panes) {
      boarded = panes.some((p) => p.board !== undefined);
      for (let j = 0, k = 0; j < PLAN; j++) for (let i = 0; i < PLAN; i++, k += 3) for (let c = 0; c < 3; c++) sheet[((j + PLAN) * WIDE + SIZE + PLAN * 2 + i) * 4 + 1 + c] = got.boards[k + c];
    }
    if (own !== asked) return;
    for (let j = 0; j < SIZE; j++) sheet.set(got.lamps.subarray(j * SIZE * 4, (j + 1) * SIZE * 4), j * WIDE * 4);
    hang(ring);
  }));
}

/** What hides the sky from every place in the streets: heights, and under them distances. */
export function openMap(high: Uint8Array, far: Uint8Array, ring: Ring): void {
  for (let j = 0; j < PLAN; j++) {
    sheet.set(high.subarray(j * PLAN * 4, (j + 1) * PLAN * 4), (j * WIDE + SIZE + PLAN) * 4);
    sheet.set(far.subarray(j * PLAN * 4, (j + 1) * PLAN * 4), ((j + PLAN) * WIDE + SIZE + PLAN) * 4);
  }
  hang(ring);
}

/** Lay out what sunlit walls throw, two plans, one under the other, right of the lamps; and what pavements do, right of all, with the height of the ground under it. */
export function thrownMap(a: Uint8Array, b: Uint8Array, { lit: floor, base }: { lit: Uint8Array; base: Float32Array }, ring: Ring): void {
  let low = Infinity, high = -Infinity;
  for (const h of base) { if (h < low) low = h; if (h > high) high = h; }
  ground.value.set(low, Math.max(high - low, 1));
  for (let j = 0; j < PLAN; j++) {
    sheet.set(a.subarray(j * PLAN * 4, (j + 1) * PLAN * 4), (j * WIDE + SIZE) * 4);
    sheet.set(b.subarray(j * PLAN * 4, (j + 1) * PLAN * 4), ((j + PLAN) * WIDE + SIZE) * 4);
    sheet.set(floor.subarray(j * PLAN * 4, (j + 1) * PLAN * 4), (j * WIDE + SIZE + PLAN * 2) * 4);
    for (let i = 0; i < PLAN; i++) sheet[((j + PLAN) * WIDE + SIZE + PLAN * 2 + i) * 4] = Math.round(((base[j * PLAN + i] - low) / ground.value.y) * 255);
  }
  hang(ring);
}

function hang(ring: Ring): void {
  if (map.value === blank) {
    const t = new THREE.DataTexture(sheet, WIDE, SIZE);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    map.value = t;
  }
  map.value.needsUpdate = true;
  frame.value.set(ring.cx - ring.half, ring.cz - ring.half, 1 / (ring.half * 2));
}

/** the middle of the town's plan, the height its bytes begin at, and how high over that the highest house stands: nought while there is none */
export const townFrame = uniform(new THREE.Vector4(0, 0, 0, 0)).setGroup(renderGroup) as N;
/** What stands at x, z: the root of its height, as a share of TOWN_HIGH, and of its colour. */
export const townAt = (x: N, z: N): N => {
  const uv = vec2(x.sub(townFrame.x), z.sub(townFrame.y)).div(TOWN).add(0.5).clamp(1 / SIZE, 1 - 1 / SIZE);
  return map.sample(vec2(uv.x.mul(SIZE).add(SIZE + PLAN * 3).div(WIDE), uv.y)).level(0);
};
export function townMap({ plan, base, high }: { plan: Uint8Array; base: number; high: number }, x: number, z: number, ring: Ring): void {
  for (let j = 0; j < SIZE; j++) sheet.set(plan.subarray(j * SIZE * 4, (j + 1) * SIZE * 4), (j * WIDE + SIZE + PLAN * 3) * 4);
  townFrame.value.set(x, z, base, high);
  hang(ring);
}

/** How much more than a street lamp a lit board or a shop window still counts while there is day left: they burn as bright as ever, and a lamp has yet to come up. */
export const paneGlow = (sky: Sky): number => 1 / Math.sqrt(Math.max(0.1, sky.lamplit.value as number));

/** After the sky changes. A lamp's light on the ground is held to what the eye is open to, and is hardly seen while there is day left. */
export const lampPower = (sky: Sky): void => {
  power.value = (15 * (sky.lamplit.value as number)) / sky.exposure;
  boardKey.value = boarded ? power.value * (2 / 15) * paneGlow(sky) : 0;
  indoors.value = (1.35 * sky.darkness.value ** 1.5) / sky.exposure;
};
