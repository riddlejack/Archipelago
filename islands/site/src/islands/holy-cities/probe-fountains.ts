// Holy Cities island: PROBE, the fountains in the wind (?probe=fountains; def.ts mounts it, the island without the
// switch is unchanged). A question for Jack, not the build: does the record's wind, made visible in the square's only
// water, read at the distances the island is seen from?
//
// THE FOUNTAINS AS THEY ARE (Maderno's of 1612-14 to the north, Bernini's twin of 1667-77 to the south)
//   Read against Jack's frames rome-first-20250413-009 (the north fountain from among the crowd by the colonnade,
//   11:51 on Palm Sunday) and rome-first-20250414-004 (both from the dome, 12:12 the next day), against two open-licensed
//   photographs on Wikimedia Commons (File:Řím,_Svatopetrské_náměstí,_fontána.jpg, Bernini's from the east under a
//   clear sky; File:Vatican_Piazza_San_Petro_Brunnen.JPG, Maderno's), and the Vatican's page (fontana-destra: about
//   8 m high, the upper basin 16 m round, the octagonal basin 30 m round, travertine and granite) and English
//   Wikipedia's "Fountains of St. Peter's Square" (Maderno turned the upper basin over into a mushroom covered in stone
//   scales; the water comes out of the top, spills over the cap and the scales break it; fed by gravity from the Acqua
//   Paola; the jets were cut back in the later twentieth century). What the water does today, from the frames:
//   - The jet: a short crown from the top of the cap, not a column: a frothy spout about half a metre across at its
//     foot rising about 1.4 m, with a sheaf of arcs round it that fall back on the cap (Commons, Bernini's; Jack's
//     009 shows it lower, about a metre, in the wind).
//   - The cap: the water runs down its scaled dome as a shining film and leaves the whole rim as a fringe of strands
//     close enough to read as a veil (009: a grey translucent sheet; Commons: separate strands in the sun), falling
//     about 1.7 m into the round basin.
//   - The round basin: a broad shallow dish full to its lip; it overflows all round in a second fringe of strands
//     that falls about 2.9 m into the octagonal pool, where it splashes white round the pedestal.
//   - The pool: shallow, nearly full, a dull grey-green from above (sampled in 004: about 90 118 114).
//   - The wind: in 009 the north fountain's veils are heavier on one side and spray hangs beside the bowl.
//   The model these sit on (square-objects.ts) has the proportions within about 0.2 m of the frames except the round
//   basin, about 6 percent wide against the cap in both frames, and a stone spike to 8 m on the cap where the real top
//   is a small finial: here the jet leaves the spike's tip (the Vatican's 8 m taken as the nozzle's), about 0.5 m higher
//   than his frames have it.
//
// WHAT IS DRAWN (all of it a function of the island's clock, nothing kept from frame to frame, so the same on WebGPU
// and the WebGL2 fallback and right at any frame rate; all of it in the frame hooks' wind: wind.ts)
//   the veils    two rings of sheet per fountain, from the cap's rim and the bowl's lip, each falling on a drop's path
//                (out over the rim, gravity, and pushed by the wind as a coherent strand is, taking up the wind's speed
//                over 2 s: Jack's 009 shows the veils near plumb in a 5 m/s wind with spray beside them) to the water
//                it reaches: the cap's veil lands in the bowl unless the wind carries it past the lip, then falls on to
//                the pool. Strands across the ring, carried down with the water, heavier in some sectors; torn open
//                low down on the downwind side as the gusts rise. The wind is the record's (_palms-wind.json at the
//                island's hour: at the morning's 07:30 UTC, 3.4 m/s from 144 degrees, gusts 7.3; the 4.9 m/s from 159
//                with gusts of 10.9 is the 10:00 UTC row, noon in Rome, the hour of Jack's 009), 0.7 of the 10 m figure
//                at a fountain's height inside the colonnade (estimated), between its mean and its gust by the same
//                travelling field the paving and the fronds read.
//   the jet      a frothy core over the spike's tip, bent downwind, and streams thrown up in a crown that falls back on
//                the cap; the small drops torn off it go with the gusts.
//   the spray    sprites: drops of the jet (the small ones torn off in gusts and carried far); drops torn from the
//                veils, most on the downwind side, most in gusts; splashes where the veils land; and faint mist off
//                the bowl's veil, carried downwind for 3-6 s (sprites to about a metre: at three metres they cost
//                15 ms at 25 m). Each flies the path of a drop of its own size in the wind of the
//                moment it left, and dies where it reaches the cap, the bowl, the pool, the pool's rim or the paving.
//   the water    the bowl's and the pool's surfaces: rings running out from where the veils land (where that is moves
//                with the wind), churn at the landing, wind chop that grows in the gusts, white where the veils strike.
//   the wet      the paving downwind of each pool darker where the spray has fallen, in a plume along the wind, ragged,
//                streaked along it, spotted at its edge, with a sheen of the sky when looked at low.
//   a click      its front (wind.ts) blows through the veils and the jet as it passes, and shoves the spray aloft.
// Budget asked: under 1 ms at the first view, under 2 ms at a 25 m view. Measured (October 8, timing lock, other
// headless Chromes running, so provisional): +0.2-0.3 ms at the first view, +0 to 1.4 ms at 25 m. Tiers 3 and up
// keep half the sprites. ?fskip=<parts> leaves parts out, for measuring.
//
// ESTIMATED (none surveyed): every number in FORM beyond the model's own, the wind's shelter factor, the drops'
// sizes, the click's wind (FRONT_WIND), the wet plume's size, every colour (the pool's from his frame).
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  InstancedBufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Sprite,
  SpriteNodeMaterial,
  Vector2,
  ZeroFactor,
  type Material,
} from 'three/webgpu';
import * as TSL from 'three/tsl';
import { windAt } from '../../pages/photography/holy-cities/_palms-wind';
import { bearingToWorld } from '../sun';
import type { IslandContext } from '../types';
import { AXIS_BEARING, SLAB } from './frame';
import { groundY } from './levels';
import { FOUNTAIN } from './published';
import { FOUNTAINS } from './square';
import { OBJECTS_ESTIMATED } from './square-objects';
import { FRONT, GUSTS, windClicks, windTime } from './wind';
import { sceneSize } from '../renderer';
type N = any;
// TSL loosely typed here, as the engine's own TslNode is: three's strict node types do not follow these chains
const {
  abs, atan, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, fwidth, hash, instancedBufferAttribute, length, max, min, mix, mx_noise_float, normalWorld, normalize, positionWorld, pow, reflect, select, sin, smoothstep, sqrt, uniform, uv, varying, vec2, vec3, vec4,
} = TSL as N;
const G = 9.81;
const E = OBJECTS_ESTIMATED.fountain;
/** The pool's inner wall (its corners), the inner wall's flats, its outer lip; the round basin's lip. */
const POOL_IN = FOUNTAIN.octagonalBasinCircumference / (16 * Math.sin(Math.PI / 8)) - E.wall;
const POOL_FLAT = POOL_IN * Math.cos(Math.PI / 8);
const POOL_OUT = POOL_IN + E.wall + 0.1;
const BOWL_R = FOUNTAIN.upperBasinCircumference / (2 * Math.PI);

