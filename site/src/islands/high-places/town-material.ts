// What a Hallstatt house is made of, drawn from the mesh's own measures (uv in metres along the wall and up it):
// rendered walls with windows by the storey, boarded gables, slate or shingle in courses. One material for the
// fitted town and the buildings modelled by hand. Per vertex: `part` (0 rendered wall, 1 boarded gable wall,
// 2 roof, 3 roof edge and soffit, 4 boathouse or shed, 5 dressed stone, 6 plain: no windows) and `tint` (the wall's
// or the roof's own colour, linear).
//
// Every pattern is box-filtered over the pixel's footprint (tsl-helpers.ts), so one finer than a pixel greys to
// its mean share of the wall instead of flipping between frames as the orbit drifts (Jack, October 8, on the lakefront's flicker from above). Windows, bars, shutters, balusters and boards are bands
// repeated along the wall's metres; the soft edges (a board's seam, a course's shadow) are ramps filtered the same
// way; a shade given to each board, slate or block by its cell fades to the mean once the cells shrink under a
// pixel. All of it is built outside any If(), as fwidth must be.
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, clamp, dFdx, dFdy, dot, float, floor, Fn, fract, fwidth, max, min, mix, mx_noise_float, normalWorld, positionWorld, sin, smoothstep, step, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { filteredPulsePeriodic, filteredStep } from '../tsl-helpers';
import type { TslNode } from '../types';
import { srgb, type Env } from './light';

const STOREY = 2.85;
const BAY = 2.9;
/** DOORS AND SILLS (November 7, his E7: the houses have no doors): on a rendered wall's ground floor about one bay in
 *  five is a door instead of a window, drawn only where the ground just outside meets the house's floor (the seats'
 *  aprons, its street side), so a house shows one or two and no door opens onto a bank or into the air; each window
 *  has a stone sill under it and its reveal's shadow inside the frame's head. `?doors=0`: none, as before. */
const DOORS = typeof location === 'undefined' || new URLSearchParams(location.search).get('doors') !== '0';

/** 0 for t < a, rising straight to 1 at b, 1 to the period's end (t = u mod period, 0 <= a < b <= period),
 *  box-filtered over the pixel's footprint of u: exactly, by the integral of the ramp train, as filteredPulsePeriodic
 *  does for a band. It runs to its mean, 1 - (a + b) / 2 / period, under a pixel. Give it u, never fract(u). */
export function filteredRampPeriodic(a: number, b: number, u: TslNode, period: number, least = 1e-5): TslNode {
  const h = max(fwidth(u), float(least)).mul(0.5);
  const w = b - a;
  const integral = (x: TslNode): TslNode => {
    const k = floor(x.div(period));
    const t = x.sub(k.mul(period));
    const r = clamp(t.sub(a), 0, w);
    return k.mul(period - b + w / 2).add(r.mul(r).div(2 * w)).add(max(t.sub(b), 0));
  };
  return integral(u.add(h)).sub(integral(u.sub(h))).div(h.mul(2));
}

/** How much of a per-cell variation to keep, given the pixel's footprint as a share of the cell (the larger of the
 *  two directions': a slate seen edge-on is under a pixel up the roof while still wide along it): all of it while
 *  a cell spans a few pixels, none once a pixel covers a cell (a value picked by the cell under the pixel's centre
 *  would flicker as the camera moves). */
export function cellContrast(share: TslNode): TslNode {
  return float(1).sub(smoothstep(0.3, 1.0, share));
}

/** The ground the houses stand in, for their walls (THE BANKS, cut.ts): a texture whose R is the ground's height as
 *  drawn over a world rectangle (x0, z0, W, D). */
export interface WallGround { tex: THREE.Texture; x0: number; z0: number; W: number; D: number }

/** THE EAVES (November 24, the dark band under every eave in his photograph): the roof's overhang hides the upper sky
 *  from the strip of wall just under it (each wall's eave and overhang: eaveTops). */
