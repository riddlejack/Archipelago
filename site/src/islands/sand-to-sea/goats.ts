// Sand to sea island: the two feral goats on the ledge of the Cap de Formentor cliff (Jack, November 7: "I saw goats
// there, goats on the cliff, like eating grass ... two goats"; his frame mallorca-20250406-009, 6 April 2025, 19:09,
// 65 mm, from 64 to 68 m above and behind them: one grazing head down, one walking along the slope; both ginger-tan in
// the low sun, a dark dorsal stripe, dark lower legs, a darker face and beard: the Mallorcan feral goat).
//
// THE GOAT is "Goat" by Tolibjon (https://sketchfab.com/3d-models/goat-15692d6248564a19bf2514ce2344ce70), CC BY 4.0:
// one static mesh of a white goat, baked by pipeline/sand_to_sea_goats.py into /_islands/sand-to-sea/goat.bin (its
// docstring is the manual): set to 0.62 m at the withers (0.69 m nose to tail, as the two read in his frame), its long
// scimitar horns drawn in to a doe's short swept horns, its coat regraded from the paint to his frame's colours, simplified
// to 24,998 triangles, and two vec4 weights a vertex for the bend below. Credit: "Goat" by Tolibjon, licensed under
// CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/); recoated, horns drawn in, scaled and simplified.
//
// THE BEND (the vertex stage on the static mesh; the same in the shadow's pass, as material.positionNode). In the goat's
// own frame (x forward, y up, z to its right; origin on the ground under the middle of its back):
//  - each leg folds at its knee (the carpus in front, the hoof back and up; the hock behind, the hoof forward and up)
//    and swings about its top, by its weights (_leg: which leg, the swing's share, the knee's share), and is lengthened
//    or shortened from the body down by its hoof's lift (the slope under it against the body's plane);
//  - the neck turns about its base low in the chest, then about its middle, the head about the poll and the jaw about
//    its hinge (_neck), each joint carried by the ones before it (their places worked out here on the CPU, per goat), and
//    the neck lengthens a little as it is lowered (a goat's S-bent neck straightens: the file's goat holds its head high
//    and could not otherwise reach the grass); the head and neck turn sideways about the base;
//  - normals turned by the same angles.
//
// WHAT THEY DO (a function of the clock alone: ?t= holds it, and a held clock shows one moment). Each goat walks a small
// oval over a loop of about four minutes: grazing most of the time (head down, the muzzle on the grass under it: the
// neck's base angle eased so the muzzle meets the island's ground; sweeping the head slowly side to side, a tug at a
// bite every 1.3 s or so, chewing), now and then head up to look round (4 to 6 s), now and then a slow walk of half a
// metre along the slope, head carried low, and twice a loop a U-turn of 0.8 m toward the upslope side (away from the
// sea), so it comes back where it began. A walk is a lateral-sequence walk (hind left, fore left, hind right, fore
// right), a stride of 0.36 m every 1.1 s, its legs' phase run on the ground covered, so a planted hoof keeps its place
// (each leg in stance three fifths of the stride, swept back as the body goes forward; in swing, forward with its knee
// folded); the swing eases in and out with the pace, so the first and last steps slide a few centimetres at most. The
// body sits on the ground under its four hooves: pitched along the slope wholly, rolled across it by half (a goat stands
// across a slope with its body nearer level than the hill), each hoof's leg taking up the rest.
// Goat B (the second) is walking at t = 0 (to about t = 2.5), as in his frame; goat A grazes.
//
// LIGHT. The cape's people's (life.ts, `lit`): the standard material under the island's sun, sky fill and dome, the
// cape's share of the sky (SKY_SHARE) and its warm bounce (BOUNCE x capeDaylight). They cast and receive the island's
// shadows; they are moving casters (ctx.shadows.moving: their own map, redrawn with them alone on a frame they moved),
// and as their bend is in the shader, a frame where a goat's pose has moved on enough (or at most every quarter second
// while it does) moves a marker under them, so the map is redrawn; at the governor's floor that stops (their shadows as
// last drawn, as the standing people's).
//
// COST. Two draws and two shadow draws of 24,998 triangles (one geometry, one material: the per-goat pose is in object
// uniforms); about 1.5 MB fetched once. Beyond 100 m from the eye they neither cast nor are movers (CAST_REACH), beyond
// 600 m they are not drawn. ?goats=0 (or off) leaves them out.
//
// API: createGoats(ctx, { goats: [{ x, z, heading }] }): world x, z (metres; the goat stands on ctx.heightAt there) and
// heading in radians: the goat faces world (cos heading, 0, sin heading), heading = atan2(dz, dx) of the way it faces.
// The caller adds `group` to ctx.world.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, cos, float, mx_noise_float, normalLocal, positionGeometry, positionLocal, select, sin, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { IslandContext } from '../types';
import { capeDaylight } from './cape-ground';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type V2 = [number, number];

