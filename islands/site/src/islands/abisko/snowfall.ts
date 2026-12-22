// Snow in the air, from the record. The night of 20 March 2025 had light snow (ECMWF IFS through Open-Meteo,
// modelled for a grid cell, not measured: 0.07 to 0.14 cm an hour in 11 of its 13 hours, wind from the west at
// 3.7 to 4.7 m/s); the other three nights were dry and nearly still. The flakes fall at a count set by the
// record's hour and slant and drift on the record's wind (env.uWind, env.uWindSpeed).
//
// Every flake is a function of time in the vertex stage: a place in a lattice that repeats every L metres, carried
// down by its own fall speed and along by the wind (both integrated on the CPU, so a change of wind never jumps
// it), swaying a little, and shown in the one copy of the lattice that lies inside a box. Nothing is per flake on
// the CPU. Two populations share one draw:
//
// - Near the eye: a box in front of the camera whose side follows the distance to what is looked at, so there
//   are flakes near the eye at every zoom. The side moves in octaves (8, 16, 32 ... m): half the flakes live on
//   even octaves and half on odd ones, and as the distance passes from one octave to the next one half fades out
//   and the other fades in, so the lattice under a flake never stretches (no swimming as the camera zooms).
//   The box moves with the camera but the lattice does not: a flake that leaves by one face comes back at the
//   opposite one, faded at both.
// - A column over the slab, fixed in the world, seen from the orbit as weather over the island. On a grown cut
//   (GROWTH.md C.6) the column is the inset's, 70 m across, with as many flakes, and it goes with the camera
//   (round it, a little ahead), so the snow is as thick at the pine and 300 m out on the lake; its lattice stays
//   in the world as it moves, and its four sides fade as the near box's do, so nothing slides and nothing comes or
//   goes at once. Its flakes keep their least light only near the camera (from high over it, a column held to a
//   pixel's light is a square of glitter on the ice).
//
// A flake dies where it meets the snow (its height over the terrain's own raster; ctx.sceneDepth is a stub that
// reads far today, so nothing softer is possible yet); off the slab it fades out below the ice's level, so the
// void under the island stays clean. Its size is the real size of a flake through the lens, held at least a
// fraction of a device pixel (with its light scaled down to keep what it covers) and capped near the eye; it is
// drawn out into a short streak along its own motion on screen over 1/120 s, with its light spread along it.
// It is lit by the light the aurora throws (env.uSkyLight, the key the island writes every frame), and warm in
// the musher's headlamp when the island hands it the lamp (`lamp()`).
//
// On the dry nights, `?glitter=1` (the default) shows a sparse drift of ice crystals near the eye that catch the
// aurora now and then. THAT IS NOT IN THE RECORD: the record has no precipitation those nights, and diamond dust
// is only a plausible stand-in for clear, cold, still air. `?glitter=0` shows only what the record has: nothing.
import * as THREE from 'three/webgpu';
import {
  abs, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, dot, float, floor, fract, hash, instanceIndex, length,
  max, min, mix, normalize, positionGeometry, pow, screenSize, select, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import weather from '../../atmosphere/records/generated/abisko/weather.json';
import type { Env } from './env';
import { outerHeight } from './ground';
import { moment } from './record';
import type { Terrain } from './terrain';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Snowfall {
  object: THREE.Object3D;
  update(dt: number, t: number): void;
  /** the musher's headlamp: its light arriving at a world point (dogs-lamp.ts `glow`) */
  lamp(glow: (p: N) => N): void;
  /** the record's snowfall now, cm an hour (for the checks) */
  rate(): number;
  dispose(): void;
}

/** the record's heaviest hour, cm an hour: the count of flakes is the rate over this, at most 1 */
const RATE_FULL = 0.14;
/**
 * Flakes at the full rate, both populations; and the glitter's crystals (each a multiple of GROUP). Only about a
 * tenth of the near box lies inside the view (it is a cube about a narrow cone); the rest cost a vertex each.
 */
const GROUP = 8;
const FLAKES = [40000, 40000, 20000, 10000, 4000];
const GLITTER = [6000, 6000, 3000, 1600, 800];
/** the near box's side over the distance to what is looked at, and its least and greatest side (m, powers of 2) */
const NEAR_K = 0.12;
const NEAR_MIN = 3; // 8 m
const NEAR_MAX = 7; // 128 m
/** the camera sits this share of the box's side behind its centre */
const NEAR_AHEAD = 0.35;
/** the column over the slab: its height, m */
const COLUMN_H = 32;
/** the least light a column flake carries, as a share of a pixel's worth (see `cover`) */
const COLUMN_FLOOR = 0.6;
/** a grown cut's column: metres from the camera over which that least light goes, and how far ahead of the camera
 *  the column stands, as a share of its side (times the level part of the line of sight) */
const COLUMN_FLOOR_FAR = [60, 120];
const COLUMN_AHEAD = 0.3;
/** the same for a crystal: each is a point of light, however small */
const GLITTER_FLOOR = 0.45;
/**
 * Every period here is a power of two, so the CPU can wrap the clocks without a jump: fall speeds are k/64 m/s and
 * the fall clock wraps at 16384 s (k x 256 m, a whole number of every lattice); sways and glints turn k times in
 * 64 s; the wind's carry wraps at the largest lattice.
 */
const FALL_WRAP = 16384;
const SWAY_WRAP = 64;
const CARRY_WRAP = 128;
/** the wind a few metres up over the ice, as a share of the record's (which is at 10 m) */
const NEAR_GROUND_WIND = 0.8;
/** a flake's radius, m (light snow at -6 C: aggregates of a few mm), and a crystal's */
const FLAKE_R = [0.0012, 0.0026];
const CRYSTAL_R = [0.0004, 0.0009];
/** the least radius drawn, device px (below it the light is scaled by the area), and the most */
const MIN_PX = 0.7;
const MAX_PX = 7;
/**
 * The streak: how long a flake's motion on screen is drawn out, s, and its longest, device px. Most of a frame at
 * 120 Hz, so a flake that crosses the window fast is a short trail rather than a dot that jumps; flakes nearer
 * than NEAR_FADE m (which would cross 50 px and more a frame) fade out.
 */
const EXPOSURE = 1 / 160;
const MAX_STREAK = 16;
const NEAR_FADE = [0.7, 2.2];

interface Hour { utc: string; snow_cm: number }
const hours: { ms: number; cm: number }[] = (weather as unknown as { segments: { kind: string; hours: Hour[] }[] }).segments
  .filter((s) => s.kind === 'night')
  .flatMap((s) => s.hours.map((h) => ({ ms: Date.parse(h.utc) - 1800000, cm: h.snow_cm }))) // the hour before the stamp
  .sort((a, b) => a.ms - b.ms);

/** The modelled snowfall at ms, cm an hour, between the hours (outside the nights' hours: none). */
export function snowAt(ms: number): number {
  if (ms < hours[0].ms - 3600000 || ms > hours[hours.length - 1].ms + 3600000) return 0;
  let k = 0;
  while (k < hours.length - 1 && hours[k + 1].ms <= ms) k++;
  const a = hours[k];
  const b = hours[Math.min(hours.length - 1, k + 1)];
  if (b.ms - a.ms > 2 * 3600000 || b === a) return ms - a.ms < 3600000 ? a.cm : 0; // a gap between nights
  const f = Math.min(1, Math.max(0, (ms - a.ms) / (b.ms - a.ms)));
  return a.cm + (b.cm - a.cm) * f;
}

function glitterOn(): boolean {
  try {
    return new URLSearchParams(globalThis.location?.search ?? '').get('glitter') !== '0';
  } catch {
    return true;
  }
}

/** a quad's corners, drawn `count` times */
function quads(count: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

/** `look` is the point the camera looks at (the engine's view centre): on a grown cut the near box is sized by the
 *  distance to it, as it is to the slab's upright axis on the others. */
export function createSnowfall(terrain: Terrain, env: Env, look?: () => THREE.Vector3): Snowfall {
  const tier = Math.min(4, Math.max(0, env.tier));
  // a grown cut: the column follows the camera, at the inset's size
  const grown = !!terrain.outer;
  const follow = grown && look ? look : null;
  const nFlakes = FLAKES[tier];
  const nGlitter = glitterOn() ? GLITTER[tier] : 0;
  const object = new THREE.Group();
  object.name = 'snowfall';
  const half = terrain.size / 2;
  const n = terrain.heightTex.image.width as number;
  // the column's lattice across, m: the slab and 2 m either side (64 m over the 60 m cut; a power of two above 66 m
  // would spread its flakes over 128 m and leave a quarter of them over the slab)
  const column = Math.ceil(((grown ? terrain.outer!.inset.size : terrain.size) + 4) / 2) * 2;
  const uColumn = uniform(new THREE.Vector2(0, 0));

  // the clocks, wrapped (see FALL_WRAP)
  const uFall = uniform(0);
  const uSway = uniform(0);
  const uCarry = uniform(new THREE.Vector2(0, 0));
  const uVel = uniform(new THREE.Vector3(0, 0, 0)); // the air's velocity, m/s, for the streaks
  // how many of the flakes are falling (the rate over RATE_FULL), and how many crystals glitter
  const uShare = uniform(0);
  const uGlitter = uniform(0);
  // the near box for each parity: its side (m), its centre and its weight
  const uSide = uniform(new THREE.Vector2(32, 64));
  const uWeight = uniform(new THREE.Vector2(1, 0));
  const uCentre0 = uniform(new THREE.Vector3());
  const uCentre1 = uniform(new THREE.Vector3());

  const P = cameraProjectionMatrix as N;
  const V = cameraViewMatrix as N;
  const skyLight = env.uSkyLight as N;

  /** the terrain's height at world (x, z): the raster's samples lie on the slab's border (a grown cut's: the inset's,
   *  the band's or the lake's) */
  const groundAt = (xz: N): N => {
    if (terrain.outer) return outerHeight(terrain, xz, true);
    const uv = xz.div(terrain.size).add(0.5).mul((n - 1) / n).add(0.5 / n);
    return texture(terrain.heightTex, uv).r;
  };

  /**
   * One population's place and look in the vertex stage. `id` counts 0.. within the draw. Returns the clip
   * position of the quad's corner and the varyings the fragment reads.
   */
  const build = (kind: 'flakes' | 'glitter') => {
    const id = instanceIndex as N;
    const h = (k: number): N => hash(id.mul(8).add(k));
    // flakes: of every eight, six near (three per parity) and two in the column; crystals: all near
    const idf = id.toFloat();
    const lane = idf.sub(floor(idf.div(GROUP)).mul(GROUP));
    const near = kind === 'glitter' ? float(1) : select(lane.lessThan(5.5), float(1), float(0));
    const parity = idf.sub(floor(idf.mul(0.5)).mul(2));
    // what share of the population it is in the order flakes come in as the rate rises
    const rank = floor(idf.div(GROUP)).add(0.5).div(Math.max(1, (kind === 'glitter' ? nGlitter : nFlakes) / GROUP));
    const share = kind === 'glitter' ? (uGlitter as N) : (uShare as N);
    const shown = smoothstep(rank.sub(0.04), rank, share);

    // fall speed: k/64 m/s, flakes 0.6 to 1.2, crystals 0.1 to 0.3
    const kFall = kind === 'glitter' ? floor(h(0).mul(13)).add(6) : floor(h(0).mul(40)).add(38);
    const vs = kFall.div(64);
    // the sway: a few cm to a quarter metre, turning k times in 64 s
    const kSway = floor(h(1).mul(31)).add(10);
    const w = kSway.mul((2 * Math.PI) / SWAY_WRAP);
    const amp = kind === 'glitter' ? h(2).mul(0.25).add(0.08) : h(2).mul(0.18).add(0.04);
    const ph = h(3).mul(6.2832);
    const sway = (vec3 as N)(cos((uSway as N).mul(w).add(ph)).mul(amp), sin((uSway as N).mul(w).add(ph.mul(1.7))).mul(amp.mul(0.3)), sin((uSway as N).mul(w).add(ph.mul(2.3))).mul(amp));
    // where it is in its lattice cell, unwrapped
    const base = vec3(h(4), h(5), h(6));
    const carry = uCarry as N;
    const moved = vec3(carry.x, (uFall as N).mul(vs).negate(), carry.y).add(sway);

    // the near box: side and centre by parity
    const side = select(parity.lessThan(0.5), (uSide as N).x, (uSide as N).y);
    const centre = select(parity.lessThan(0.5), uCentre0 as N, uCentre1 as N);
    const weight = select(parity.lessThan(0.5), (uWeight as N).x, (uWeight as N).y);
    // the column: fixed over the slab
    const colSide = vec3(column, COLUMN_H, column);
    const colCentre = grown ? vec3((uColumn as N).x, COLUMN_H / 2, (uColumn as N).y) : vec3(0, COLUMN_H / 2, 0);
    const L = mix(colSide, vec3(side, side, side), near);
    const C = mix(colCentre, centre, near);
    const lo = C.sub(L.mul(0.5));
    const q = fract(base.mul(L).add(moved).sub(lo).div(L)).toVar(); // 0..1 inside the box
    const p = lo.add(q.mul(L)).toVar();

    // fades: the box's faces (near) or the slab's edge and the column's top (column); the ground; the void
    const qc = abs(q.sub(0.5));
    const faces = smoothstep(0.5, 0.4, qc.x).mul(smoothstep(0.5, 0.4, qc.y)).mul(smoothstep(0.5, 0.4, qc.z));
    const onSlab = smoothstep(half, half - 1.2, abs(p.x)).mul(smoothstep(half, half - 1.2, abs(p.z)));
    const colTop = onSlab.mul(smoothstep(COLUMN_H, COLUMN_H - 6, p.y));
    const colFade = grown ? colTop.mul(smoothstep(0.5, 0.4, qc.x)).mul(smoothstep(0.5, 0.4, qc.z)) : colTop;
    const inside = step01(float(half).sub(max(abs(p.x), abs(p.z))));
    const ground = groundAt(vec2(clamp(p.x, -half, half), clamp(p.z, -half, half)));
    const landed = mix(smoothstep(-1.5, 1.0, p.y), smoothstep(ground, ground.add(0.25), p.y), inside);
    const boxFade = mix(colFade, faces.mul(weight), near);

    // through the lens
    const view = V.mul(vec4(p, 1)).toVar();
    const clip = P.mul(view).toVar();
    const dist = length(view.xyz);
    const res = screenSize as N;
    const pxPerM = P.element(1).element(1).mul(res.y).mul(0.5).div(max(clip.w, 1e-3));
    const rWorld = kind === 'glitter' ? mix(float(CRYSTAL_R[0]), float(CRYSTAL_R[1]), h(7)) : mix(float(FLAKE_R[0]), float(FLAKE_R[1]), h(7));
    const rTrue = rWorld.mul(pxPerM);
    const r = clamp(rTrue, MIN_PX, MAX_PX);
    // a flake far off covers a sliver of a pixel; the column's are held to a share of one, so that from the orbit
    // the island's weather reads at all (real snow does it by sheer numbers, a haze no count of quads can make)
    const least = grown ? near.oneMinus().mul(COLUMN_FLOOR).mul(smoothstep(COLUMN_FLOOR_FAR[1], COLUMN_FLOOR_FAR[0], dist)) : near.oneMinus().mul(COLUMN_FLOOR);
    const cover = max(min(rTrue.div(r), 1).pow(2), kind === 'glitter' ? float(GLITTER_FLOOR) : least);
    // the streak: where it was 1/120 s ago, on screen
    // its velocity: the air's, its fall and its sway (so the streaks do not all lie one way)
    const swayV = (vec3 as N)(sin((uSway as N).mul(w).add(ph)).mul(amp.mul(w)).negate(), 0, cos((uSway as N).mul(w).add(ph.mul(2.3))).mul(amp.mul(w)));
    const vel = (uVel as N).add(vec3(0, vs.negate(), 0)).add(swayV);
    const before = P.mul(V.mul(vec4(p.sub(vel.mul(EXPOSURE)), 1)));
    const a = clip.xy.div(max(clip.w, 1e-3)).mul(res).mul(0.5);
    const b = before.xy.div(max(before.w, 1e-3)).mul(res).mul(0.5);
    const d = a.sub(b);
    const len = min(length(d), MAX_STREAK);
    const dir = select(len.greaterThan(0.01), normalize(d), vec2(1, 0));
    const perp = vec2(dir.y.negate(), dir.x);
    const hl = len.mul(0.5).add(r);
    const mid = a.sub(dir.mul(len.mul(0.5)));
    const corner = positionGeometry.xy as N;
    const at = mid.add(dir.mul(corner.x.mul(hl))).add(perp.mul(corner.y.mul(r)));
    const front = clip.w.greaterThan(0.05);
    const alive = shown.mul(boxFade).mul(landed).mul(smoothstep(NEAR_FADE[0], NEAR_FADE[1], dist));
    const out = select(front.and(alive.greaterThan(0.002)), vec4(at.div(res.mul(0.5)).mul(clip.w), clip.z, clip.w), vec4(4, 4, 0, 1));

    // the light it carries: what it covers, spread along its streak
    const light = alive.mul(cover).mul(r.div(hl));
    return {
      out,
      // along and across the streak in px, the half-length and the radius
      vShape: varying((vec4 as N)(corner.x.mul(hl), corner.y.mul(r), hl, r)),
      vLight: varying(light),
      vWorld: varying(p),
      vSeed: varying(vec2(h(1), kSway)),
    };
  };

  /** a soft round end, or a capsule along the streak */
  const shapeOf = (s: N): N => {
    const run = max(s.z.sub(s.w), 0);
    const dd = length(vec2(max(abs(s.x).sub(run), 0), s.y));
    return smoothstep(s.w, s.w.mul(0.35), dd);
  };

  // what lights a flake: the aurora's key, as on lying snow (def.ts KEY_GAIN x albedo 0.9 / pi, about 0.9), and a
  // little starlight; a flake is a little brighter than open snow seen from the same side
  const ambient = vec3(0.016, 0.025, 0.03);
  let lampGlow: ((p: N) => N) | null = null;

  const flakes = build('flakes');
  const flakeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  flakeMat.vertexNode = flakes.out;
  const flakeColour = (): N => {
    let c: N = skyLight.mul(0.95).add(ambient);
    if (lampGlow) c = c.add(lampGlow(flakes.vWorld).mul(0.9));
    return vec4(c, shapeOf(flakes.vShape).mul(flakes.vLight).mul(0.9));
  };
  flakeMat.colorNode = flakeColour();
  flakeMat.fog = false;
  const flakeMesh = new THREE.Mesh(quads(nFlakes), flakeMat);
  flakeMesh.name = 'snowfall flakes';
  flakeMesh.frustumCulled = false;
  flakeMesh.renderOrder = 200;
  object.add(flakeMesh);

  let glitterMesh: THREE.Mesh | null = null;
  if (nGlitter > 0) {
    const g = build('glitter');
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.vertexNode = g.out;
    // a crystal is dim most of the time and now and then catches the aurora: a glint that rises and falls over a
    // few tenths of a second as it turns (k turns in 64 s) and as the eye moves past it
    const toEye = normalize(cameraPosition.sub(g.vWorld));
    const turn = (uSway as N).mul(g.vSeed.y.mul((2 * Math.PI) / SWAY_WRAP)).add(g.vSeed.x.mul(40)).add(dot(toEye, vec3(2.1, 1.3, -1.7)).mul(3));
    const glint = pow(sin(turn).mul(0.5).add(0.5), 14);
    const lit = skyLight.mul(float(0.6).add(glint.mul(9))).add(ambient);
    mat.colorNode = vec4(lit, shapeOf(g.vShape).mul(g.vLight).mul(float(0.45).add(glint.mul(0.55))));
    mat.fog = false;
    glitterMesh = new THREE.Mesh(quads(nGlitter), mat);
    glitterMesh.name = 'snowfall glitter';
    glitterMesh.frustumCulled = false;
    glitterMesh.renderOrder = 200;
    object.add(glitterMesh);
  }

  // ---- the near box, from the camera as drawn ----
  const camPos = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  let octave = -1; // smoothed log2 of the box's side
  let lastMs = 0;
  const place = (camera: THREE.Camera): void => {
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    // a grown cut's column: round the camera, a little ahead of it
    if (grown) (uColumn.value as THREE.Vector2).set(camPos.x + fwd.x * COLUMN_AHEAD * column, camPos.z + fwd.z * COLUMN_AHEAD * column);
    // the distance to what is looked at: where the line of sight passes the slab's upright axis (the orbit turns
    // about a point on it), or meets the ice, whichever is nearer (a grown cut's: the upright through the view's
    // centre)
    const c = follow ? follow() : null;
    const cx = c ? camPos.x - c.x : camPos.x;
    const cz = c ? camPos.z - c.z : camPos.z;
    let dist = c ? camPos.distanceTo(c) : camPos.length();
    const flat = fwd.x * fwd.x + fwd.z * fwd.z;
    if (flat > 1e-6) {
      const t = -(cx * fwd.x + cz * fwd.z) / flat;
      if (t > 0.5) dist = t;
    }
    if (fwd.y < -1e-3) {
      const t = (camPos.y - 0.5) / -fwd.y;
      if (t > 0.5) dist = Math.min(dist, t);
    }
    const want = Math.min(NEAR_MAX, Math.max(NEAR_MIN, Math.log2(Math.max(1, dist * NEAR_K))));
    const now = performance.now();
    const h = lastMs ? Math.min(0.1, (now - lastMs) / 1000) : 1;
    lastMs = now;
    octave = octave < 0 ? want : octave + (want - octave) * (1 - Math.exp(-h / 0.25));
    const j0 = Math.floor(octave);
    const f = octave - j0;
    const p0 = j0 & 1;
    const sides = uSide.value as THREE.Vector2;
    const weights = uWeight.value as THREE.Vector2;
    const set = (parity: number, j: number, wt: number): void => {
      const L = 2 ** j;
      if (parity === 0) sides.x = L;
      else sides.y = L;
      if (parity === 0) weights.x = wt;
      else weights.y = wt;
      (parity === 0 ? (uCentre0.value as THREE.Vector3) : (uCentre1.value as THREE.Vector3)).copy(camPos).addScaledVector(fwd, NEAR_AHEAD * L);
    };
    // an octave fades in and out on a curve that keeps the two together near full
    const ease = (x: number) => Math.sin((x * Math.PI) / 2);
    set(p0, j0, ease(1 - f));
    set(1 - p0, j0 + 1, ease(f));
  };
  flakeMesh.onBeforeRender = (_r, _s, camera) => place(camera);
  if (glitterMesh) glitterMesh.onBeforeRender = (_r, _s, camera) => place(camera);

  let rateNow = 0;
  let share = -1;
  let glitter = -1;
  const glitterWanted = nGlitter > 0;
  return {
    object,
    update(dt) {
      const h = Math.min(0.1, Math.max(0, dt));
      const speed = (env.uWindSpeed.value as number) * NEAR_GROUND_WIND;
      const wd = env.uWind.value as THREE.Vector2;
      const c = uCarry.value as THREE.Vector2;
      c.x = (c.x + wd.x * speed * h) % CARRY_WRAP;
      c.y = (c.y + wd.y * speed * h) % CARRY_WRAP;
      (uVel.value as THREE.Vector3).set(wd.x * speed, 0, wd.y * speed);
      uFall.value = ((uFall.value as number) + h) % FALL_WRAP;
      uSway.value = ((uSway.value as number) + h) % SWAY_WRAP;

      // the record's rate at the minute shown, eased over a few seconds (the replayed clock runs at about a
      // minute a second, so an hour's change comes in over half a minute or more)
      rateNow = snowAt(moment(env.uMinute.value as number).ms);
      const wantShare = Math.min(1, rateNow / RATE_FULL);
      const wantGlitter = glitterWanted ? 1 - Math.min(1, rateNow / 0.02) : 0;
      const k = share < 0 ? 1 : 1 - Math.exp(-h / 2.5);
      share = share < 0 ? wantShare : share + (wantShare - share) * k;
      glitter = glitter < 0 ? wantGlitter : glitter + (wantGlitter - glitter) * k;
      uShare.value = share;
      uGlitter.value = glitter;
      // only as many quads as can show are drawn; none when none can
      const nf = Math.min(nFlakes, Math.ceil((share + 0.05) * nFlakes / GROUP) * GROUP);
      (flakeMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = nf;
      flakeMesh.visible = share > 0.002;
      if (glitterMesh) {
        (glitterMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.min(nGlitter, Math.ceil((glitter + 0.05) * nGlitter / GROUP) * GROUP);
        glitterMesh.visible = glitter > 0.002;
      }
    },
    lamp(glow) {
      lampGlow = glow;
      flakeMat.colorNode = flakeColour();
      flakeMat.needsUpdate = true;
    },
    rate: () => rateNow,
    dispose() {
      /* the engine frees the meshes' geometry and materials with the world */
    },
  };
}

/** 1 where x > 0, else 0 */
function step01(x: N): N {
  return select(x.greaterThan(0), float(1), float(0));
}