/** of a wall's light from the scene, the share that comes from above the horizon (the rest is the lake and the ground) */
const EAVE_UPPER = 0.6;
/** no eave over this vertex (a roof, a floor, a wall with nothing over it) */
export const NO_EAVE = 1e4;
/** The `eave` attribute (four per vertex) for each vertex of a wall (a face standing within about 17 degrees of
 *  plumb, of a wall's part), the edge of the roof over it:
 *  - under an eave (a roof slope that faces the way the wall faces, runs along it, stands out from it by no more than
 *    OUT_MAX and is not below the wall's foot: the lowest such): [the edge's height, world y; how far it stands out
 *    from the wall, metres; the height where that roof meets the wall's plane (above it the wall is clear); 0];
 *  - on a gable end, under the verges (slopes facing sideways that run out past the wall): [the ridge's height over
 *    the wall; how far the verge stands out; where along the wall the ridge is (world x z on the wall's own sideways
 *    axis, (-n.z, n.x)); how fast the rake falls, metres per metre]: the verge over a point is ridge - fall x |along -
 *    apex|;
 *  - nothing over it (a roof, a floor, a railing, a stair, a retaining wall): zeros.
 *  Returns whether any vertex has an edge. Vertices start..start+count of a non-indexed geometry, in threes. */
