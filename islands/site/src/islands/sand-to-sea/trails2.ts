// Sand to sea's light trails, round six (the default since November 30, `?trails2=0` as before; Jack's note #348 of November 23 on the
// photography film: the trails "don't look like real light", his frame has "orange streaks of light and then ...
// white streaks of light", "the road itself isn't lit up at all", the light sits "underneath the road almost", on the
// rock "a clear line in the middle ... like we're manually painting on the light"; "I would prefer that it looks
// almost exactly like my photo by the end ... even if it's not fully realistic").
//
// What today's trails do (descent-seam.ts, THE TRAIL CAR) and why they read as painted, measured at his tripod against
// his photograph 20250406-013 (ROUND-SIX.md, TRAILS.md): the streaks are one thin ribbon 0.7 m over the road in the
// car's lane (7,310 trail pixels at 2000 x 1200 against his 42,050: his whole road is lit, edge to edge); the asphalt
// under them stays at its night grey; and the headlamps' light is an amber sheet draped 0.35 m over the ground on
// both sides of the road, added on top of whatever is there, so it is the same peach haze on rock, scrub and the drop
// below the road alike, cut off where the road's own mesh (drawn nearer the camera) covers it: a band under the road
// and a hard edge along it.
//
// What this draws instead, from the same trail car (its place and where it came into its lane, descent-seam.ts):
//  1. THE STREAKS (0.7 m over the road, the headlamps' height): two kinds, as his frame has them. White: the car's
//     two headlamps, crisp cores 1.5 m apart in its lane with a soft warm bloom. Orange: a wider amber streak along
//     each of them, and one along the lane's outer edge (the lamps' amber glare on the road's paint and the
//     parapets' posts). Brighter where the car went slowly, round the bends (a long exposure collects more light
//     where a car takes longer), as his hairpins are.
//  2. THE ROAD (a ribbon on the asphalt itself, across its whole width, drawn nearer the camera than the road): the
//     headlamps' pool lit behind the car as it goes, amber over the asphalt, brightest in the car's lane and at the
//     edges' paint; added light, so the road is lit where today it stays dark.
//  3. THE LIGHT ON THE ROCK (a grid over the ground within 12 m of the road, at 1.5 m): each point's light is worked
//     out once, on the CPU, from the car's lamps at every 2 m of its way down: a forward beam of about 30 degrees
//     either side of its heading, a little light all round, falling off with distance (1.5 m to 1/e), how squarely the
//     ground there faces the lamp (its normal from the island's own heights, wrapped: its boulders are finer than the
//     grid), only what the lamp can see (the heights sampled every metre or so along the way) and no higher than a
//     few metres over the lamps. A side of the road that drops away (the ground 5 m out 1-2 m under the grade) gets
//     none: his parapets and the road's lip keep the drop dark. It is multiplied into what is drawn there (the light
//     falls on the rock's own colour and relief: lit faces bright, its shadows and the dark scrub still dark), drawn
//     before the streaks and the road's light so it never multiplies them, only on ground that faces the eye (the far
//     side of a crest would show over it as a rim), and hottest within a metre or so of the road's edge, by each
//     pixel's distance from it (finer than the grid's cells), as his bank is. It builds up over the exposure: each
//     point keeps the stations its light came from (their mean and spread), and is lit as the car passes them.
// Tuned toward his photograph's numbers (TRAILS.md), not physics alone. Knobs, for looking: `?t2white=` `?t2orange=`
// `?t2road=` `?t2spill=` (multipliers, 1 as tuned); the spill's `?t2reach=` (metres, 1.5), `?t2k=` (20), `?t2hue=`
// (its green over its red, 0.18), `?t2hotr=` / `?t2hota=` (the hot band by the road: metres, 1.2; strength, 10),
// `?t2face0=` / `?t2face1=`, `?t2wrap=`, `?t2rise0=` / `?t2rise1=`, `?t2drop0=` / `?t2drop1=`, `?t2down=`,
// `?t2pull=` / `?t2pulld=`; the road's `?t2roadc=r,g,b`.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, exp, float, fwidth, length, max, mix, normalize, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import { railLight } from './rails2';
import { ROCK2_ON } from './rock2';
import type { IslandContext, TslNode } from '../types';