/** The water's form, metres above a fountain's foot and out from its axis. */
export const FORM = {
  poolWater: E.rim - 0.14,
  bowlWater: E.bowlAt[1] + 0.03,
  /** where each veil leaves, how fast outward and downward (the cap's water runs off a steep dome; the bowl's spills over a level lip) */
  cap: { r0: E.cap + 0.03, y0: E.capAt[0] + 0.1, out: 0.5, down: 0.8 },
  bowl: { r0: BOWL_R + 0.02, y0: E.bowlAt[1] + 0.02, out: 0.35, down: 0 },
  /** a veil's strands take up the wind's speed over this many seconds (they lean little; the spray torn off them is what flies) */
  sheetTau: 2.0,
  /** the jet leaves the top of the model's spike (8 m: the Vatican's height, taken as the nozzle's), and its streams'
   *  speeds: up (0.5-0.8 m over it) and out (arcs that fall back on the cap) */
  nozzle: 7.95,
  jetUp: [3.2, 4.0] as const,
  jetOut: [0.4, 1.4] as const,
  /** the spout's froth (radius, height), the jet's core over the spike's tip */
  spout: [[0.1, 7.9], [0.14, 8.15], [0.13, 8.45], [0.07, 8.68], [0.0, 8.74]] as [number, number][],
  /** the cap's dome under its film (radius, height), from square-objects.ts's profile */
  dome: [[0.3, 6.9], [0.63, 6.7], [1.04, 6.53], [1.44, 6.35], [1.62, 6.05], [1.8, 5.75]] as [number, number][],
} as const;
/** The wind at a fountain's height inside the colonnade, as a share of the record's 10 m wind. ESTIMATED. */
const SHELTER = 0.7;
/** A click's front at its peak, m/s of wind added along it (wind.ts FRONT is its speed and life). ESTIMATED. */
const FRONT_WIND = 6;
/** The wet plume on the paving: metres to fall to 1/e down the wind past the rim, its half-width at the rim and how
 *  fast that grows down the wind. ESTIMATED: where the gusts put the spray in this model. */
const PLUME = { len: 6.5, w0: 3.0, spread: 0.3 } as const;

const fall = (y0: number, down: number, y1: number) => (-down + Math.sqrt(down * down + 2 * G * (y0 - y1))) / G;
const T_CAP_BOWL = fall(FORM.cap.y0, FORM.cap.down, FORM.bowlWater);
const T_CAP_POOL = fall(FORM.cap.y0, FORM.cap.down, FORM.poolWater);
const T_BOWL_POOL = fall(FORM.bowl.y0, FORM.bowl.down, FORM.poolWater);
const driftJs = (t: number) => t - FORM.sheetTau * (1 - Math.exp(-t / FORM.sheetTau));

/** Where the fountains stand in the engine's world (def.ts siteToWorld), and how the paving slopes round each. */
function placed(): { c: [number, number, number]; grad: [number, number] }[] {
  const zc = (SLAB.a0 + SLAB.a1) / 2, xc = (SLAB.s0 + SLAB.s1) / 2;
  const gy = (x: number, z: number) => groundY(z + zc, xc - x);
  return [FOUNTAINS.maderno, FOUNTAINS.bernini].map(([along, south]) => {
    const x = xc - south, z = along - zc, y = gy(x, z);
    return { c: [x, y, z] as [number, number, number], grad: [(gy(x + 1, z) - gy(x - 1, z)) / 2, (gy(x, z + 1) - gy(x, z - 1)) / 2] as [number, number] };
  });
}