export function eaveTops(pos: ArrayLike<number>, nor: ArrayLike<number>, part: ArrayLike<number>, start: number, count: number, out: Float32Array): boolean {
  const WALLS = new Set([0, 1, 4, 5, 6]);
  const CELL = 4, OUT_MIN = -0.3, OUT_MAX = 2.0;
  const tris = Math.floor(count / 3);
  // the roof slopes: each triangle's facing (its normal's run), its plane, its low point, its corners
  type Slope = { nx: number; ny: number; nz: number; rise: number; dx: number; dz: number; lx: number; ly: number; lz: number; p: Float64Array };
  const slopes: Slope[] = [];
  const grid = new Map<number, number[]>();
  // (a cell's key: x and z cells packed in one number, the slab's cells far inside 2^15 a side)
  const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
  for (let t = 0; t < tris; t++) {
    const i0 = start + t * 3;
    const ny = nor[i0 * 3 + 1];
    if (Math.round(part[i0]) !== 2 || ny < 0.15 || ny > 0.97) continue;
    const r = Math.hypot(nor[i0 * 3], nor[i0 * 3 + 2]);
    let lo = 0;
    for (let k = 1; k < 3; k++) if (pos[(i0 + k) * 3 + 1] < pos[(i0 + lo) * 3 + 1]) lo = k;
    const p = new Float64Array(9);
    for (let k = 0; k < 9; k++) p[k] = pos[i0 * 3 + k];
    const s: Slope = { nx: nor[i0 * 3], ny, nz: nor[i0 * 3 + 2], rise: r / ny, dx: nor[i0 * 3] / r, dz: nor[i0 * 3 + 2] / r, lx: p[lo * 3], ly: p[lo * 3 + 1], lz: p[lo * 3 + 2], p };
    const id = slopes.push(s) - 1;
    const x0 = Math.min(p[0], p[3], p[6]), x1 = Math.max(p[0], p[3], p[6]), z0 = Math.min(p[2], p[5], p[8]), z1 = Math.max(p[2], p[5], p[8]);
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const key = cellKey(cx, cz);
      const b = grid.get(key);
      if (b) b.push(id); else grid.set(key, [id]);
    }
  }
  let any = false;
  const seen = new Int32Array(slopes.length).fill(-1);
  for (let t = 0; t < tris; t++) {
    const i0 = start + t * 3;
    let e0 = 0, e1 = 0, e2 = 0, e3 = 0;
    const ny = nor[i0 * 3 + 1];
    if (slopes.length && WALLS.has(Math.round(part[i0])) && Math.abs(ny) <= 0.3) {
      const r = Math.hypot(nor[i0 * 3], nor[i0 * 3 + 2]);
      const wx = nor[i0 * 3] / r, wz = nor[i0 * 3 + 2] / r, tx = -wz, tz = wx;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, foot = Infinity, t0 = Infinity, t1 = -Infinity;
      const ox = pos[i0 * 3], oz = pos[i0 * 3 + 2];
      for (let k = 0; k < 3; k++) {
        const v = (i0 + k) * 3;
        x0 = Math.min(x0, pos[v]); x1 = Math.max(x1, pos[v]); z0 = Math.min(z0, pos[v + 2]); z1 = Math.max(z1, pos[v + 2]);
        foot = Math.min(foot, pos[v + 1]);
        const along = (pos[v] - ox) * tx + (pos[v + 2] - oz) * tz;
        t0 = Math.min(t0, along); t1 = Math.max(t1, along);
      }
      let top = Infinity;
      // the verges: each slope's height along the wall's line, c + g x along (along measured from the origin)
      const rise: { c: number; g: number; over: number }[] = [], fall: { c: number; g: number; over: number }[] = [];
      for (let cx = Math.floor((x0 - OUT_MAX) / CELL); cx <= Math.floor((x1 + OUT_MAX) / CELL); cx++) for (let cz = Math.floor((z0 - OUT_MAX) / CELL); cz <= Math.floor((z1 + OUT_MAX) / CELL); cz++) {
        const ids = grid.get(cellKey(cx, cz));
        if (!ids) continue;
        for (const id of ids) {
          if (seen[id] === t) continue;
          seen[id] = t;
          const s = slopes[id];
          let a0 = Infinity, a1 = -Infinity, o0 = Infinity, o1 = -Infinity;
          for (let k = 0; k < 3; k++) {
            const along = (s.p[k * 3] - ox) * tx + (s.p[k * 3 + 2] - oz) * tz;
            const stand = (s.p[k * 3] - ox) * wx + (s.p[k * 3 + 2] - oz) * wz;
            a0 = Math.min(a0, along); a1 = Math.max(a1, along); o0 = Math.min(o0, stand); o1 = Math.max(o1, stand);
          }
          if (Math.min(a1, t1) - Math.max(a0, t0) <= 0.05) continue;
          const face = s.dx * wx + s.dz * wz;
          if (face >= 0.7) {
            // an eave
            if (s.ly < foot - 0.05 || s.ly >= top) continue;
            const stand = (s.lx - ox) * wx + (s.lz - oz) * wz;
            if (stand < OUT_MIN || stand > OUT_MAX) continue;
            top = s.ly;
            e0 = s.ly; e1 = Math.max(stand, 0.1); e2 = s.ly + Math.max(stand, 0) * s.rise; e3 = 0;
          } else if (top === Infinity && Math.abs(face) < 0.3 && o1 > 0.05 && o1 < OUT_MAX && o0 < 0) {
            // a verge: its plane's height over the wall's line
            const c = s.ly - (s.nx * (ox - s.lx) + s.nz * (oz - s.lz)) / s.ny;
            const g = -(s.nx * tx + s.nz * tz) / s.ny;
            if (c + Math.max(g * t0, g * t1) < foot - 0.05 || Math.abs(g) < 1e-3) continue;
            (g > 0 ? rise : fall).push({ c, g, over: o1 });
          }
        }
      }
      if (top === Infinity && (rise.length || fall.length)) {
        // the gable's two rakes (the highest line of each side over the wall), or one (a lean-to's)
        const best = (l: { c: number; g: number; over: number }[]) => l.reduce((a, b) => (b.c + b.g * (t0 + t1) / 2 > a.c + a.g * (t0 + t1) / 2 ? b : a));
        const L = rise.length ? best(rise) : null, R = fall.length ? best(fall) : null;
        let apex: number, ridge: number, k: number;
        if (L && R) { apex = (R.c - L.c) / (L.g - R.g); ridge = L.c + L.g * apex; k = (L.g - R.g) / 2; }
        else { const s = (L ?? R)!; apex = s.g > 0 ? t1 + 1 : t0 - 1; ridge = s.c + s.g * apex; k = Math.abs(s.g); }
        const over = Math.max(L?.over ?? 0, R?.over ?? 0);
        // the apex on the wall's sideways axis in world terms: along + (ox, oz) . t
        e0 = ridge; e1 = Math.max(over, 0.1); e2 = apex + ox * tx + oz * tz; e3 = k;
      }
      if (e1 > 0) any = true;
    }
    for (let k = 0; k < 3; k++) { const v = (i0 + k) * 4; out[v] = e0; out[v + 1] = e1; out[v + 2] = e2; out[v + 3] = e3; }
  }
  return any;
}