type P3 = [number, number, number];
type U = { value: number };

export interface Trails2Options {
  ctx: IslandContext;
  /** the road's first line (the trail car's), resampled at 2 m: [x, y on the grade, z] */
  line: P3[];
  /** the trail car's lamps on (0.85 as today's, 0 off), its place and where it came into its lane, as shares of the
   *  line (descent-seam.ts's headU, topU), and its lamps' glow at the car over its first 10 m */
  glow: U & TslNode;
  head: U & TslNode;
  top: U & TslNode;
  tipK: U & TslNode;
}

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const knob = (name: string, d: number) => Number(q.get(name) ?? d);
const REACH = knob('t2reach', 1.5);
/** the car's place across the road (metres from the centreline, its lane: today's lit side) and its lamps' spacing */
const CAR_AT = -1.45, LAMPS = 0.75, LAMP_H = 0.7;
/** the road's half width the ribbon covers, and its camber (road.ts) */
const HALF = 3.1, CAMBER = 0.02;
/** the lit ribbon's own half width: on past the paint over the shoulder, softly (at 3.1 the shoulder stayed a navy strip) */
const ROAD_HALF = knob('t2half', 3.7);
/** the spill: how far from the road the grid reaches, its cell, how far a lamp's light is counted */
const SPILL_R = 12, CELL = 1.5, LIGHT_R = 16;
/** the rock's light no higher than this over the lamps, metres (from the first to the second) */
const RISE = [knob('t2rise0', 3), knob('t2rise1', 8)];
/** the spill's green over its red (0.24 was pale tan), and how far nearer the eye it is drawn (metres, share of the distance) */
const FACE = [knob('t2face0', 0.15), knob('t2face1', 0.45)];
/** the road's edge (its median width 5.5 m), the hot band by it (metres to fall to 1/e, and its strength over the
 *  broad light), and how much the ground's facing is wrapped (its boulders are finer than the grid) */
const EDGE = 2.75, HOT = [knob('t2hotr', 0.9), knob('t2hota', 9)], WRAP = knob('t2wrap', 0.4), DOWN = knob('t2down', 0.6), OFF = [knob('t2off0', 2.65), knob('t2off1', 3.5)];
/** a side of the road is a drop (no light) where the ground 5 m out lies this far under the grade: none at the
 *  first, all from the second */
const DROP = [knob('t2drop0', 1.0), knob('t2drop1', 0.3)];
/** (a road a point lies under counts this many metres further off for each metre under it) */
const PIX = knob('t2pix', 0.75);
const BLUE_CUT = knob('t2blue', 0.78), BLUE_RATE = knob('t2bluer', 2);
const SHELL_PULL = knob('t2shell', 2.6);
/** the brake lamps' red (November 29, the reviewer's count: 6,037 red px in his frame, 91 in ours): from the car's tail, back and round,
 *  at the bends (where it brakes) and a little all along; how far it carries (metres to 1/e), its strength */
const RED = [knob('t2red', 5.2), knob('t2redr', 2.3), knob('t2redb', 0.03)];
const STEEP = knob('t2steep', 3), UNDER = knob('t2under', 2);
/** (and its green over its red right by the road, where his bank goes yellow before orange and
 *  red; and its blue there: none at all read lemon) */
const HUE = knob('t2hue', 0.27), HUE_HOT = knob('t2huehot', 0.32), BLUE_HOT = knob('t2bluehot', 0.16), PULL = [knob('t2pull', 0.5), knob('t2pulld', 0.004)];
/** the spill's scale: (1 + this x the light) over what is drawn */
const SPILL_K = knob('t2k', 20);
/** the road's light where the lamps ran (his asphalt there: warm grey, 207 186 158) */
/** the share of that pull right by the road */
const PULL_ROAD = knob('t2pullroad', 0.25);
const ROADC = (q.get('t2roadc') ?? '1,0.83,0.6').split(',').map(Number);