/** The wet envelope at (u down the wind, v across it) from a fountain's axis, 0 to 1 (the same on the GPU, below). */
function envelopeJs(u: number, v: number): number {
  const r = Math.hypot(u, v);
  const plume = Math.exp(-Math.max(u - 3.8, 0) / PLUME.len) * Math.exp(-((v / (PLUME.w0 + PLUME.spread * Math.max(u, 0))) ** 2)) * Math.min(1, Math.max(0, (u + 1.5) / 5));
  const ring = 0.35 * Math.exp(-Math.max(r - 4.6, 0) / 0.7) * (0.45 + 0.55 * Math.max(0, u / Math.max(r, 1e-3)));
  return Math.max(plume, ring);
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Over what is there: the colour is added, the alpha is how much of what is behind is taken away. */
function over(m: Material): void {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = CustomBlending;
  m.blendEquation = AddEquation;
  m.blendSrc = OneFactor;
  m.blendDst = OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = ZeroFactor;
  m.blendDstAlpha = OneFactor;
}

export interface FountainsStats {
  wind: { speed: number; gust: number; from: number; atFountain: [number, number]; to: [number, number] };
  sprites: number;
  triangles: number;
  fallSeconds: { capToBowl: number; capToPool: number; bowlToPool: number };
}

/** Puts the water in both fountains and sets it moving in the hour's wind. `utc` is the island's hour (def.ts HOURS). */
export function addFountains(ctx: IslandContext, utc: string): FountainsStats {
  const wind = windAt(utc);
  const [dx, , dz] = bearingToWorld(wind.from + 180, 0, (AXIS_BEARING + 180) % 360);
  const down = vec2(dx, dz);
  const across = vec2(-dz, dx);
  const U = wind.speed * SHELTER, Gu = wind.gust * SHELTER;
  const T: N = windTime;
  const at = placed();
  const C0 = vec3(...at[0].c), C1 = vec3(...at[1].c);
  const centre = (fi: N): N => mix(C0, C1, fi);
  const gradOf = (fi: N): N => mix(vec2(...at[0].grad), vec2(...at[1].grad), fi);

  // light: a white of water under this hour's sky, the sky it mirrors, and metres a pixel is per metre away
  const uLit = uniform(new Color(1, 1, 1));
  const uSky = uniform(new Color(1, 1, 1));
  const uPx = uniform(0.0003);
  const size = new Vector2();
  const tint = new Color();
  ctx.onFrame(() => {
    const f = ctx.fill, s = ctx.sun;
    const sunUp = Math.max(ctx.sunDirection.y, 0);
    uLit.value.copy(f.color).multiplyScalar(0.6 * f.intensity).add(tint.copy(f.groundColor).multiplyScalar(0.4 * f.intensity)).multiplyScalar(0.62)
      .add(tint.copy(s.color).multiplyScalar(s.intensity * sunUp * 0.35));
    uSky.value.copy(f.color).multiplyScalar(f.intensity * 0.75).add(tint.copy(s.color).multiplyScalar(s.intensity * 0.12));
    sceneSize(ctx.renderer, size);
    uPx.value = (2 * Math.tan((ctx.camera.fov * Math.PI) / 360)) / Math.max(1, size.y);
  });

  // ---- the wind where a fountain stands (wind.ts's field, at a point and a time) and the clicks' fronts ----
  const gustAt = (p: N, t: N): N => {
    const carried = dot(p, down).sub(t.mul(wind.gust * 0.8)).div(GUSTS.along);
    return smoothstep(-0.1, 0.55, mx_noise_float(vec2(carried, dot(p, across).div(GUSTS.across).add(t.mul(0.04)))));
  };
  const windOf = (g: N): N => down.mul(g.mul(Gu - U).add(U));
  const A = 0.35;
  const blowAt = (tau: N): N => { const u = max(tau, 0).div(A); return u.mul(exp(float(1).sub(u))); };
  const blownBy = (tau: N): N => { const u = max(tau, 0).div(A); return float(A * Math.E).sub(u.add(1).mul(exp(float(1).sub(u))).mul(A)); };
  /** The fronts at a point now: the wind they add (m/s) and, for something in the air since `tb`, how far they have carried it. */
  const fronts = (p: N, tb: N | null): { vel: N; shove: N } => {
    let vel: N = vec2(0, 0), shove: N = vec2(0, 0);
    for (const c of windClicks) {
      const age = T.sub(c.z);
      const from = p.sub(vec2(c.x, c.y));
      const dist = length(from);
      const dir = from.div(max(dist, 0.5));
      const lag = dist.div(FRONT.speed);
      const strength = c.w.mul(exp(age.div(-FRONT.life))).mul(float(1).sub(smoothstep(FRONT.life * 2, FRONT.life * 3, age))).mul(FRONT_WIND);
      vel = vel.add(dir.mul(blowAt(age.sub(lag)).mul(strength)));
      if (tb) shove = shove.add(dir.mul(blownBy(age.sub(lag)).sub(blownBy(tb.sub(c.z).sub(lag))).mul(strength)));
    }
    return { vel, shove };
  };
  const drift = (t: N): N => t.sub(float(1).sub(exp(t.div(-FORM.sheetTau))).mul(FORM.sheetTau));

  /** A veil's water `t` seconds after it left the rim at bearing `rh` (unit vec2), in wind W: offset from the axis and height. */
  const veilAt = (kind: N, rh: N, W: N, t: N): N => {
    const r0 = mix(float(FORM.cap.r0), float(FORM.bowl.r0), kind), out = mix(float(FORM.cap.out), float(FORM.bowl.out), kind);
    const y0 = mix(float(FORM.cap.y0), float(FORM.bowl.y0), kind), dn = mix(float(FORM.cap.down), float(FORM.bowl.down), kind);
    const hz = rh.mul(r0.add(out.mul(t))).add(W.mul(drift(t)));
    return vec3(hz.x, y0.sub(dn.mul(t)).sub(t.mul(t).mul(G / 2)), hz.y);
  };
  /** How long a veil's water falls at bearing `rh`: the cap's lands in the bowl unless the wind takes it past the lip. */
  const veilEnd = (kind: N, rh: N, W: N): N => {
    const h1 = rh.mul(FORM.cap.r0 + FORM.cap.out * T_CAP_BOWL).add(W.mul(driftJs(T_CAP_BOWL)));
    const inBowl = float(1).sub(kind).mul(float(1).sub(smoothstep(BOWL_R - 0.1, BOWL_R + 0.06, length(h1))));
    return mix(mix(float(T_CAP_POOL), float(T_BOWL_POOL), kind), float(T_CAP_BOWL), inBowl);
  };

  const made: (Mesh | Sprite)[] = [];
  let triangles = 0;
  const add = (o: Mesh | Sprite, order: number) => {
    o.renderOrder = order;
    o.frustumCulled = false;
    o.castShadow = false;
    o.receiveShadow = false;
    ctx.world.add(o);
    made.push(o);
  };
  const meshOf = (attrs: Record<string, [Float32Array, number]>, index: number[], material: Material, name: string): Mesh => {
    const g = new BufferGeometry();
    for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new BufferAttribute(a, n));
    g.setIndex(index);
    triangles += index.length / 3;
    const m = new Mesh(g, material);
    m.name = name;
    return m;
  };

  // (?fskip=veils,spout,film,water,wet,jet,torn,splash,mist leaves those out, for measuring what each costs)
  const skip = new Set(ctx.query.get('fskip')?.split(',') ?? []);

  // ---- the veils: [bearing, share of the fall, cap 0 or bowl 1, fountain] ----
  if (!skip.has('veils')) {
    const NS = 128, NR = 20;
    const veil: number[] = [], index: number[] = [];
    for (let fi = 0; fi < 2; fi++) for (let kind = 0; kind < 2; kind++) {
      const base = veil.length / 4;
      for (let j = 0; j <= NR; j++) for (let i = 0; i <= NS; i++) veil.push((i / NS) * Math.PI * 2, j / NR, kind, fi);
      for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) {
        const a = base + j * (NS + 1) + i, b = a + NS + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const a = attribute('veil', 'vec4');
    const theta = a.x, s = a.y, kind = a.z, fi = a.w;
    const C = centre(fi);
    const rh = vec2(cos(theta), sin(theta));
    const g = gustAt(vec2(C.x, C.z), T);
    const W = windOf(g).add(fronts(vec2(C.x, C.z), null).vel);
    const tEnd = veilEnd(kind, rh, W);
    const t = s.mul(tEnd);
    const p = veilAt(kind, rh, W, t);
    // the sheet flaps where it has fallen far, more in the gusts
    const r0 = mix(float(FORM.cap.r0), float(FORM.bowl.r0), kind);
    const flap = mx_noise_float(vec3(theta.mul(r0).mul(1.3), t.mul(2.5), T.mul(1.7).add(fi.mul(7)))).mul(t.mul(t)).mul(g.mul(0.5).add(0.15)).mul(0.6);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    m.positionNode = C.add(p).add(vec3(rh.x, 0, rh.y).mul(flap));
    const vS = varying(s), vT = varying(t), vArc = varying(theta.mul(r0)), vG = varying(g), vDown = varying(dot(rh, down).mul(0.5).add(0.5));
    const vOut = varying(vec3(rh.x, 0, rh.y));
    const born = T.sub(vT).add(fi.mul(31)).add(kind.mul(17));
    // strands about 5 cm apart, carried down with the water; the rim lets go of a whole sheet
    const strands = mx_noise_float(vec2(vArc.mul(38), born.mul(1.6))).add(mx_noise_float(vec2(vArc.mul(9), born.mul(0.7))).mul(0.5));
    const beads = mx_noise_float(vec2(vArc.mul(38).add(11), born.mul(14))).mul(0.5).add(0.5);
    const near = float(1).sub(smoothstep(0.35, 0.9, fwidth(vArc.mul(38))));
    const strand = mix(float(0.3), smoothstep(0.2, 0.55, strands).mul(smoothstep(vS.mul(0.6), vS.mul(0.6).add(0.3), beads)), near);
    const sector = smoothstep(-0.45, 0.45, mx_noise_float(vec2(vArc.mul(0.9).add(kind.mul(5)), born.mul(0.15).add(fi.mul(3))))).mul(0.75).add(0.25);
    const body = max(strand, float(1).sub(smoothstep(0.02, 0.14, vS)).mul(0.18)).add(0.06).mul(sector);
    // torn open low down, on the downwind side, as the gusts rise
    const tear = pow(vS, 1.5).mul(vG.mul(0.75).add(0.12)).mul(vDown.mul(0.8).add(0.2));
    const holes = mx_noise_float(vec2(vArc.mul(4), born.mul(3.5))).mul(0.5).add(0.5);
    const keep = smoothstep(tear.sub(0.12), tear.add(0.12), holes);
    const V = normalize(cameraPosition.sub(positionWorld));
    const facing = max(abs(dot(vOut, V)), 0.2);
    const a0 = body.mul(keep).mul(0.4).mul(float(1).sub(vS.mul(0.35))).mul(float(1).sub(smoothstep(0.9, 1, vS)));
    m.opacityNode = float(1).sub(pow(float(1).sub(a0), float(1).div(facing)));
    m.colorNode = uLit.mul(strands.mul(0.1).add(0.9));
    add(meshOf({ position: [new Float32Array(veil.length / 4 * 3), 3], veil: [new Float32Array(veil), 4] }, index, m, 'fountains.veils'), ctx.order.afterWater);
  }

  // ---- the jet's spout: [bearing, height, radius, fountain] ----
  if (!skip.has('spout')) {
    const NS = 40, prof = FORM.spout;
    const rows: [number, number][] = [];
    for (let k = 0; k + 1 < prof.length; k++) for (let j = 0; j < 4; j++) {
      const f = j / 4;
      rows.push([prof[k][0] + (prof[k + 1][0] - prof[k][0]) * f, prof[k][1] + (prof[k + 1][1] - prof[k][1]) * f]);
    }
    rows.push(prof[prof.length - 1]);
    const jet: number[] = [], index: number[] = [];
    for (let fi = 0; fi < 2; fi++) {
      const base = jet.length / 4;
      for (const [r, y] of rows) for (let i = 0; i <= NS; i++) jet.push((i / NS) * Math.PI * 2, y, r, fi);
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < NS; i++) {
        const a = base + j * (NS + 1) + i, b = a + NS + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const a = attribute('jet', 'vec4');
    const theta = a.x, y = a.y, r = a.z, fi = a.w;
    const C = centre(fi);
    const g = gustAt(vec2(C.x, C.z), T);
    const W = windOf(g).add(fronts(vec2(C.x, C.z), null).vel);
    const above = y.sub(FORM.spout[0][1]);
    const boil = mx_noise_float(vec3(cos(theta).mul(1.6).add(fi.mul(9)), y.mul(3).sub(T.mul(6)), sin(theta).mul(1.6))).mul(0.3).add(1);
    const bend = W.mul(above.mul(above).mul(0.03));
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    m.positionNode = C.add(vec3(cos(theta).mul(r).mul(boil).add(bend.x), y, sin(theta).mul(r).mul(boil).add(bend.y)));
    const vY = varying(y), vTh = varying(theta);
    const froth = mx_noise_float(vec3(cos(vTh).mul(3), vY.mul(7).sub(T.mul(9)), sin(vTh).mul(3).add(fi.mul(5))));
    m.opacityNode = clamp(froth.mul(0.3).add(0.45), 0.1, 0.75).mul(float(1).sub(smoothstep(8.4, 8.74, vY).mul(0.8)));
    m.colorNode = uLit.mul(froth.mul(0.1).add(1.0));
    add(meshOf({ position: [new Float32Array(jet.length / 4 * 3), 3], jet: [new Float32Array(jet), 4] }, index, m, 'fountains.spout'), ctx.order.afterWater + 1);
  }

  // ---- the film on the cap's dome: world positions, normals, [bearing, metres down from the top, fountain] ----
  if (!skip.has('film')) {
    const NS = 64, prof = FORM.dome;
    const pos: number[] = [], nor: number[] = [], film: number[] = [], index: number[] = [];
    const along: number[] = [0];
    for (let k = 1; k < prof.length; k++) along.push(along[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
    for (let fi = 0; fi < 2; fi++) {
      const base = pos.length / 3, c = at[fi].c;
      for (let k = 0; k < prof.length; k++) {
        const pa = prof[Math.max(0, k - 1)], pb = prof[Math.min(prof.length - 1, k + 1)];
        // the profile's outward normal (r, y)
        let nr = pb[1] - pa[1], ny = -(pb[0] - pa[0]);
        if (ny < 0) { nr = -nr; ny = -ny; }
        const l = Math.hypot(nr, ny);
        nr /= l; ny /= l;
        for (let i = 0; i <= NS; i++) {
          const th = (i / NS) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
          const r = prof[k][0] + nr * 0.025, y = prof[k][1] + ny * 0.025;
          pos.push(c[0] + r * cs, c[1] + y, c[2] + r * sn);
          nor.push(nr * cs, ny, nr * sn);
          film.push(th, along[k], fi, 0);
        }
      }
      for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < NS; i++) {
        const a = base + j * (NS + 1) + i, b = a + NS + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const a = attribute('film', 'vec4');
    const m = new MeshBasicNodeMaterial();
    over(m);
    const flow = mx_noise_float(vec2(a.x.mul(14).add(a.z.mul(50)), a.y.mul(3.5).sub(T.mul(3.2))));
    const streak = smoothstep(0.05, 0.6, flow);
    const V = normalize(cameraPosition.sub(positionWorld));
    const Fr = pow(float(1).sub(max(dot(normalize(normalWorld), V), 0)), 5).mul(0.98).add(0.02);
    m.colorNode = uSky.mul(Fr.mul(0.5)).add(uLit.mul(streak.mul(0.07)));
    m.opacityNode = streak.mul(0.08).add(0.18);
    add(meshOf({ position: [new Float32Array(pos), 3], normal: [new Float32Array(nor), 3], film: [new Float32Array(film), 4] }, index, m, 'fountains.film'), ctx.order.water + 3);
  }

  // ---- the bowl's and the pool's water: world positions, [pool 0 or bowl 1, fountain] ----
  if (!skip.has('water')) {
    const pos: number[] = [], kinds: number[] = [], index: number[] = [];
    for (let fi = 0; fi < 2; fi++) {
      const c = at[fi].c;
      for (let kind = 0; kind < 2; kind++) {
        const n = kind ? 64 : 8, r = kind ? FORM.bowl.r0 : POOL_IN + 0.02, y = kind ? FORM.bowlWater : FORM.poolWater, base = pos.length / 3;
        pos.push(c[0], c[1] + y, c[2]);
        kinds.push(kind, fi);
        for (let i = 0; i <= n; i++) {
          const th = (kind ? 0 : Math.PI / 8) + (i / n) * Math.PI * 2;
          pos.push(c[0] + r * Math.cos(th), c[1] + y, c[2] + r * Math.sin(th));
          kinds.push(kind, fi);
        }
        for (let i = 0; i < n; i++) index.push(base, base + 2 + i, base + 1 + i);
      }
    }
    const a = attribute('pond', 'vec2');
    const kind = a.x, fi = a.y;
    const C = centre(fi);
    const g = gustAt(vec2(C.x, C.z), T);
    const W = windOf(g).add(fronts(vec2(C.x, C.z), null).vel);
    // where the veil above lands: a ring carried down the wind as a whole
    const ringC = W.mul(mix(float(driftJs(T_BOWL_POOL)), float(driftJs(T_CAP_BOWL)), kind));
    const ringR = mix(float(FORM.bowl.r0 + FORM.bowl.out * T_BOWL_POOL), float(FORM.cap.r0 + FORM.cap.out * T_CAP_BOWL), kind);
    const q = vec2(positionWorld.x, positionWorld.z).sub(vec2(C.x, C.z));
    const seed = fi.mul(13).add(kind.mul(5));
    const height = (qq: N): N => {
      const d = abs(length(qq.sub(ringC)).sub(ringR));
      const wobble = mx_noise_float(vec2(atan(qq.y, qq.x).mul(2.5).add(seed), T.mul(0.6))).mul(3);
      const rings = sin(d.mul(14).sub(T.mul(11.7)).add(wobble)).mul(exp(d.div(-0.9))).mul(0.008);
      const churn = mx_noise_float(vec3(qq.x.mul(13).add(seed), qq.y.mul(13), T.mul(5))).mul(exp(d.div(-0.25))).mul(0.0025);
      const blown = qq.sub(down.mul(T.mul(0.6)));
      const chop = mx_noise_float(vec3(blown.x.mul(5), blown.y.mul(5).add(seed), T.mul(1.5))).add(mx_noise_float(vec3(blown.x.mul(11), blown.y.mul(11), T.mul(2.3))).mul(0.5)).mul(g.mul(0.7).add(0.3)).mul(0.003);
      return rings.add(churn).add(chop);
    };
    const e = 0.03;
    const h0 = height(q);
    const n = normalize(vec3(height(q.add(vec2(e, 0))).sub(h0).div(-e), 1, height(q.add(vec2(0, e))).sub(h0).div(-e)));
    const V = normalize(cameraPosition.sub(positionWorld));
    const Fr = pow(float(1).sub(max(dot(n, V), 0)), 5).mul(0.98).add(0.02);
    const R = reflect(V.negate(), n);
    const sky = uSky.mul(clamp(R.y, 0, 1).mul(0.3).add(0.7));
    const d = abs(length(q.sub(ringC)).sub(ringR));
    const foam = exp(d.div(-0.16)).mul(smoothstep(-0.25, 0.35, mx_noise_float(vec3(q.x.mul(9), q.y.mul(9).add(seed), T.mul(5))))).mul(0.85);
    // shallow grey-green over the pool's pale floor (his frame from the dome); the bowl darker
    const keepT = mix(float(0.3), float(0.22), kind);
    const water = mix(vec3(0.06, 0.1, 0.092), vec3(0.03, 0.042, 0.038), kind).mul(uLit).mul(1.6);
    const m = new MeshBasicNodeMaterial();
    over(m);
    m.colorNode = sky.mul(Fr).add(water.mul(float(1).sub(Fr)).mul(float(1).sub(keepT))).add(uLit.mul(foam.mul(0.6)));
    m.opacityNode = min(Fr.add(float(1).sub(Fr).mul(float(1).sub(keepT))).add(foam.mul(0.5)), 1);
    add(meshOf({ position: [new Float32Array(pos), 3], pond: [new Float32Array(kinds), 2] }, index, m, 'fountains.water'), ctx.order.water + 2);
  }

  // ---- the wet paving: a net laid 3 cm over the paving where the envelope reaches, [fountain] ----
  if (!skip.has('wet')) {
    const pos: number[] = [], who: number[] = [], index: number[] = [];
    const STEP = 0.75, zc = (SLAB.a0 + SLAB.a1) / 2;
    for (let fi = 0; fi < 2; fi++) {
      const c = at[fi].c, base = pos.length / 3;
      const us: number[] = [], vs: number[] = [];
      for (let u = -8; u <= 32 + 1e-6; u += STEP) us.push(u);
      for (let v = -16; v <= 16 + 1e-6; v += STEP) vs.push(v);
      const id: number[][] = us.map((u) => vs.map((v) => {
        const x = c[0] + dx * u - dz * v, z = c[2] + dz * u + dx * v;
        pos.push(x, groundY(z + zc, -x) + 0.03, z);
        who.push(fi);
        return pos.length / 3 - 1 - base;
      }));
      for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j + 1 < vs.length; j++) {
        const e = Math.max(envelopeJs(us[i], vs[j]), envelopeJs(us[i + 1], vs[j]), envelopeJs(us[i], vs[j + 1]), envelopeJs(us[i + 1], vs[j + 1]));
        if (e < 0.02 || Math.hypot(us[i] + STEP / 2, vs[j] + STEP / 2) < POOL_FLAT) continue;
        const a = base + id[i][j], b = base + id[i + 1][j], cc = base + id[i + 1][j + 1], d = base + id[i][j + 1];
        // (wound so the face looks up)
        index.push(a, d, b, b, d, cc);
      }
    }
    const fi = attribute('wet', 'float');
    const C = centre(fi);
    const q = vec2(positionWorld.x, positionWorld.z).sub(vec2(C.x, C.z));
    const u = dot(q, down), v = dot(q, across), r = length(q);
    const vw = v.div(max(u, 0).mul(PLUME.spread).add(PLUME.w0));
    const plume = exp(max(u.sub(3.8), 0).div(-PLUME.len)).mul(exp(vw.mul(vw).negate())).mul(clamp(u.add(1.5).div(5), 0, 1));
    const ring = exp(max(r.sub(4.6), 0).div(-0.7)).mul(max(u.div(max(r, 0.001)), 0).mul(0.55).add(0.45)).mul(0.35);
    const env = max(plume, ring);
    const seed = fi.mul(71);
    // ragged, and streaked along the wind
    const streaks = mx_noise_float(vec2(u.div(3.2).add(seed), v.div(1.1))).add(mx_noise_float(vec2(u.div(0.8), v.div(0.35).add(seed))).mul(0.4));
    const wet = smoothstep(0.18, 0.55, env.mul(1.15).add(streaks.mul(0.3)));
    // drops at the fringe, and fresh ones landing in the gusts
    const spots = smoothstep(0.42, 0.5, mx_noise_float(vec2(u.mul(9), v.mul(9).add(seed)))).mul(smoothstep(0.01, 0.25, env)).mul(float(1).sub(wet));
    const g = gustAt(vec2(C.x, C.z), T);
    const landing = smoothstep(0.55, 0.65, mx_noise_float(vec3(u.mul(14), v.mul(14), T.mul(5).add(seed)))).mul(env).mul(g).mul(0.5);
    const V = normalize(cameraPosition.sub(positionWorld));
    const Fr = pow(float(1).sub(max(V.y, 0)), 5).mul(0.98).add(0.02);
    const m = new MeshBasicNodeMaterial();
    over(m);
    m.opacityNode = clamp(wet.mul(0.5).add(spots.mul(0.35)).add(landing), 0, 0.75);
    m.colorNode = uSky.mul(Fr).mul(wet.mul(0.12).add(smoothstep(0.7, 0.95, env).mul(wet).mul(0.18)));
    add(meshOf({ position: [new Float32Array(pos), 3], wet: [new Float32Array(who), 1] }, index, m, 'fountains.wet'), ctx.order.water + 1);
  }

  // ---- the spray: sprites, each the flight of a drop of its own size from where and when it left ----
  const rnd = rng(20250413);
  const seeds = (n: number): [N, N, number] => {
    const a = new Float32Array(n * 4), b = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // alternate fountains, so that shedding the second half keeps both
      a.set([i % 2, Math.floor(rnd() * 999983), rnd(), rnd()], i * 4);
      b.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    }
    return [instancedBufferAttribute(new InstancedBufferAttribute(a, 4), 'vec4'), instancedBufferAttribute(new InstancedBufferAttribute(b, 4), 'vec4'), n];
  };
  /** The life of a sprite that is born again every `life` seconds: its age, when it left, and a fresh number each time. */
  const cycle = (a: N, life: N, phase: N) => {
    const x = T.div(life).add(phase);
    const n = floor(x);
    const age = fract(x).mul(life);
    const r = (k: number): N => hash(n.mul(7919).add(a.y).add(k * 104729));
    return { age, tb: T.sub(age), r };
  };
  /** A drop's flight (offset from the fountain's axis and foot) and its speed, for a drop that takes up the wind in `tau` s. */
  const flight = (p0: N, v0: N, W: N, tau: N, t: N): { p: N; v: N } => {
    const k = exp(t.div(tau).negate());
    const vt = tau.mul(G);
    const xz = vec2(p0.x, p0.z).add(W.mul(t)).add(vec2(v0.x, v0.z).sub(W).mul(tau).mul(float(1).sub(k)));
    const y = p0.y.sub(vt.mul(t)).add(v0.y.add(vt).mul(tau).mul(float(1).sub(k)));
    return { p: vec3(xz.x, y, xz.y), v: vec3(mix(W.x, v0.x, k), v0.y.add(vt).mul(k).sub(vt), mix(W.y, v0.z, k)) };
  };
  /** What a drop at q (offset from the axis) falls on: the cap, the bowl (only if it came from above it), the pool, the rim, the paving. */
  const landY = (q: N, grad: N, fromAbove: N): N => {
    const r = length(q);
    const capY = float(6.95).add(clamp(r.sub(0.3).div(0.33), 0, 1).mul(-0.23)).add(clamp(r.sub(0.63).div(0.81), 0, 1).mul(-0.37)).add(clamp(r.sub(1.44).div(0.38), 0, 1).mul(-0.6));
    const outside = select(r.lessThan(POOL_OUT), float(E.rim), dot(grad, q));
    const pool = select(r.lessThan(POOL_FLAT + 0.1), float(FORM.poolWater), outside);
    const bowl = select(r.lessThan(BOWL_R), mix(pool, float(FORM.bowlWater), fromAbove), pool);
    return select(r.lessThan(FORM.cap.r0), capY, bowl);
  };
  /** 1 while the drop has not yet reached what it falls on (looked for at its age and three times before). */
  const aloft = (p0: N, v0: N, W: N, tau: N, age: N, grad: N, fromAbove: N): N => {
    let alive: N = float(1);
    for (const k of [1, 0.75, 0.5, 0.3]) {
      const { p } = flight(p0, v0, W, tau, age.mul(k));
      alive = alive.mul(select(p.y.greaterThan(landY(vec2(p.x, p.z), grad, fromAbove)), float(1), float(0)));
    }
    return max(alive, select(age.lessThan(0.06), float(1), float(0)));
  };
  /** Sets a drop's sprite: centre, a streak along its motion on the screen at least a pixel and a bit wide. */
  const dropSprite = (m: SpriteNodeMaterial, world: N, vel: N, metres: N, alpha: N): void => {
    const dist = length(cameraPosition.sub(world));
    const wide = max(metres, dist.mul(uPx).mul(1.3));
    const vv = cameraViewMatrix.mul(vec4(vel, 0)).xy;
    const streak = wide.add(length(vv).div(90));
    m.positionNode = world;
    m.scaleNode = vec2(wide, streak);
    m.rotationNode = atan(vv.y, vv.x).sub(Math.PI / 2);
    const d = length(uv().sub(0.5)).mul(2);
    m.opacityNode = smoothstep(1, 0.35, d).mul(varying(alpha.mul(metres.div(wide)).mul(wide.div(streak).mul(0.6).add(0.4))));
    m.colorNode = uLit.mul(1.05);
  };
  const sprites: { s: Sprite; n: number }[] = [];
  const addSprites = (m: SpriteNodeMaterial, n: number, name: string, order: number) => {
    const s = new Sprite(m);
    s.count = n;
    s.name = name;
    add(s, order);
    sprites.push({ s, n });
  };

  // the jet: a crown thrown up from the top of the cap; most fall back on it, the small drops go with the gusts
  if (!skip.has('jet')) {
    const [a, b, n] = seeds(2 * 3200);
    const fi = a.x, C = centre(fi), grad = gradOf(fi);
    const small = select(b.x.lessThan(0.3), float(1), float(0));
    const life = mix(float(1.7), float(4), small);
    const { age, tb, r } = cycle(a, life, b.y);
    const gb = gustAt(vec2(C.x, C.z), tb);
    const W = windOf(gb);
    const az = r(1).mul(Math.PI * 2), out = mix(float(FORM.jetOut[0]), float(FORM.jetOut[1]), r(2)), up = mix(float(FORM.jetUp[0]), float(FORM.jetUp[1]), sqrt(r(3)));
    const p0 = vec3(cos(az).mul(0.1), FORM.nozzle, sin(az).mul(0.1));
    const v0 = vec3(cos(az).mul(out), up, sin(az).mul(out));
    // (the crown's arcs are coherent streams and lean little; the drops torn off them go with the wind)
    const tau = mix(mix(float(1.5), float(3.0), b.z), mix(float(0.05), float(0.25), b.z), small);
    const f = flight(p0, v0, W, tau, age);
    const shove = fronts(vec2(C.x, C.z), tb).shove.mul(mix(float(0.35), float(1), small));
    const world = C.add(f.p).add(vec3(shove.x, 0, shove.y));
    const torn = select(r(4).lessThan(smoothstep(0.15, 0.7, gb).mul(0.8).add(0.2)), float(1), float(0));
    const shown = aloft(p0, v0, W, tau, age, grad, float(1)).mul(mix(float(1), torn, small));
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
    dropSprite(m, world, f.v, mix(mix(float(0.006), float(0.012), b.w), float(0.003), small), shown.mul(mix(float(0.6), float(0.3), small)));
    addSprites(m, n, 'fountains.jet', ctx.order.afterWater + 3);
  }

  // drops torn from the veils: low down, on the downwind side, in the gusts
  if (!skip.has('torn')) {
    const [a, b, n] = seeds(2 * 1400);
    const fi = a.x, C = centre(fi), grad = gradOf(fi);
    const kind = select(b.x.lessThan(0.4), float(0), float(1));
    const life = b.z.mul(1.5).add(2.2);
    const { age, tb, r } = cycle(a, life, b.y);
    const gb = gustAt(vec2(C.x, C.z), tb);
    const W = windOf(gb);
    const windAz = Math.atan2(dz, dx);
    const az = float(windAz).add(r(1).sub(0.5).mul(select(r(2).lessThan(0.7), float(3.5), float(6.283))));
    const rh = vec2(cos(az), sin(az));
    const tEnd = veilEnd(kind, rh, W);
    const ts = tEnd.mul(sqrt(r(3)).mul(0.75).add(0.25));
    const p0 = veilAt(kind, rh, W, ts);
    const out = mix(float(FORM.cap.out), float(FORM.bowl.out), kind), dn = mix(float(FORM.cap.down), float(FORM.bowl.down), kind);
    const vw = W.mul(float(1).sub(exp(ts.div(-FORM.sheetTau))));
    const v0 = vec3(rh.x.mul(out).add(vw.x), dn.add(ts.mul(G)).negate(), rh.y.mul(out).add(vw.y));
    const tau = mix(float(0.04), float(0.3), b.w.mul(b.w));
    const f = flight(p0, v0, W, tau, age);
    const shove = fronts(vec2(C.x, C.z), tb).shove;
    const world = C.add(f.p).add(vec3(shove.x, 0, shove.y));
    const downwind = dot(rh, down).mul(0.5).add(0.5);
    const torn = select(r(4).lessThan(smoothstep(0.1, 0.75, gb).mul(0.85).add(0.1).mul(downwind.mul(0.7).add(0.3))), float(1), float(0));
    const shown = aloft(p0, v0, W, tau, age, grad, float(1).sub(kind)).mul(torn);
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
    dropSprite(m, world, f.v, mix(float(0.004), float(0.01), b.w), shown.mul(0.5));
    addSprites(m, n, 'fountains.torn', ctx.order.afterWater + 4);
  }

  // splashes where the veils land, on the pool, on the bowl, on the rim and the paving when the wind takes them there
  if (!skip.has('splash')) {
    const [a, b, n] = seeds(2 * 700);
    const fi = a.x, C = centre(fi), grad = gradOf(fi);
    const kind = select(b.x.lessThan(0.35), float(0), float(1));
    const life = b.z.mul(0.35).add(0.45);
    const { age, tb, r } = cycle(a, life, b.y);
    const gb = gustAt(vec2(C.x, C.z), tb);
    const W = windOf(gb).add(fronts(vec2(C.x, C.z), null).vel);
    const az = r(1).mul(Math.PI * 2);
    const rh = vec2(cos(az), sin(az));
    const tEnd = veilEnd(kind, rh, W);
    const hit = veilAt(kind, rh, W, tEnd);
    const q = vec2(hit.x, hit.z);
    const y0 = landY(q, grad, float(1).sub(kind));
    const p0 = vec3(hit.x, y0, hit.z);
    const hop = r(2).mul(0.4).add(0.2);
    const v0 = vec3(rh.x.mul(hop).add(W.x.mul(0.3)), r(3).mul(1.4).add(0.6), rh.y.mul(hop).add(W.y.mul(0.3)));
    const tau = r(4).mul(0.2).add(0.1);
    const f = flight(p0, v0, W, tau, age);
    const world = C.add(f.p);
    const shown = select(f.p.y.greaterThan(y0.sub(0.02)), float(1), float(0)).mul(float(1).sub(smoothstep(0.6, 1, age.div(life))));
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
    dropSprite(m, world, f.v, mix(float(0.006), float(0.014), b.w), shown.mul(0.7));
    addSprites(m, n, 'fountains.splash', ctx.order.afterWater + 5);
  }

  // mist: the finest of it, off the downwind side of the bowl's veil, carried for seconds (none off the jet: against
  // the void a puff up there reads as smoke)
  if (!skip.has('mist')) {
    const [a, b, n] = seeds(2 * 240);
    const fi = a.x, C = centre(fi), grad = gradOf(fi);
    const life = b.z.mul(3).add(3);
    const { age, tb, r } = cycle(a, life, b.y);
    const gb = gustAt(vec2(C.x, C.z), tb);
    const W = windOf(gb);
    const windAz = Math.atan2(dz, dx);
    const az = float(windAz).add(r(1).sub(0.5).mul(2.4));
    const rh = vec2(cos(az), sin(az));
    const hit = veilAt(float(1), rh, W, veilEnd(float(1), rh, W).mul(r(2).mul(0.5).add(0.5)));
    const p0 = hit;
    const wander = vec3(mx_noise_float(vec3(b.w.mul(40), age.mul(0.5), 0)), mx_noise_float(vec3(b.w.mul(40), age.mul(0.5), 3)).mul(0.4), mx_noise_float(vec3(b.w.mul(40), age.mul(0.5), 7))).mul(age.mul(0.55));
    const carried = W.mul(age.mul(0.92));
    const shove = fronts(vec2(C.x, C.z), tb).shove;
    const local = p0.add(vec3(carried.x.add(shove.x), age.mul(-0.12), carried.y.add(shove.y))).add(wander);
    const sizeNear = min(b.w.mul(0.3).add(0.25).add(age.mul(b.z.mul(0.08).add(0.1))), 1.1);
    const ground = dot(grad, vec2(local.x, local.z));
    const world = C.add(vec3(local.x, max(local.y, ground.add(sizeNear.mul(0.35))), local.z));
    const dist = length(cameraPosition.sub(world));
    const s = max(sizeNear, dist.mul(0.004));
    const torn = select(r(4).lessThan(smoothstep(0.1, 0.7, gb).mul(0.75).add(0.25)), float(1), float(0));
    const fade = smoothstep(0, 0.15, age.div(life)).mul(pow(float(1).sub(age.div(life)), 1.3));
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = world;
    m.scaleNode = vec2(s, s);
    const d = length(uv().sub(0.5)).mul(2);
    m.opacityNode = pow(smoothstep(1, 0, d), 1.6).mul(varying(fade.mul(torn).mul(gb.mul(0.6).add(0.4)).mul(pow(sizeNear.div(s), 1.5)).mul(smoothstep(3, 10, dist)))).mul(0.04);
    m.colorNode = uLit.mul(0.95);
    addSprites(m, n, 'fountains.mist', ctx.order.afterWater + 2);
  }

  // the governor's higher tiers keep half the sprites
  ctx.governor.onChange((tier) => {
    for (const { s, n } of sprites) s.count = tier >= 3 ? Math.floor(n / 2) : n;
  });
  ctx.onDispose(() => {
    for (const o of made) o.removeFromParent();
  });

  return {
    wind: { speed: wind.speed, gust: wind.gust, from: wind.from, atFountain: [U, Gu], to: [dx, dz] },
    sprites: sprites.reduce((k, { n }) => k + n, 0),
    triangles,
    fallSeconds: { capToBowl: T_CAP_BOWL, capToPool: T_CAP_POOL, bowlToPool: T_BOWL_POOL },
  };
}