const GOAT_URL = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/sand-to-sea/goat.bin`;
/** the cape's share of the sky's light and its warm bounce (life.ts, road.ts, cape-ground.ts) */
const SKY_SHARE = 0.7, BOUNCE: [number, number, number] = [0.1, 0.075, 0.04];

// ---- the goat's skeleton, as the bake made it (pipeline/sand_to_sea_goats.py JOINTS, LEGS, LEG_TOP, KNEE; the file's
// extras carry the same and are read in its place when present)
interface Rig {
  joints: { base: V2; mid: V2; poll: V2; jaw: V2 };
  legs: V2[];
  legTop: { fore: number; hind: number };
  knee: { fore: number; hind: number };
  hooves: [number, number, number][];
  nose: [number, number, number];
}
const RIG: Rig = {
  joints: { base: [0.17, 0.4], mid: [0.225, 0.56], poll: [0.282, 0.7], jaw: [0.3, 0.655] },
  legs: [[0.153, -0.086], [0.148, 0.065], [-0.184, -0.091], [-0.184, 0.078]],
  legTop: { fore: 0.34, hind: 0.36 },
  knee: { fore: 0.19, hind: 0.215 },
  hooves: [[0.1742, 0.0133, -0.0994], [0.1649, 0.0084, 0.0707], [-0.1656, 0.013, -0.1157], [-0.1715, 0.0164, 0.1005]],
  nose: [0.4226, 0.6195, -0.0253],
};

// ---- poses: the neck's base, middle and poll turns (radians, + lifts the nose) and the neck's lengthening (m)
const D = Math.PI / 180;
const GRAZE = { a0: -95 * D, a1: -35 * D, a2: 60 * D, e: 0.1 };
// (the walk's head carried forward about level with the back, as his walking goat's: at -45 degrees it read as grazing)
const WALK = { a0: -20 * D, a1: -8 * D, a2: 10 * D, e: 0.02 };
const LOOK = { a0: 6 * D, a1: 0, a2: -6 * D, e: 0 };
/** goat B's coat against A's (linear factors): his B is darker, sRGB 131 85 54 against A's 193 131 76 in the same light
 *  (the same hue, red to green 1.5; part of that is its turn from the sun) */
const COAT_B: [number, number, number] = [0.6, 0.6, 0.6];
/** both coats' grade toward his 009's tan (linear factors on the bake) */
const COAT_GRADE: [number, number, number] = [1.6, 1.95, 2.35];
/** seconds a pose takes to give way to the next */
const BLEND = 1.2;
/** the walk: metres a stride (each hoof's step), seconds a stride, the share of it a hoof is planted, the legs' phases
 *  (fore left, fore right, hind left, hind right: a lateral sequence, hind left first), the knee's fold at mid-swing
 *  (fore, hind) */
const STRIDE = 0.36, STRIDE_S = 1.1, DUTY = 0.6, LEG_PHASE = [0.25, 0.75, 0, 0.5], FOLD = [-50 * D, 38 * D];
const PACE = STRIDE / STRIDE_S;
/** the body's pitch along the slope and its roll across it, each a share of the slope's under its hooves and held to
 *  a most (radians): a goat on a steep face stands with its legs nearer the vertical than the face's normal, its body
 *  nearer level, its uphill legs folded; and each hoof's lift (m) held to a range, the body set so a hoof sinks a
 *  little before one floats */
const PITCH_SHARE = 0.7, PITCH_MAX = 22 * Math.PI / 180, ROLL_SHARE = 0.4, ROLL_MAX = 14 * Math.PI / 180;
const LIFT_MIN = -0.07, LIFT_MAX = 0.12;
/** the marker's least change of pose (radians, summed) and its least interval (s) for a shadow redraw */
const SHADOW_STEP = 0.04, SHADOW_EVERY = 0.25;
/** metres from the eye within which they cast (as movers) and within which they are drawn at all. Beyond the first a
 *  goat's shadow is under a texel of the slab's map, and as movers with no near map holding them every pose they
 *  took redrew every map whole (the default first view stands 158 m off); beyond the second a goat is under a pixel */
const CAST_REACH = 100, DRAW_REACH = 600;

type Kind = 'graze' | 'look' | 'walk';
interface Bout { kind: Kind; t0: number; t1: number; from: [number, number, number]; to: [number, number, number]; arc?: { c: V2; r: number; sigma: number; h0: number } }

/** a small seeded random (as life.ts's) */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * A goat's loop: from its place and heading, an oval walked in four legs (a straight of d, a U-turn of radius r toward
 * side sigma, the straight back, the U-turn home), with grazes and looks between. `walkFirst` starts it on its first
 * straight (goat B in his frame).
 */
function loopOf(x: number, z: number, h: number, sigma: number, r: () => number, walkFirst: boolean): { bouts: Bout[]; period: number } {
  const bouts: Bout[] = [];
  let t = 0;
  let at: [number, number, number] = [x, z, h];
  const stay = (kind: Kind, dur: number) => { bouts.push({ kind, t0: t, t1: t + dur, from: at, to: at }); t += dur; };
  const straight = (d: number) => {
    const to: [number, number, number] = [at[0] + Math.cos(at[2]) * d, at[1] + Math.sin(at[2]) * d, at[2]];
    const dur = d / PACE + 0.8;
    bouts.push({ kind: 'walk', t0: t, t1: t + dur, from: at, to });
    t += dur;
    at = to;
  };
  const uturn = (rad: number) => {
    const n: V2 = [-Math.sin(at[2]), Math.cos(at[2])];
    const c: V2 = [at[0] + sigma * rad * n[0], at[1] + sigma * rad * n[1]];
    const h1 = at[2] + sigma * Math.PI;
    const to: [number, number, number] = [c[0] + sigma * rad * Math.sin(h1), c[1] - sigma * rad * Math.cos(h1), h1];
    const dur = (Math.PI * rad) / PACE + 0.8;
    bouts.push({ kind: 'walk', t0: t, t1: t + dur, from: at, to, arc: { c, r: rad, sigma, h0: at[2] } });
    t += dur;
    at = to;
  };
  // (the walking goat's straights longer: it is caught mid-walk at the loop's start)
  const d = walkFirst ? 0.95 : 0.45 + 0.25 * r(), rad = 0.36 + 0.08 * r();
  const g = (a: number, b: number) => a + (b - a) * r();
  for (let half = 0; half < 2; half++) {
    if (!(walkFirst && half === 0)) stay('graze', g(18, 34));
    straight(d);
    stay('graze', g(24, 40));
    stay('look', g(4, 6));
    stay('graze', g(14, 26));
    uturn(rad);
    stay('graze', g(20, 36));
    stay('look', g(4, 6));
    if (walkFirst && half === 1) stay('graze', g(18, 30));
  }
  // (the last U-turn ends where the loop began, its heading a whole turn on)
  return { bouts, period: t };
}

export function createGoats(ctx: IslandContext, o: { goats: { x: number; z: number; heading: number }[] }): { group: THREE.Group } | null {
  const q = ctx.query;
  if (q.get('goats') === '0' || q.get('goats') === 'off' || o.goats.length === 0) return null;
  const held = q.has('t') ? Number(q.get('t')) : null;
  const group = new THREE.Group();
  group.name = 'cape goats';
  let rig: Rig = RIG;

  // ---- each goat's loop (upslope: the side of its first straight's end where the ground is higher)
  const goats = o.goats.map((g, i) => {
    const n: V2 = [-Math.sin(g.heading), Math.cos(g.heading)];
    const sigma = ctx.heightAt(g.x + n[0] * 0.8, g.z + n[1] * 0.8) >= ctx.heightAt(g.x - n[0] * 0.8, g.z - n[1] * 0.8) ? 1 : -1;
    const L = loopOf(g.x, g.z, g.heading, sigma, rng(20250406 + 97 * i), i === 1);
    // (goat B's clock 1.4 s into its first walk at t = 0: at its full pace, mid-stride, as in his frame; goat A's 1.7 s
    // into its first graze, past the blend from the loop's last look, so it is head down at t = 0 as in his frame)
    return { ...L, offset: i === 1 ? 1.4 : BLEND + 0.5, seed: 1.7 + 2.3 * i, mesh: null as THREE.Mesh | null, sent: [0, 0, 0, 0, 0], sentAt: -1e9, marker: new THREE.Object3D() };
  });

  // ---- where a goat is and what it does at loop time lt
  const boutAt = (B: Bout[], lt: number): number => {
    let lo = 0, hi = B.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (B[m].t0 <= lt) lo = m; else hi = m - 1; }
    return lo;
  };
  /** the place on a walk bout at its share u of the way (eased), and the distance covered */
  const along = (b: Bout, u: number): { x: number; z: number; h: number; s: number } => {
    const e = u * u * (3 - 2 * u);
    if (b.arc) {
      const { c, r, sigma, h0 } = b.arc;
      const h = h0 + sigma * Math.PI * e;
      return { x: c[0] + sigma * r * Math.sin(h), z: c[1] - sigma * r * Math.cos(h), h, s: Math.PI * r * e };
    }
    const d = Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1]);
    return { x: lerp(b.from[0], b.to[0], e), z: lerp(b.from[1], b.to[1], e), h: b.from[2], s: d * e };
  };
  /** the head's pose for a kind at time t (its own small motions included) */
  const headOf = (kind: Kind, t: number, seed: number) => {
    if (kind === 'graze') {
      const tug = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, ((t / 1.3 + seed) % 1) / 0.3))), 2);
      return {
        a0: GRAZE.a0, a1: GRAZE.a1 + 0.07 * tug, a2: GRAZE.a2 - 0.05 * tug, e: GRAZE.e,
        yaw: 0.22 * Math.sin(0.55 * t + seed * 3) + 0.1 * Math.sin(1.7 * t + seed * 7),
        jaw: -0.06 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 1.6 * t + seed)), graze: 1,
      };
    }
    if (kind === 'look') {
      return { a0: LOOK.a0, a1: LOOK.a1 + 0.05 * Math.sin(0.9 * t + seed), a2: LOOK.a2, e: LOOK.e, yaw: 0.55 * Math.sin(0.35 * t + seed * 5),
        jaw: -0.05 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 1.5 * t + seed)), graze: 0 };
    }
    return { a0: WALK.a0, a1: WALK.a1 + 0.04 * Math.sin(2 * Math.PI * 2 * (t / STRIDE_S)), a2: WALK.a2, e: WALK.e, yaw: 0.05 * Math.sin(0.7 * t + seed), jaw: 0, graze: 0 };
  };
  const rz = (p: V2, c: V2, a: number): V2 => {
    const dx = p[0] - c[0], dy = p[1] - c[1], ca = Math.cos(a), sa = Math.sin(a);
    return [c[0] + dx * ca - dy * sa, c[1] + dx * sa + dy * ca];
  };
  /** the chain's carried pivots (goat frame) for neck turns a0, a1, a2, and the neck's direction (base to poll) */
  const chain = (a0: number, a1: number, a2: number) => {
    const { base, mid, poll, jaw } = rig.joints;
    const M = rz(mid, base, a0);
    const P = rz(rz(poll, base, a0), M, a1);
    const J = rz(rz(rz(jaw, base, a0), M, a1), P, a2);
    const dl = Math.hypot(P[0] - base[0], P[1] - base[1]);
    const dn: V2 = [(P[0] - base[0]) / dl, (P[1] - base[1]) / dl];
    const nose = rz(rz(rz([rig.nose[0], rig.nose[1]], base, a0), M, a1), P, a2);
    return { M, P, J, dn, nose };
  };

  const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(0, 0, 0, 'YZX'), tmpV = new THREE.Vector3();
  /** pose goat k at island time t: its mesh's place, turn and uniforms */
  const pose = (k: number, time: number): void => {
    const G = goats[k];
    const m = G.mesh;
    if (!m) return;
    const lt = (((time + G.offset) % G.period) + G.period) % G.period;
    const i = boutAt(G.bouts, lt), b = G.bouts[i];
    // place and heading; the walk's distance covered and its pace's share (the legs' swing eases in and out with it)
    let x = b.from[0], z = b.from[1], h = b.from[2], s = 0, env = 0;
    if (b.kind === 'walk') {
      const u = Math.min(1, Math.max(0, (lt - b.t0) / (b.t1 - b.t0)));
      const a = along(b, u);
      x = a.x; z = a.z; h = a.h; s = a.s;
      env = Math.min(1, 6 * u * (1 - u) * 1.15);
    }
    // the head: this bout's pose, eased in from the last one's
    const prev = G.bouts[(i - 1 + G.bouts.length) % G.bouts.length];
    const w = smooth(0, BLEND, lt - b.t0);
    const hp = headOf(prev.kind, time, G.seed), hc = headOf(b.kind, time, G.seed);
    const hd = { a0: lerp(hp.a0, hc.a0, w), a1: lerp(hp.a1, hc.a1, w), a2: lerp(hp.a2, hc.a2, w), e: lerp(hp.e, hc.e, w), yaw: lerp(hp.yaw, hc.yaw, w), jaw: lerp(hp.jaw, hc.jaw, w), graze: lerp(hp.graze, hc.graze, w) };
    // ---- the body on the ground under its hooves
    const c = Math.cos(h), sn = Math.sin(h);
    const toWorld = (lx: number, lz: number): V2 => [x + lx * c - lz * sn, z + lx * sn + lz * c];
    const gH = rig.hooves.map((p) => { const [wx, wz] = toWorld(p[0], p[2]); return ctx.heightAt(wx, wz); });
    const fh = ((rig.hooves[0][0] + rig.hooves[1][0]) - (rig.hooves[2][0] + rig.hooves[3][0])) / 2;
    const lr = ((rig.hooves[1][2] + rig.hooves[3][2]) - (rig.hooves[0][2] + rig.hooves[2][2])) / 2;
    const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));
    const pitch = clamp(PITCH_SHARE * Math.atan2((gH[0] + gH[1] - gH[2] - gH[3]) / 2, fh), PITCH_MAX);
    const roll = clamp(ROLL_SHARE * Math.atan2((gH[1] + gH[3] - gH[0] - gH[2]) / 2, lr), ROLL_MAX);
    // world: turned to its heading about y (local x to (cos h, sin h)), pitched about its z, rolled about its x (its
    // right side up by `roll`)
    tmpE.set(-roll, -h, pitch, 'YZX');
    tmpQ.setFromEuler(tmpE);
    const lifts = [0, 0, 0, 0];
    let y0 = 0;
    for (let j = 0; j < 4; j++) {
      tmpV.set(rig.hooves[j][0], 0, rig.hooves[j][2]).applyQuaternion(tmpQ);
      lifts[j] = gH[j] - tmpV.y;
      y0 += lifts[j] / 4;
    }
    // (the body at the mean of its hooves' grounds, raised if a hoof would have to fold more than LIFT_MAX, and never so
    // high that a hoof would have to reach down more than -LIFT_MIN: there an uphill hoof sinks rather than one floats)
    y0 = Math.min(Math.max(y0, Math.max(...lifts) - LIFT_MAX), Math.min(...lifts) - LIFT_MIN);
    for (let j = 0; j < 4; j++) lifts[j] = Math.max(LIFT_MIN, Math.min(LIFT_MAX, lifts[j] - y0));
    m.position.set(x, y0, z);
    m.quaternion.copy(tmpQ);
    // ---- the muzzle onto the grass while grazing: the neck's base turn eased until the muzzle meets the ground there
    let a0 = hd.a0;
    if (hd.graze > 0.01) {
      for (let it = 0; it < 3; it++) {
        const ch = chain(a0, hd.a1, hd.a2);
        const nose: V2 = [ch.nose[0] + ch.dn[0] * hd.e, ch.nose[1] + ch.dn[1] * hd.e];
        tmpV.set(nose[0], nose[1], rig.nose[2]).applyQuaternion(tmpQ);
        const [wx, wz] = [x + tmpV.x, z + tmpV.z];
        const above = y0 + tmpV.y - (ctx.heightAt(wx, wz) + 0.015);
        const reach = Math.max(0.15, Math.hypot(nose[0] - rig.joints.base[0], nose[1] - rig.joints.base[1]));
        a0 = Math.max(hd.a0 - 0.45, Math.min(hd.a0 + 0.45, a0 - hd.graze * Math.asin(Math.max(-0.9, Math.min(0.9, above / reach)))));
      }
    }
    const ch = chain(a0, hd.a1, hd.a2);
    // ---- the legs: each one's swing and knee fold on the walk's distance
    const swing = [0, 0, 0, 0], fold = [0, 0, 0, 0];
    if (env > 0) {
      for (let j = 0; j < 4; j++) {
        const f = (((s / STRIDE + LEG_PHASE[j]) % 1) + 1) % 1;
        const len = (j < 2 ? rig.legTop.fore : rig.legTop.hind) - 0.01;
        let u: number, k = 0;
        if (f < DUTY) u = STRIDE * (DUTY / 2 - f);
        else {
          const v = (f - DUTY) / (1 - DUTY);
          u = -STRIDE * DUTY / 2 + STRIDE * DUTY * (v * v * (3 - 2 * v));
          k = Math.sin(Math.PI * v);
        }
        swing[j] = Math.asin(Math.max(-0.9, Math.min(0.9, u / len))) * env;
        fold[j] = k * (j < 2 ? FOLD[0] : FOLD[1]) * env;
      }
    }
    const tail = 0.25 * Math.pow(Math.max(0, Math.sin(time * 0.37 + G.seed * 11)), 12);
    const ud = m.userData as GoatPose;
    ud.neck.set(a0, hd.a1, hd.a2, hd.jaw);
    ud.misc.set(hd.yaw, hd.e, tail, 0);
    ud.piv.set(ch.M[0], ch.M[1], ch.P[0], ch.P[1]);
    ud.piv2.set(ch.J[0], ch.J[1], ch.dn[0], ch.dn[1]);
    ud.swing.set(swing[0], swing[1], swing[2], swing[3]);
    ud.fold.set(fold[0], fold[1], fold[2], fold[3]);
    ud.lift.set(lifts[0], lifts[1], lifts[2], lifts[3]);
    // ---- the shadow's marker: moved when the pose has moved on enough (the movers' map is redrawn on a moved matrix)
    const now = [a0 + hd.a1 + hd.a2, hd.yaw, swing[0] + swing[2], swing[1] + swing[3], fold[0] + fold[3]];
    const moved = now.reduce((acc, v, j) => acc + Math.abs(v - G.sent[j]), 0);
    if (casting && !ctx.governor.floor && moved > SHADOW_STEP && Math.abs(time - G.sentAt) >= SHADOW_EVERY) {
      G.sent = now;
      G.sentAt = time;
      G.marker.position.x = (G.marker.position.x + 1) % 1024;
    }
  };

  // ---- the material: the island's light as the cape's people take it; the bend in the vertex stage (above)
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  mat.name = 'cape goats';
  const objU = <T>(get: (p: GoatPose) => T, init: T): N =>
    (uniform(init as never) as N).onObjectUpdate(({ object }: { object: THREE.Object3D }) => get(object.userData as GoatPose));
  const uNeck = objU((p) => p.neck, new THREE.Vector4());
  const uMisc = objU((p) => p.misc, new THREE.Vector4());
  const uPiv = objU((p) => p.piv, new THREE.Vector4());
  const uPiv2 = objU((p) => p.piv2, new THREE.Vector4());
  const uSwing = objU((p) => p.swing, new THREE.Vector4());
  const uFold = objU((p) => p.fold, new THREE.Vector4());
  const uLift = objU((p) => p.lift, new THREE.Vector4());
  const uTint = objU((p) => p.tint, new THREE.Vector4(1, 1, 1, 1));
  const rzN = (p: N, c: N, a: N): N => {
    const d: N = p.sub(c), ca: N = cos(a), sa: N = sin(a);
    return vec2(d.x.mul(ca).sub(d.y.mul(sa)), d.x.mul(sa).add(d.y.mul(ca))).add(c);
  };
  const pick = (v: N, id: N): N => select(id.lessThan(0.5), v.x, select(id.lessThan(1.5), v.y, select(id.lessThan(2.5), v.z, v.w)));
  let posed: { P: N; turn: N; yaw: N } | null = null;
  const bend = (): { P: N; turn: N; yaw: N } => {
    if (posed) return posed;
    const nk: N = attribute('_neck', 'vec4'), lg: N = attribute('_leg', 'vec4');
    const p: N = positionLocal;
    const id: N = lg.x, wl: N = lg.y, wk: N = lg.z, wt: N = lg.w;
    const { joints: J, legs, legTop, knee } = rig;
    const legX: N = vec4(legs[0][0], legs[1][0], legs[2][0], legs[3][0]);
    const lx: N = pick(legX, id);
    const fore: N = id.lessThan(1.5);
    const top: N = select(fore, float(legTop.fore), float(legTop.hind)), kn: N = select(fore, float(knee.fore), float(knee.hind));
    const sw: N = pick(uSwing, id).mul(wl), fo: N = pick(uFold, id).mul(wk);
    // the legs: the knee's fold, the swing about the top, the hoof's lift from the body down
    let xy: N = rzN(vec2(p.x, p.y), vec2(lx, kn), fo);
    xy = rzN(xy, vec2(lx, top), sw);
    xy = xy.add(vec2(0, pick(uLift, id).mul(wl)));
    // the tail flicks up about its root
    const tl: N = uMisc.z.mul(wt);
    xy = rzN(xy, vec2(-0.235, 0.47), tl);
    // the neck and the head
    const a0: N = uNeck.x.mul(nk.x), a1: N = uNeck.y.mul(nk.y), a2: N = uNeck.z.mul(nk.z), aj: N = uNeck.w.mul(nk.w);
    xy = rzN(xy, vec2(J.base[0], J.base[1]), a0);
    xy = rzN(xy, uPiv.xy, a1);
    xy = rzN(xy, uPiv.zw, a2);
    xy = rzN(xy, uPiv2.xy, aj);
    xy = xy.add(uPiv2.zw.mul(uMisc.y.mul(nk.y)));
    // sideways about the base (+ turns the head to its left)
    const yaw: N = uMisc.x.mul(nk.x);
    const dx: N = xy.x.sub(J.base[0]), cy: N = cos(yaw), sy: N = sin(yaw);
    const P: N = vec3(dx.mul(cy).add(p.z.mul(sy)).add(J.base[0]), xy.y, dx.negate().mul(sy).add(p.z.mul(cy)));
    posed = { P, turn: fo.add(sw).add(tl).add(a0).add(a1).add(a2).add(aj), yaw };
    return posed;
  };
  const lit = (coat: N) => {
    // the coat's hair: strands of a few centimetres along the body (a noise long in the goat's x, fine across it) and a
    // mottle of a decimetre, on the mesh's own positions so the fur stays put as the neck bends (up close the baked
    // coat was one smooth vinyl orange)
    const pg: N = positionGeometry;
    const strand: N = mx_noise_float(pg.mul(vec3(22, 150, 150)));
    const mottle: N = mx_noise_float(pg.mul(9.0).add(vec3(3.1, 0, 0)));
    const hair: N = float(1).add(strand.mul(0.34)).add(mottle.mul(0.18));
    // (each goat its own coat, graded toward his 009's ginger-tan: his A 193 131 76, red to green 1.5, where the bake
    // read 2.1; his B the same tan darker, 131 85 54)
    const albedo: N = coat.mul(uTint.xyz).mul(vec3(...COAT_GRADE)).mul(hair);
    mat.colorNode = albedo;
    mat.aoNode = float(SKY_SHARE);
    mat.emissiveNode = albedo.mul(vec3(...BOUNCE)).mul(capeDaylight);
  };

  // ---- the file
  const textures: THREE.Texture[] = [];
  let geometry: THREE.BufferGeometry | null = null;
  const loaded = fetch(GOAT_URL)
    .then((r) => { if (!r.ok) throw new Error(`${r.status} ${GOAT_URL}`); return r.arrayBuffer(); })
    .then((buf) => new GLTFLoader().parseAsync(buf, GOAT_URL.replace(/[^/]*$/, '')))
    .then((gltf) => {
      const ex = (gltf.asset?.extras ?? {}) as Partial<Rig> & { joints?: Record<string, V2> };
      if (ex.joints && ex.legs && ex.hooves && ex.nose && ex.legTop && ex.knee) {
        rig = { joints: ex.joints as Rig['joints'], legs: ex.legs, legTop: ex.legTop, knee: ex.knee, hooves: ex.hooves, nose: ex.nose };
      }
      let src: THREE.Mesh | null = null;
      gltf.scene.traverse((m) => { if ((m as THREE.Mesh).isMesh && !src) src = m as THREE.Mesh; });
      if (!src) throw new Error('no mesh in goat.bin');
      const s = src as THREE.Mesh;
      geometry = s.geometry;
      geometry.computeBoundingSphere();
      if (geometry.boundingSphere) geometry.boundingSphere.radius += 0.2; // (the lowered head reaches out of the rest pose's)
      const map = (s.material as THREE.MeshStandardMaterial).map;
      if (map) { map.anisotropy = 4; textures.push(map); }
      lit(map ? (texture(map, uv()) as N).rgb : vec3(0.42, 0.15, 0.04));
      const { P, turn, yaw } = bend();
      mat.positionNode = P;
      const place = () => {
        const n: N = normalLocal;
        const ca: N = cos(turn), sa: N = sin(turn);
        const nx: N = n.x.mul(ca).sub(n.y.mul(sa)), ny: N = n.x.mul(sa).add(n.y.mul(ca));
        const cy: N = cos(yaw), sy: N = sin(yaw);
        normalLocal.assign(vec3(nx.mul(cy).add(n.z.mul(sy)), ny, nx.negate().mul(sy).add(n.z.mul(cy))));
      };
      const mm = mat as unknown as { setupPosition: (b: unknown) => unknown };
      const setup = mm.setupPosition.bind(mat);
      mm.setupPosition = (b: unknown) => { place(); return setup(b); };
      (s.material as THREE.Material).dispose();
      goats.forEach((G, k) => {
        const m = new THREE.Mesh(geometry!, mat);
        m.name = `cape goat ${'AB'[k] ?? k}`;
        m.castShadow = true;
        m.receiveShadow = true;
        m.renderOrder = ctx.order.ground;
        m.userData = { neck: new THREE.Vector4(), misc: new THREE.Vector4(), piv: new THREE.Vector4(), piv2: new THREE.Vector4(), swing: new THREE.Vector4(), fold: new THREE.Vector4(), lift: new THREE.Vector4(), tint: k === 1 ? new THREE.Vector4(...COAT_B, 1) : new THREE.Vector4(1, 1, 1, 1) } satisfies GoatPose;
        G.marker.name = 'cape goat pose (shadow marker)';
        m.add(G.marker);
        G.mesh = m;
        group.add(m);
      });
      ready = true;
      frame(0, lastT);
      ctx.shadows.moving = [...ctx.shadows.moving.filter((x) => x !== group), group];
      ctx.shadows.movingBias ??= { depth: 0.02, normal: 0 };
    })
    .catch((e) => { console.warn('sand-to-sea: the goats did not load', e); });
  ctx.hold(loaded);

  let ready = false;
  let lastT = 0;
  let casting = true;
  const centre = new THREE.Vector3(o.goats[0].x, ctx.heightAt(o.goats[0].x, o.goats[0].z), o.goats[0].z);
  const frame = (_dt: number, t: number): void => {
    lastT = t;
    if (!ready) return;
    const d = ctx.camera.position.distanceTo(centre);
    group.visible = d < DRAW_REACH;
    if (!group.visible) return;
    const cast = d < CAST_REACH;
    if (cast !== casting) {
      casting = cast;
      for (const G of goats) if (G.mesh) G.mesh.castShadow = cast;
      ctx.shadows.moving = cast ? [...ctx.shadows.moving.filter((x) => x !== group), group] : ctx.shadows.moving.filter((x) => x !== group);
      ctx.shadows.invalidate();
    }
    const time = held ?? t;
    for (let k = 0; k < goats.length; k++) pose(k, time);
  };
  const offFrame = ctx.onFrame(frame);
  ctx.onDispose(() => {
    offFrame();
    ctx.shadows.moving = ctx.shadows.moving.filter((x) => x !== group);
    geometry?.dispose();
    mat.dispose();
    for (const t of textures) t.dispose();
  });
  return { group };
}

interface GoatPose {
  /** the neck's base, middle and poll turns and the jaw's (radians) */
  neck: THREE.Vector4;
  /** the head's turn sideways (radians), the neck's lengthening (m), the tail's flick (radians) */
  misc: THREE.Vector4;
  /** the neck's middle and the poll, carried (goat frame x, y) */
  piv: THREE.Vector4;
  /** the jaw's hinge, carried; the neck's direction (base to poll) */
  piv2: THREE.Vector4;
  /** each leg's swing about its top and its knee's fold (radians), and its hoof's lift (m) */
  swing: THREE.Vector4;
  fold: THREE.Vector4;
  lift: THREE.Vector4;
  /** the coat's tint (linear factors on the baked coat) */
  tint: THREE.Vector4;
}