export function townMaterial(env: Env, side: THREE.Side = THREE.DoubleSide, ground: WallGround | null = null) {
  const part = attribute('part', 'float');
  const tint = attribute('tint', 'vec3');
  // the house's habit: x 0 rendered to the eaves, 1 boarded above the ground floor; y 1 a timber gallery to each
  // upper floor; z the timber's own shade
  const habit = attribute('habit', 'vec3');
  const m = uv(); // metres
  const u = m.x, v = m.y;
  const fu = fwidth(u), fv = fwidth(v);
  const fw = max(fu, fv);
  const is = (k: number) => float(1).sub(smoothstep(0.4, 0.6, abs(part.sub(k))));

  // a window to the bay and the storey: glass, a pale frame, shutters on some houses. Across the bay the window is
  // centred at BAY / 2; up the storey at 1.55 m. Each box is a band across times a band up (a box filter of a
  // product of the two is the product of their filters).
  const cU = BAY / 2, cV = 1.55;
  const across = (lo: number, hi: number) => filteredPulsePeriodic(cU + lo, cU + hi, u, BAY);
  const up = (lo: number, hi: number) => filteredPulsePeriodic(cV + lo, cV + hi, v, STOREY);
  let tall: TslNode = filteredStep(1.2, v); // none in the plinth
  // THE BANKS (November 6, N55: "half houses ... buried in the mountainside"): a house on a slope has its wall's foot
  // under its lowest ground (pipeline/island_high_places_town.py), so up its side walls and along the uphill one the
  // ground rises across its storeys; no window is cut by the ground there. Each window is drawn only where the ground
  // just outside the wall at its own middle and its two ends (the wall's direction from the pixel's derivatives: u is
  // metres along it) stays 0.12 m or more under the window's lowest drawn edge, the whole window or none of it; and
  // the damp at the wall's foot follows the ground line, not the foot.
  let damp: TslNode = v;
  // (DOORS: where a door may stand, from the ground at its bay: 1 where the ground meets the floor, 0 where not or unknown)
  let doorGround: TslNode = float(0);
  if (ground) {
    const P = positionWorld;
    const g = (xz: TslNode) => texture(ground.tex, xz.sub(vec2(ground.x0, ground.z0)).div(vec2(ground.W, ground.D))).r;
    const uvG = P.xz.sub(vec2(ground.x0, ground.z0)).div(vec2(ground.W, ground.D));
    const inside = step(0.0, uvG.x).mul(step(uvG.x, 1.0)).mul(step(0.0, uvG.y)).mul(step(uvG.y, 1.0));
    const dux = dFdx(u), duy = dFdy(u);
    const T = dFdx(P.xz).mul(dux).add(dFdy(P.xz).mul(duy)).div(max(dux.mul(dux).add(duy.mul(duy)), float(1e-8)));
    const tN = T.div(max(T.length(), float(1e-4)));
    const out = normalWorld.xz.div(max(normalWorld.xz.length(), float(1e-4))).mul(0.5);
    const mid = P.xz.add(tN.mul(floor(u.div(BAY)).mul(BAY).add(cU).sub(u))).add(out);
    const reach = max(max(g(mid), g(mid.add(tN.mul(0.62)))), g(mid.sub(tN.mul(0.62))));
    // (the window's lowest drawn edge: its frame's foot, or the plinth's top on the ground floor)
    const base = P.y.sub(v);
    const foot = max(P.y.sub(fract(v.div(STOREY)).mul(STOREY)).add(cV - 0.72), base.add(1.2));
    const clear = mix(float(1), step(0.12, foot.sub(reach)), inside);
    tall = tall.mul(clear);
    damp = mix(v, max(min(v, P.y.sub(g(P.xz))), float(0)), inside);
    // (the floor is 0.5 m up the wall, town.ts THE SEATS: a door where the ground at its bay lies within 0.3 m over the
    // threshold and 0.5 m under it, the lowest of the bay's three samples too, so a door never opens onto a slope)
    const lowest = min(min(g(mid), g(mid.add(tN.mul(0.62)))), g(mid.sub(tN.mul(0.62))));
    const sill0 = base.add(0.5);
    doorGround = inside.mul(step(reach, sill0.add(0.3))).mul(step(sill0.sub(0.5), lowest));
  }
  const upper = filteredStep(STOREY + 0.25, v).mul(habit.x);
  const glassBox = across(-0.46, 0.46).mul(up(-0.62, 0.62)).mul(tall);
  const frameBox = across(-0.56, 0.56).mul(up(-0.72, 0.72)).mul(tall);
  const barU = across(-0.035, 0.035), barV = up(0.085, 0.155);
  const bars = barU.add(barV).sub(barU.mul(barV));
  const hasShutters = step(0.35, fract(tint.x.mul(91.7))); // by the house: the same at every vertex of it
  let shutterBox: TslNode = across(-1.08, -0.58).add(across(0.58, 1.08)).mul(up(-0.68, 0.68)).mul(tall).mul(hasShutters).mul(float(1).sub(upper));
  // DOORS: the bay's own pick (about one in five, by the bay and the house), on the ground floor, where the ground lets it
  let doorBox: TslNode = float(0), doorLeaf: TslNode = float(0), sillBox: TslNode = float(0), headBox: TslNode = float(0);
  let glass: TslNode = glassBox, frame: TslNode = frameBox;
  if (DOORS) {
    const bayId = floor(u.div(BAY));
    const pick = step(fract(bayId.mul(0.6180339).add(fract(tint.x.mul(53.1).add(tint.z.mul(17.3))))), 0.2);
    const ground0 = float(1).sub(filteredStep(STOREY + 0.2, v));
    const isDoor = pick.mul(doorGround).mul(ground0).mul(cellContrast(fu.div(BAY)));
    const dUp = filteredStep(0.5, v).sub(filteredStep(2.62, v));
    const leafUp = filteredStep(0.52, v).sub(filteredStep(2.5, v));
    doorBox = across(-0.62, 0.62).mul(dUp).mul(isDoor);
    doorLeaf = across(-0.5, 0.5).mul(leafUp).mul(isDoor);
    // (no window, shutters or sill in a door's bay on the ground floor)
    const notDoor = float(1).sub(isDoor.mul(ground0));
    glass = glassBox.mul(notDoor);
    frame = frameBox.mul(notDoor);
    shutterBox = shutterBox.mul(notDoor);
    // a stone sill under each window, a little wider than its frame; the reveal's shadow under the frame's head
    sillBox = across(-0.64, 0.64).mul(up(-0.84, -0.72)).mul(tall).mul(notDoor);
    headBox = across(-0.46, 0.46).mul(up(0.5, 0.62)).mul(tall).mul(notDoor);
  }
  // the glass darkens toward its foot; the gradient is read within one storey, so it greys to its middle when the
  // storeys are under a pixel (the storey's own coordinate jumps at each floor)
  const inPane = fract(v.div(STOREY)).mul(STOREY).sub(cV);
  const paneT = mix(smoothstep(-0.6, 0.6, inPane), float(0.5), smoothstep(0.15, 0.6, fv));
  const sky = mix(vec3(0.03, 0.045, 0.06), (env.uSky as TslNode).mul(0.5), paneT.mul(0.6));
  const pane = mix(sky, vec3(0.75, 0.74, 0.7), bars);
  const grain = mx_noise_float(positionWorld.mul(vec3(2.2, 0.5, 2.2))).mul(0.5).add(0.5);
  const grainK = mix(float(0.5), grain, float(1).sub(smoothstep(0.08, 0.3, fw)));
  const render = tint.mul(mix(0.9, 1.03, grainK)).mul(mix(0.82, 1.0, smoothstep(0.0, 1.6, damp))); // damp at the foot
  // green or brown by the bay, louvres a hand apart
  const cell = floor(u.div(BAY)).add(floor(v.div(STOREY)).mul(7.0));
  const hue = mix(float(0.5), step(0.5, fract(cell.mul(0.37))), cellContrast(max(fu.div(BAY), fv.div(STOREY))));
  const shutter = mix(srgb(0x3f5a3a), srgb(0x5a4030), hue).mul(mix(0.8, 1.0, filteredRampPeriodic(0, 0.11, v, 0.11)));
  // boards: upright, a hand wide, weathered unevenly, the seam's shadow along each one's left edge
  const BW = 0.17;
  const seam = filteredRampPeriodic(0, 0.12 * BW, u, BW);
  const boardTone = mix(float(0.5), mx_noise_float(vec2(floor(u.div(BW)), v.mul(0.6))).mul(0.5).add(0.5), cellContrast(fu.div(BW)));
  const boards = (c: TslNode) => c.mul(mix(0.72, 1.0, seam)).mul(mix(0.82, 1.08, boardTone));
  const timber = mix(srgb(0x4a382a), srgb(0x7a6048), habit.z);
  // the wall, then what covers it: each by the share of the pixel it covers (the glass lies inside its frame, the
  // shutters beside it)
  let wall: TslNode = mix(render, boards(timber), upper);
  wall = wall.mul(float(1).sub(frame).sub(shutterBox).sub(sillBox).sub(doorBox))
    .add(shutter.mul(shutterBox))
    .add(vec3(0.78, 0.77, 0.73).mul(frame.sub(glass)))
    .add(pane.mul(glass).mul(float(1).sub(headBox.mul(0.55))))
    .add(srgb(0xb9b4a8).mul(sillBox));
  if (DOORS) {
    // the door: its stone surround, a timber leaf in two upright panels a little darker at their edges
    const panel = mix(0.78, 1.0, filteredPulsePeriodic(0.08, 0.42, u.sub(BAY / 2 - 0.5), 0.5));
    const leaf = mix(srgb(0x4b3424), srgb(0x6a4a30), habit.z).mul(panel).mul(mix(0.85, 1.0, filteredStep(0.62, v)));
    wall = wall.add(srgb(0xa9a397).mul(doorBox.sub(doorLeaf))).add(leaf.mul(doorLeaf));
  }
  // a gallery along each upper floor: a rail of turned balusters under a dark hand-rail, the floor's edge below it
  const railOn = filteredStep(STOREY + 0.2, v).mul(habit.y);
  const solid = filteredPulsePeriodic(0, 0.12, v, STOREY).add(filteredPulsePeriodic(0.9, 1.02, v, STOREY));
  const between = filteredPulsePeriodic(0.12, 0.9, v, STOREY);
  const balusters = mix(0.45, 1.0, filteredPulsePeriodic(0.35 * 0.14, 0.14, u, 0.14));
  const railCover = solid.add(between).mul(railOn);
  wall = wall.mul(float(1).sub(railCover)).add(timber.mul(0.8).mul(solid.add(between.mul(balusters))).mul(railOn));

  const gable = boards(tint);
  const shed = boards(mix(srgb(0x6d5a48), srgb(0x8b7a66), grainK));

  // courses of slate or shingle, a third of a metre deep, each slate its own shade (staggered by half a slate)
  const CH = 0.3, SW = 0.24;
  const course = filteredRampPeriodic(0, 0.22 * CH, v, CH);
  const slateId = vec2(floor(u.div(SW).add(floor(v.div(CH)).mul(0.5))), floor(v.div(CH)));
  const each = mix(float(0.5), mx_noise_float(slateId.mul(3.7)).mul(0.5).add(0.5), cellContrast(max(fu.div(SW), fv.div(CH))));
  const roof = tint.mul(mix(0.78, 1.12, each)).mul(mix(0.66, 1.0, course));

  // dressed stone in courses, a running bond: the even courses' joints at whole block lengths, the odd ones' half a
  // block along (chosen by a band two courses long, so the choice greys too)
  const SH = 0.34, SL = 0.62;
  const odd = filteredPulsePeriodic(SH, 2 * SH, v, 2 * SH);
  const stoneBlock = vec2(floor(u.div(SL).add(floor(v.div(SH)).mul(0.5))), floor(v.div(SH)));
  const jointV = filteredRampPeriodic(0, 0.07 * SH, v, SH);
  const jointU = mix(filteredRampPeriodic(0, 0.05 * SL, u, SL), filteredRampPeriodic(0, 0.05 * SL, u.add(SL / 2), SL), odd);
  const blockTone = mix(float(0.5), mx_noise_float(stoneBlock.mul(2.3)).mul(0.5).add(0.5), cellContrast(max(fu.div(SL), fv.div(SH))));
  const stone = tint.mul(mix(0.84, 1.08, blockTone)).mul(mix(0.74, 1.0, jointV.mul(jointU)));

  let albedo: TslNode = wall;
  albedo = mix(albedo, gable, is(1));
  albedo = mix(albedo, roof, is(2));
  albedo = mix(albedo, tint.mul(0.55), is(3));
  albedo = mix(albedo, shed, is(4));
  albedo = mix(albedo, stone, is(5));
  albedo = mix(albedo, tint, is(6));
  const mat = new THREE.MeshBasicNodeMaterial({ side });
  // THE EAVES: under the overhang (its depth: eave.y) a wall sees no sky above the overhang's edge: from a point d under it,
  // the sky from the horizon up to atan(d / over) only. Of a uniform sky's light on a plumb wall that leaves
  // (2a + sin 2a) / pi, a its angle; the light from below (the lake, the ground) is untouched. The sun, when it is on
  // the wall, is cut where the overhang's shadow falls: d times the sun's run toward the wall under the overhang
  // times its rise.
  // (between the edge and where the roof meets the wall, the wall is under the roof's underside: no upper sky; above
  // that, clear of this roof)
  // (a mesh with no roof over any wall has no `eave`: zeros, no band)
  const eave = Fn((builder: any) => (builder.hasGeometryAttribute('eave') ? attribute('eave', 'vec4') : vec4(0, 0, 0, 0)))();
  const run2 = vec2(normalWorld.z.negate(), normalWorld.x);
  const along = dot(positionWorld.xz, run2.div(max(run2.length(), float(1e-3))));
  const edge = eave.x.sub(eave.w.mul(abs(along.sub(eave.z))));
  const meet = mix(eave.z, edge.add(0.05), step(1e-4, eave.w));
  const under = max(edge.sub(positionWorld.y), float(0));
  const over = max(eave.y, float(0.1));
  // (`?eaves=0`: no band, as before)
  const eavesOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('eaves') === '0' ? 0 : 1;
  const walled = float(1).sub(smoothstep(0.25, 0.35, abs(normalWorld.y))).mul(step(0.05, eave.y)).mul(step(under, float(60))).mul(step(positionWorld.y, meet.add(0.05))).mul(eavesOn);
  const a = atan(under.div(over));
  const open = a.mul(2).add(sin(a.mul(2))).div(Math.PI);
  const eaveAo = mix(float(1), float(1 - EAVE_UPPER).add(open.mul(EAVE_UPPER)), walled);
  const sunU = env.uSun as any;
  const run = dot(normalWorld.xz, sunU.xz);
  const eaveSun = mix(float(1), smoothstep(-0.06, 0.06, under.mul(run).sub(sunU.y.mul(over))), walled);
  // (the town's sky: town-light.ts; a roof's faces, its slates and its edge, keep the lawn's light however steep)
  mat.colorNode = env.shadeTown(albedo, normalWorld, eaveAo, undefined, min(is(2).add(is(3)), 1), eaveSun);
  return mat;
}