export function createTrails2(o: Trails2Options): { meshes: THREE.Mesh[]; set: (v: Record<string, number>) => void; stats: Record<string, number> } {
  const { ctx, line } = o;
  const t0 = performance.now();
  /** the four strengths (1 as tuned; for looking: the switches, or window.__trails2.set({ white, orange, road, spill })) */
  const K = { white: uniform(knob('t2white', 1)), orange: uniform(knob('t2orange', 1)), road: uniform(knob('t2road', 1)), spill: uniform(knob('t2spill', 1)) };
  const n = line.length;
  // ---- the line: metres along it, its heading down (the car's way: toward the line's start), its right hand (as
  // descent-seam.ts's ribbon: offsets < 0 are the car's lane), and how sharply it turns (for the slow bends)
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]);
  const total = cum[n - 1] || 1;
  const px = new Float64Array(n), pz = new Float64Array(n), hx = new Float64Array(n), hz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[2] - a[2], m = Math.hypot(dx, dz) || 1;
    px[i] = -dz / m; pz[i] = dx / m;
    hx[i] = -dx / m; hz[i] = -dz / m; // down the road
  }
  /** the turn over 12 m either side, radians (0 straight, pi a hairpin) */
  const bend = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 6), b = Math.min(n - 1, i + 6);
    const c = hx[a] * hx[b] + hz[a] * hz[b];
    bend[i] = Math.acos(Math.max(-1, Math.min(1, c)));
  }

  /** a ribbon along the line: offsets across (metres), each vertex's height from y(i, offset); attributes `lane`
   *  (offset), `run` (share along, metres in all) and `bend` */
  const ribbon = (across: number[], y: (i: number, off: number) => number) => {
    const k = across.length;
    const pos = new Float32Array(n * k * 3), lane = new Float32Array(n * k), run = new Float32Array(n * k * 2), bnd = new Float32Array(n * k);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) {
        const v = i * k + j, off = across[j];
        pos[v * 3] = line[i][0] + px[i] * off;
        pos[v * 3 + 1] = y(i, off);
        pos[v * 3 + 2] = line[i][2] + pz[i] * off;
        lane[v] = off;
        run[v * 2] = cum[i] / total;
        run[v * 2 + 1] = total;
        bnd[v] = bend[i];
      }
      if (i < n - 1) for (let j = 0; j < k - 1; j++) { const v = i * k + j; idx.push(v, v + k, v + 1, v + 1, v + k, v + k + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('lane', new THREE.BufferAttribute(lane, 1));
    g.setAttribute('run', new THREE.BufferAttribute(run, 2));
    g.setAttribute('bend', new THREE.BufferAttribute(bnd, 1));
    g.setIndex(idx);
    return g;
  };

  const along: TslNode = attribute('run', 'vec2');
  const off: TslNode = attribute('lane', 'float');
  const bendA: TslNode = attribute('bend', 'float');
  /** lit from where the car came into its lane down to the car (a 2 m soft edge at each end), as today's */
  const e2: TslNode = along.y.reciprocal().mul(2);
  const span: TslNode = smoothstep(o.head.sub(e2), o.head.add(e2), along.x).mul(float(1).sub(smoothstep(o.top.sub(e2), o.top.add(e2), along.x)));
  const at: TslNode = along.x.sub(o.head).mul(along.y).div(6);
  const tip: TslNode = exp(at.mul(at).negate()).mul(o.tipK).mul(1.4);
  /** a long exposure collects more where the car went slowly: round the bends, up to twice */
  const slow: TslNode = float(1).add(smoothstep(0.3, 2.6, bendA).mul(1.0));
  /** drawn nearer the camera along its own line of sight (nothing moves on the screen): `a` metres and a share of
   *  the distance, past the road's own pull (road.ts NEAR: 0.03 m and 0.0012) */
  const nearer = (a: number, share: number): TslNode => {
    const toCam: TslNode = cameraPosition.sub(positionLocal);
    return positionLocal.add(normalize(toCam).mul(float(a).add(length(toCam).mul(share))));
  };
  const additive = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  ctx.onFrame(() => { railLight.head.value = o.head.value; railLight.top.value = o.top.value; railLight.glow.value = o.glow.value; });
  const meshes: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string, culled = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.renderOrder = ctx.order.afterWater;
    mesh.visible = false;
    mesh.frustumCulled = culled;
    ctx.world.add(mesh);
    meshes.push(mesh);
    return mesh;
  };

  // ---- 1. the streaks, at the lamps' height over the road (in the car's lane, out to its edge)
  {
    const across: number[] = [];
    for (let x = -2.9; x <= 2.1001; x += 0.1) across.push(Math.round(x * 100) / 100);
    const g = ribbon(across, (i) => line[i][1] + LAMP_H);
    // (each streak at least a pixel wide: at his grazing line the lanes behind are a few pixels deep, and a 7 cm core was
    // found by one row and missed by the next, a row of beads; a lamp has its own height, so it thins as (its width over
    // the drawn one) to the 0.4 and not away)
    const px1: TslNode = fwidth(off).mul(PIX);
    const d = (c: number, w: number): TslNode => { const we: TslNode = px1.mul(px1).add(w * w).sqrt(); const t: TslNode = off.sub(c).div(we); return exp(t.mul(t).negate()).mul(float(w).div(we).pow(0.4)); };
    const lampL = CAR_AT - LAMPS, lampR = CAR_AT + LAMPS;
    // white: the two headlamps' cores (0.07 m) in a 0.3 m bloom
    const core: TslNode = d(lampL, 0.07).add(d(lampR, 0.07)).add(d(lampL, 0.3).add(d(lampR, 0.3)).mul(0.18));
    // orange: two streaks inside the white pair, by the road's centre (his frame: orange lines beside the white ones,
    // toward the middle of the road), one along the lane's outer edge (the paint, the posts), and an amber glow
    const amber: TslNode = d(-0.12, 0.1).mul(0.8).add(d(0.42, 0.08).mul(0.55)).add(d(lampL, 0.6).add(d(lampR, 0.6)).mul(0.25));
    // red: the tail lamps of what went up the other lane, thin, by its outer edge: his frame has that line on the middle
    // straight and nowhere else (the road between 144 and 150.5 m)
    const red: TslNode = d(1.75, 0.08).mul(0.24).mul(smoothstep(144.8, 145.8, positionLocal.y)).mul(smoothstep(151.2, 150.2, positionLocal.y));
    const white: TslNode = vec3(1.0, 0.93, 0.82).mul(core).mul(K.white.mul(2.6));
    const colour: TslNode = vec3(1.0, 0.38, 0.05).mul(amber).add(vec3(1.0, 0.05, 0.02).mul(red)).mul(K.orange.mul(3.2));
    const m = additive();
    // (the coloured streaks from behind the car: along its length they were drawn over its doors)
    const car: TslNode = along.y.reciprocal();
    const spanTail: TslNode = span.mul(smoothstep(o.head.add(car.mul(2)), o.head.add(car.mul(7)), along.x));
    m.colorNode = white.mul(span.mul(slow).add(tip)).add(colour.mul(spanTail).mul(slow)).mul(o.glow);
    add(g, m, "trails2: the trail car's streaks");
  }

  // ---- 2. the road: the headlamps' pool on the asphalt, across its width, behind the car (and 20 m ahead of it)
  {
    const across: number[] = [];
    for (let x = -ROAD_HALF; x <= ROAD_HALF + 1e-6; x += 0.2) across.push(Math.round(x * 100) / 100);
    const g = ribbon(across, (i, x) => line[i][1] + 0.02 - CAMBER * Math.abs(x));
    const ahead: TslNode = along.y.reciprocal().mul(20);
    const lit: TslNode = smoothstep(o.head.sub(ahead), o.head, along.x).mul(float(1).sub(smoothstep(o.top.sub(e2), o.top.add(e2), along.x)));
    // brightest in the car's lane, about half in the other; the edges' paint catching it; soft to nothing at the edge
    const lane: TslNode = smoothstep(1.2, -0.6, off).mul(0.2).add(0.8);
    const t: TslNode = off.abs().sub(2.75).div(0.12);
    const paint: TslNode = exp(t.mul(t).negate()).mul(smoothstep(1.2, 0.3, fwidth(off)));
    const edge: TslNode = smoothstep(ROAD_HALF, ROAD_HALF - 0.9, off.abs());
    // (his road: warm grey where the lamps ran, 207 186 158 at the nearest bend, darker than its white streaks; amber
    // toward the edges, 157 93 41 at the edge; at 0.6 of the first round's, whose cream read as white edge to edge)
    const cream: TslNode = off.sub(CAR_AT).div(1.7);
    const gold: TslNode = mix(vec3(1.0, 0.5, 0.16), vec3(ROADC[0], ROADC[1], ROADC[2]), exp(cream.mul(cream).negate()));
    const tint: TslNode = mix(gold, vec3(1.0, 0.45, 0.12), smoothstep(1.9, 3.0, off.abs()));
    const col: TslNode = tint.mul(lane.mul(0.54).add(paint.mul(0.5))).mul(edge).mul(K.road.mul(0.6));
    const m = additive();
    m.colorNode = col.mul(lit.mul(slow).max(tip.mul(0.5))).mul(o.glow);
    m.positionNode = nearer(0.06, 0.0022);
    add(g, m, 'trails2: the headlamps on the road');
  }

  // ---- 3. the light on the rock: a grid within SPILL_R of the road, its light from the lamps at every station
  let spillStats: Record<string, number> = { vertices: 0, triangles: 0, ms: 0 };
  {
    const t1 = performance.now();
    // the stations by 10 m buckets
    const B = 10, key = (ix: number, iz: number) => ix * 100003 + iz;
    const buckets = new Map<number, number[]>();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const [x, , z] = line[i];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      const k = key(Math.floor(x / B), Math.floor(z / B));
      (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(i);
    }
    const near = (x: number, z: number, r: number, fn: (i: number) => void) => {
      const a = Math.floor((x - r) / B), b = Math.floor((x + r) / B), c = Math.floor((z - r) / B), d = Math.floor((z + r) / B);
      for (let ix = a; ix <= b; ix++) for (let iz = c; iz <= d; iz++) { const l = buckets.get(key(ix, iz)); if (l) for (const i of l) fn(i); }
    };
    // the lamps: one light a station, between the two headlamps, aimed down the road and a touch down
    const lx = new Float64Array(n), ly = new Float64Array(n), lz = new Float64Array(n), ax = new Float64Array(n), ay = new Float64Array(n), az = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      lx[i] = line[i][0] + px[i] * CAR_AT; ly[i] = line[i][1] + LAMP_H; lz[i] = line[i][2] + pz[i] * CAR_AT;
      const m = Math.hypot(hx[i], 0.06, hz[i]);
      ax[i] = hx[i] / m; ay[i] = -0.06 / m; az[i] = hz[i] / m;
    }
    // each side of the road at each station: how far the ground 5 m out lies under the grade (a drop: his parapets and
    // the road's lip keep the light off it; the lamps light what rises beside the road)
    const dropL = new Float64Array(n), dropR = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      dropL[i] = ctx.heightAt(line[i][0] - px[i] * 5, line[i][2] - pz[i] * 5) - line[i][1];
      dropR[i] = ctx.heightAt(line[i][0] + px[i] * 5, line[i][2] + pz[i] * 5) - line[i][1];
    }
    const W = Math.ceil((x1 - x0 + 2 * SPILL_R) / CELL) + 1, H = Math.ceil((z1 - z0 + 2 * SPILL_R) / CELL) + 1;
    const gx0 = x0 - SPILL_R, gz0 = z0 - SPILL_R;
    const vid = new Int32Array(W * H).fill(-1);
    /** a smooth noise in 3D, 0..1 */
    const vnoise3 = (x: number, y: number, z: number) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t);
      const u = s(x - xi), v = s(y - yi), w = s(z - zi);
      const hsh = (a: number, b: number, c: number) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
      const L = (a: number, b: number, t: number) => a + (b - a) * t;
      return L(L(L(hsh(xi, yi, zi), hsh(xi + 1, yi, zi), u), L(hsh(xi, yi + 1, zi), hsh(xi + 1, yi + 1, zi), u), v),
        L(L(hsh(xi, yi, zi + 1), hsh(xi + 1, yi, zi + 1), u), L(hsh(xi, yi + 1, zi + 1), hsh(xi + 1, yi + 1, zi + 1), u), v), w);
    };
    const pos: number[] = [], light: number[] = [], from: number[] = [], nrm: number[] = [], dist: number[] = [], Es: number[] = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = gx0 + i * CELL, z = gz0 + j * CELL;
      const y = ctx.heightAt(x, z);
      let dmin = Infinity, gradeY = 0, sNear = 0, best = Infinity;
      near(x, z, SPILL_R + 2, (s) => {
        // (to the line itself, not its 2 m stations: the stations' distance scalloped the hot band's edge on the asphalt)
        for (const t of [s - 1, s + 1]) {
          if (t < 0 || t >= n) continue;
          const ex = line[t][0] - line[s][0], ez = line[t][2] - line[s][2], l2 = ex * ex + ez * ez || 1;
          const u = Math.min(1, Math.max(0, ((x - line[s][0]) * ex + (z - line[s][2]) * ez) / l2));
          const d = Math.hypot(line[s][0] + ex * u - x, line[s][2] + ez * u - z);
          // (the road it rises beside, before a nearer one it lies under: between two hairpins the cut face took the
          // upper road's side and drop, and went dark in a hard-edged patch in the middle of the lit rock, November 29)
          const gy = line[s][1] + (line[t][1] - line[s][1]) * u, c = d + UNDER * Math.max(0, gy - y - 0.4);
          if (c < best) { best = c; dmin = d; gradeY = gy; sNear = u < 0.5 ? s : t; }
        }
      });
      if (dmin > SPILL_R) continue;
      // (on the asphalt the road's own grade: the ground under it is cut 5 cm below)
      // (and at the near bend the drawn ground's bumps stand up to a metre over these heights, and cut dark holes in
      // the light beside the road: it is lifted over them there, from a little off the asphalt)
      const bumps = 1.2 * Math.min(1, Math.max(0, (dmin - HALF) / 0.6)) * Math.exp(-(((gradeY - 137.4) / 0.6) ** 2));
      const yy = dmin < HALF ? Math.max(y, gradeY - CAMBER * dmin) : y + bumps;
      const e = 0.75;
      const nxr = -(ctx.heightAt(x + e, z) - ctx.heightAt(x - e, z)) / (2 * e), nzr = -(ctx.heightAt(x, z + e) - ctx.heightAt(x, z - e)) / (2 * e);
      const nm = Math.hypot(nxr, 1, nzr), nx = nxr / nm, ny = 1 / nm, nz = nzr / nm;
      let E = 0, S = 0, S2 = 0, R = 0;
      near(x, z, LIGHT_R, (s) => {
        const dx = x - lx[s], dy = yy + 0.3 - ly[s], dz = z - lz[s];
        const d = Math.hypot(dx, dy, dz);
        if (d > LIGHT_R || d < 1e-3) return;
        const ux = dx / d, uy = dy / d, uz = dz / d;
        // how squarely the ground faces the lamp (wrapped a little: the rock's relief is finer than this grid's)
        const face = (-(nx * ux + ny * uy + nz * uz) + WRAP) / (1 + WRAP);
        if (face <= 0) return;
        const c = ux * ax[s] + uy * ay[s] + uz * az[s];
        const t = Math.min(1, Math.max(0, (c - 0.55) / 0.42));
        const beam = t * t * (3 - 2 * t) + 0.25;
        const fall = Math.exp(-d / REACH);
        // (no higher than a few metres over the lamps: the crests above a cutting are dark in his frame)
        const rise = 1 - Math.min(1, Math.max(0, (dy - RISE[0]) / (RISE[1] - RISE[0])));
        let w = face * beam * fall * rise * (1 + Math.min(1, Math.max(0, (bend[s] - 0.3) / 2.3)));
        // (the brake lamps: back from the car and to its sides, where it turns)
        // (in his frame it is red at the left hairpin, the road at 150 to 152.5 m, and at the near bend, 135 to 138 m; the other
        // bends are white and amber)
        const brake = Math.min(1, Math.max(0, (bend[s] - 0.15) / 0.8)) * (RED[2] + Math.exp(-(((line[s][1] - 151.2) / 2) ** 2)) + Math.exp(-(((line[s][1] - 136.6) / 2) ** 2)));
        let wr = face * Math.min(1, Math.max(0, 0.75 - c)) * Math.exp(-d / RED[1]) * rise * brake * RED[0];
        if (w < 1e-5 && wr < 1e-5) return;
        // (and only rock the lamp can see: the island's heights along the way, every metre or so, softly)
        const k = Math.min(10, Math.ceil(d / 1.2));
        for (let st = 1; st < k && (w > 0 || wr > 0); st++) {
          const f = st / k, over = ctx.heightAt(lx[s] + dx * f, lz[s] + dz * f) - (ly[s] + dy * f);
          const open = 1 - Math.min(1, Math.max(0, (over + 0.15) / 0.5));
          w *= open; wr *= open;
        }
        R += wr;
        E += w; S += w * cum[s]; S2 += w * cum[s] * cum[s];
      });
      // (none on the asphalt itself, the road's ribbon lights it; and none at the grid's edge; every point within
      // its reach is kept, lit or not, so the grid has no ragged edge of its own)
      // (where its light came from along the road, before the fades below; a point the lamps never reach keeps the
      // nearest station's, so the grid's triangles never mix in a stranger's)
      const m = E > 1e-6 ? S / E : cum[sNear], sd = E > 1e-6 ? Math.sqrt(Math.max(0, S2 / E - m * m)) : 0;
      // (the fade off the asphalt and the hot edge by the road are drawn per pixel, from `spillD`; here only the grid's
      // own edge)
      E *= Math.min(1, Math.max(0, (SPILL_R - dmin) / 3));
      R *= Math.min(1, Math.max(0, (SPILL_R - dmin) / 3));
      // (a steep bank takes more: it faces the lamps, and his cut face is lit to its top)
      E *= 1 + STEEP * Math.min(1, Math.max(0, (0.8 - ny) / 0.4));
      const side = (x - line[sNear][0]) * px[sNear] + (z - line[sNear][2]) * pz[sNear];
      const drop = side < 0 ? dropL[sNear] : dropR[sNear];
      E *= Math.min(1, Math.max(0, (drop + DROP[0]) / (DROP[0] - DROP[1])));
      R *= Math.min(1, Math.max(0, (drop + DROP[0] + 0.6) / (DROP[0] - DROP[1])));
      // (his cut face takes the light unevenly: the stained rock burns orange beside pale stone, over two or three metres)
      const st3 = vnoise3(x / 2.6, yy / 1.7, z / 2.6);
      Es.push(E);
      vid[j * W + i] = pos.length / 3;
      pos.push(x, yy, z);
      light.push(E, R, st3);
      from.push(m / total, (sd + 3) / total);
      nrm.push(nx, ny, nz);
      dist.push(dmin, yy - gradeY);
    }
    const idx: number[] = [];
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = vid[j * W + i], b = vid[j * W + i + 1], c = vid[(j + 1) * W + i], d = vid[(j + 1) * W + i + 1];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      // (a cell the lamps leave dark is not drawn: (1 + under 0.005) of what is there, nothing to see, at a cost)
      if (Math.max(...[a, b, c, d].map((v) => light[v * 3] + light[v * 3 + 1])) * SPILL_K < 0.005) continue;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('spillE', new THREE.Float32BufferAttribute(light, 3));
    g.setAttribute('spillAt', new THREE.Float32BufferAttribute(from, 2));
    g.setAttribute('spillN', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('spillD', new THREE.Float32BufferAttribute(dist, 2));
    g.setIndex(idx);
    // lit as the car passes the stations its light came from (it drives toward the line's start: lower shares)
    const f: TslNode = attribute('spillAt', 'vec2');
    const passed: TslNode = float(1).sub(smoothstep(f.x.sub(f.y), f.x.add(f.y), o.head));
    const E3: TslNode = attribute('spillE', 'vec3');
    const E: TslNode = E3.x;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    // what is drawn there times (1 + the light): the rock's own colour and relief, lit
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.DstColorFactor;
    m.blendDst = THREE.OneFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    // (only ground that faces the eye: the far side of a crest, pulled nearer below, would show over it as a rim)
    const facing: TslNode = smoothstep(FACE[0], FACE[1], dot(attribute('spillN', 'vec3'), normalize(cameraPosition.sub(positionLocal))));
    // (hottest on the rock right by the road, as his bank is, falling back to dark within a few metres: by each pixel's
    // distance from the road (across, and up over the lamps), finer than the grid's cells; nothing on the asphalt)
    const dd: TslNode = attribute('spillD', 'vec2');
    const edgeD: TslNode = length(vec3(dd.x.sub(EDGE).max(0), dd.y.sub(LAMP_H).max(0), 0));
    // (and none down the drop below the road: his parapets and the road's lip keep it dark there; the lamps light
    // what rises beside the road)
    const notBelow: TslNode = smoothstep(-DOWN, -0.05, dd.y);
    const heat: TslNode = exp(edgeD.div(HOT[0]).negate());
    const hot: TslNode = heat.mul(HOT[1]).add(1);
    const offRoad: TslNode = smoothstep(OFF[0], OFF[1], dd.x);
    const stain: TslNode = smoothstep(0.25, 0.75, E3.z);
    // (redder amber where the brake lamps light it: the two bends of his frame)
    const redIn: TslNode = float(1).sub(exp(E3.y.mul(-2)));
    const amberL: TslNode = vec3(1.0, mix(float(HUE).mul(mix(float(1), float(0.72), redIn)).mul(mix(float(1.2), float(0.72), stain)), float(HUE_HOT), heat.mul(heat)), heat.mul(heat).mul(BLUE_HOT)).mul(mix(float(0.8), float(1.25), stain)).mul(E).mul(hot);
    const masks: TslNode = K.spill.mul(SPILL_K).mul(offRoad).mul(notBelow).mul(passed).mul(facing).mul(max(o.glow, float(0))).div(0.85);
    // (what is drawn there is the rock in the night sky's blue: times a warm light it came out salmon. Where the lamps are
    // the light, the sky's blue is set down under them, as his long exposure's balance has it: the target is a half float,
    // so the factor may go under 1. The same for the green under the brake lamps' red)
    const under: TslNode = float(1).sub(exp(E.mul(hot).add(E3.y.mul(4)).mul(masks).mul(-BLUE_RATE)));
    const redK: TslNode = float(1).sub(exp(E3.y.mul(masks).mul(-1.2)));
    m.colorNode = amberL.add(vec3(1.0, 0.13, 0.012).mul(E3.y)).mul(masks).sub(vec3(0, redK.mul(0.4), under.mul(BLUE_CUT).add(redK.mul(0.22))));
    // (nearer: the rock's own outcrops stand a metre or so off the island's heights, and the lamps light them too)
    // (less by the road: at his grazing sight line a metre nearer is a metre out over the asphalt, where the ground's
    // own depth cut the light in a ragged edge along the lane, November 29)
    const pullK: TslNode = mix(float(PULL_ROAD), float(1), smoothstep(EDGE + 0.2, EDGE + 1.3, dd.x));
    // (under ?rock2=1 the ground of his faces is set back up to 2 m behind the shaped rock (rock2.ts), and this grid lies on
    // the ground: on steep ground, off the road, the light is drawn that much nearer, or the shell hid it in hard-edged
    // patches; along the eye's own line, so nothing moves on screen)
    const shellPull: TslNode = ROCK2_ON ? smoothstep(0.82, 0.55, attribute('spillN', 'vec3').y).mul(smoothstep(EDGE + 0.5, EDGE + 1.8, dd.x)).mul(SHELL_PULL) : float(0);
    {
      const toCam: TslNode = cameraPosition.sub(positionLocal);
      m.positionNode = positionLocal.add(normalize(toCam).mul(float(PULL[0]).add(length(toCam).mul(PULL[1])).mul(pullK).add(shellPull)));
    }
    // (before the streaks and the road's light, so it multiplies the rock and the asphalt, never the light added on them)
    add(g, m, 'trails2: the headlamps on the rock', false).renderOrder = ctx.order.afterWater - 1;
    Es.sort((a, b) => a - b);
    const pct = (f: number) => Math.round((Es[Math.floor(f * (Es.length - 1))] ?? 0) * 1000) / 1000;
    spillStats = { vertices: pos.length / 3, triangles: idx.length / 3, ms: Math.round(performance.now() - t1), p50: pct(0.5), p90: pct(0.9), p99: pct(0.99), max: pct(1) } as typeof spillStats;
  }
  const set = (v: Partial<Record<keyof typeof K, number>>) => { for (const k of Object.keys(v) as (keyof typeof K)[]) K[k].value = v[k]!; ctx.requestFrame(); };
  return { meshes, set, stats: { ms: Math.round(performance.now() - t0), ...Object.fromEntries(Object.entries(spillStats).map(([k, v]) => ['spill_' + k, v])) } };
}