/** A small mesh builder in the slab's frame: flat-shaded faces with metres for uv, a part and a tint each. */
export class Build {
  pos: number[] = [];
  nor: number[] = [];
  uvs: number[] = [];
  part: number[] = [];
  tint: number[] = [];
  habit: number[] = [];

  /** A flat polygon (convex, counter-clockwise seen from outside), uv from two axes in its plane. */
  face(pts: THREE.Vector3[], part: number, colour: THREE.Color, uAxis?: THREE.Vector3, origin?: THREE.Vector3) {
    if (pts.length < 3) return;
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
    const u = (uAxis ?? (Math.abs(n.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n))).clone().normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    const o = origin ?? pts[0];
    const put = (p: THREE.Vector3) => {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      const d = new THREE.Vector3().subVectors(p, o);
      this.uvs.push(d.dot(u), d.dot(v));
      this.part.push(part);
      this.tint.push(colour.r, colour.g, colour.b);
      this.habit.push(0, 0, 0.5);
    };
    for (let i = 1; i < pts.length - 1; i++) { put(pts[0]); put(pts[i]); put(pts[i + 1]); }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 1));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute('habit', new THREE.Float32BufferAttribute(this.habit, 3));
    const eave = new Float32Array(this.part.length * 4);
    if (eaveTops(this.pos, this.nor, this.part, 0, this.part.length, eave)) g.setAttribute('eave', new THREE.BufferAttribute(eave, 4));
    g.computeBoundingSphere();
    return g;
  }
}
