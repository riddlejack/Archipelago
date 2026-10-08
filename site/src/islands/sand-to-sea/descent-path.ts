// Sand to sea's descent, the camera (arrival.ts is the door; descent-seam.ts the light and the cover).
//
// One flight from wherever the orbit stands down to the hill where Jack stood for the lighthouse frame
// (mallorca-20250406-013), looking at the lighthouse the whole way, so the lighthouse grows in the window as the
// camera comes in. The flight is written about his vantage V: the camera's distance from V across the ground
// shrinks with the eased progress, the bearing it stands at swings round to the line it comes in on (done by 88%
// of the way), and its height eases from the orbit's onto that line. The line is chosen from the ground, once per
// mount: it comes in from behind him at a glide (12 to 33 degrees), as near straight behind as the knoll allows,
// with a metre to spare over its margin where a line has it
// (the knoll's top stands 40 m over his eye 100 m behind him, so straight behind wants a dive; a little to the
// side, where the cape falls to the sea, the glide is gentle). A terrain lift, smoothed along the path, is the net
// under it. The orbit's own speed when Enter is pressed is carried in and dies away in a third of a second
// (as the engine's own flight does), so nothing stops dead at the start; the end is at rest.
//
// The last pose is his lens, aimed so the lamp falls where the room will show it: at Jack's window size (wider
// than 960 px) the room's opener lays the frame in the column right of its rail (Room.astro: --rail clamp(260px,
// 24vw, 340px)), cover-cropped at object-position 58% 50% (measured on the built room at 2000 x 1200: the lamp at
// x 1137, y 466 CSS px); narrower, the frame covers the window. So the lamp's last flare stands where the room's
// photograph puts its lamp a moment later.
//
// This is `descent.path` (the contract's ACCEPTED field). Until the engine flies it, `cover` places the camera with
// it after the engine's own flight has placed the camera (descent-seam.ts, applyCamera), so the two agree once
// the engine takes the field.
import * as THREE from 'three/webgpu';
import type { IslandContext } from '../types';

/** His frame as the room shows it: the file (3200 x 2129), its lens across, the lamp in the frame. */
export const PHOTO = {
  aspect: 3200 / 2129,
  /** degrees across the frame (30 mm on the D7500, this crop) */
  acrossDeg: 41.7,
  /** the lamp's place in the frame, from the left and from the top (its sea horizon is at 0.498 from the top) */
  lamp: [0.4885, 0.3885] as [number, number],
};

const RAD = Math.PI / 180;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** No speed and no acceleration at either end. */
export const glide = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** The travel's ease: glide on t^0.82, so the speed peaks a little early and the landing is long and soft
 *  (still no speed and no acceleration at either end). */
export const travel = (p: number) => glide(Math.pow(clamp01(p), 0.82));
/** The carried speed dies away over about this long, s (the engine's flight: TAU_CARRY). */
const TAU = 0.35;

/** Where the room puts the lamp, as a share of the window from the left and the top, and the lens (vertical
 *  field of view, degrees) that shows his frame at the room's scale in this window. */
export function roomFrame(width: number, height: number): { lamp: [number, number]; fov: number } {
  const P = PHOTO;
  const rail = width >= 960 ? Math.min(340, Math.max(260, width * 0.24)) : 0;
  const colW = width - rail;
  // cover: the frame fills the column's width or the window's height, whichever is larger
  const dw = Math.max(colW, height * P.aspect);
  const dh = dw / P.aspect;
  const ox = (dw - colW) * (rail ? 0.58 : 0.5);
  const oy = (dh - height) * 0.5;
  const fPx = dw / 2 / Math.tan((P.acrossDeg / 2) * RAD);
  return {
    lamp: [(rail + P.lamp[0] * dw - ox) / width, (P.lamp[1] * dh - oy) / height],
    fov: (2 * Math.atan(height / 2 / fPx)) / RAD,
  };
}

/** The last pose: from `eye`, the aim (a point along the line of sight at the lamp's distance) and the vertical
 *  field of view that put `lamp` at the window's `at` (shares from the left and the top) with that lens. */
export function aimAt(eye: THREE.Vector3, lamp: THREE.Vector3, at: [number, number], fov: number, aspect: number) {
  const tv = Math.tan((fov / 2) * RAD);
  const tx = (at[0] - 0.5) * 2 * tv * aspect;
  const ty = (0.5 - at[1]) * 2 * tv;
  const d = lamp.clone().sub(eye);
  const far = d.length();
  d.divideScalar(far);
  let yaw = Math.atan2(d.x, -d.z) - Math.atan(tx);
  let pitch = Math.asin(d.y) - Math.atan(ty);
  const f = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3();
  for (let it = 0; it < 8; it++) {
    f.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
    r.set(-f.z, 0, f.x).normalize(); // f x up
    u.crossVectors(r, f);
    const along = d.dot(f);
    yaw += Math.atan(d.dot(r) / along) - Math.atan(tx);
    pitch += Math.atan(d.dot(u) / along) - Math.atan(ty);
  }
  f.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
  return { aim: f.multiplyScalar(far).add(eye), pitch: pitch / RAD };
}

export interface Pose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  roll: number;
}

export interface DescentPath {
  /** The flight's length, s (the engine's `seconds`). */
  readonly seconds: number;
  /** The camera at progress p (the contract's `descent.path`). Captures where it starts on the first call. */
  pose: (p: number) => Pose;
  /** Every drawn frame outside a descent: where the camera stands now, and how it is moving. */
  record: (dt: number) => void;
  /** The flight is over (progress 0 again): the next one starts from wherever the camera is then. */
  reset: () => void;
  /** The end as the engine's door reads it: his vantage, the aim and the lens for this window. */
  end: () => Pose;
  /** For the checks: the line chosen, and the path's least clearance over the ground and the lighthouse. */
  probe: () => Record<string, unknown>;
  /** For the checks: every line the search weighs, its metres to spare (negative: the ground or the lamp's sight
   *  fails), by glide and bearing from straight behind him. */
  lines: () => Record<string, Record<string, number>>;
}

export function createDescentPath(o: {
  ctx: IslandContext;
  vantage: THREE.Vector3;
  lamp: THREE.Vector3;
  seconds: number;
  /** boxes the camera keeps out of (the lighthouse): [x0, y0, z0, x1, y1, z1] */
  boxes?: [number, number, number, number, number, number][];
}): DescentPath {
  const { ctx, vantage: V, lamp: L, seconds: T } = o;
  const hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
  const groundAt = (x: number, z: number) => (Math.abs(x) < hw && Math.abs(z) < hd ? ctx.heightAt(x, z) : -1e4);

  // ---- the line it comes in on: a bearing round from straight behind him, and a glide
  const sight = new THREE.Vector3(L.x - V.x, 0, L.z - V.z).normalize();
  const back = sight.clone().negate();
  const turn = (v: THREE.Vector3, a: number) => new THREE.Vector3(v.x * Math.cos(a) - v.z * Math.sin(a), 0, v.x * Math.sin(a) + v.z * Math.cos(a));
  const lineClear = (b: THREE.Vector3, g: number) => {
    let least = Infinity;
    for (let r = 4; r <= 700; r += 4) {
      const x = V.x + b.x * r, z = V.z + b.z * r, y = V.y + r * Math.tan(g);
      least = Math.min(least, y - groundAt(x, z) - Math.min(14, 1.5 + r * 0.12));
      // the lamp is in sight from the line (the knoll does not hide it)
      if (r % 20 === 0 && r >= 20) {
        for (let k = 1; k < 24; k++) {
          const f = k / 24;
          const sx = x + (L.x - x) * f, sz = z + (L.z - z) * f, sy = y + (L.y - y) * f;
          if (sy < groundAt(sx, sz) + 0.5) { least = Math.min(least, -1); break; }
        }
      }
    }
    return least;
  };
  // (a line that clears its margin by under SPARE metres counts as if it were 12 degrees steeper. On `t` the spare is
  // bound by the slope just behind his eye, not by the knoll: from a 12 degree glide to a 33 degree dive it grows only
  // from 0.2 to 1.9 m at 50 degrees round (lines(), October 8); the first choice had 0.2 m)
  const SPARE = 1;
  let chosen = { bearing: 0, glide: 26 * RAD, clear: -Infinity, b: back.clone() };
  {
    let best = Infinity;
    for (const g of [12, 14, 16, 18, 21, 24, 27, 30, 33]) {
      for (let a = -70; a <= 70; a += 5) {
        const b = turn(back, a * RAD);
        const c = lineClear(b, g * RAD);
        if (c < 0) continue;
        const cost = g * 2 + Math.abs(a) + (c < SPARE ? 24 : 0);
        if (cost < best) { best = cost; chosen = { bearing: a, glide: g * RAD, clear: c, b }; }
      }
    }
    if (best === Infinity) chosen.clear = lineClear(chosen.b, chosen.glide);
  }
  const B = chosen.b, tanG = Math.tan(chosen.glide);
  const across = new THREE.Vector3(-B.z, 0, B.x); // B turned a quarter (positive angle)

  // ---- where the camera stands before the flight (recorded every frame outside one)
  const now = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 30, vel: new THREE.Vector3(), at: -1, seen: false };
  const lastPos = new THREE.Vector3();
  let start: {
    pos: THREE.Vector3; target: THREE.Vector3; fov: number; vel: THREE.Vector3;
    rho: number; phi: number; h: number; aim: THREE.Vector3; fovEnd: number; lift: Float32Array; least: number;
  } | null = null;

  const endPose = () => {
    const w = ctx.renderer.domElement.clientWidth || innerWidth, hgt = ctx.renderer.domElement.clientHeight || innerHeight;
    const room = roomFrame(w, hgt);
    const { aim } = aimAt(V, L, room.lamp, room.fov, w / hgt);
    return { aim, fov: room.fov, lampAt: room.lamp };
  };

  const v = new THREE.Vector3();
  /** The flight without its lift: the orbit's polar position about V carried onto the line. */
  const raw = (s: number, t: number, out: THREE.Vector3) => {
    const S = start!;
    const rho = S.rho * (1 - s);
    const phi = S.phi * (1 - glide(s / 0.88));
    const h = S.h * (1 - s) + (rho * tanG - S.h * (1 - s)) * glide(s / 0.85);
    const c = Math.cos(phi), sn = Math.sin(phi);
    out.set(V.x + (B.x * c + across.x * sn) * rho, V.y + h, V.z + (B.z * c + across.z * sn) * rho);
    // the orbit's own speed, carried in and dying away; taken off again along the way so the end is exact
    const carry = TAU * (1 - Math.exp(-t / TAU)), carried = TAU * (1 - Math.exp(-T / TAU));
    return out.addScaledVector(S.vel, carry - carried * s);
  };

  const begin = (held: boolean) => {
    const pos = now.seen ? now.pos.clone() : ctx.camera.position.clone();
    const target = now.seen ? now.target.clone() : ctx.rig.centre.clone();
    // a speed only from a run of frames just before (a jump of the view, or a held look, carries none)
    const fresh = !held && now.seen && performance.now() - now.at < 250;
    const vel = fresh ? now.vel.clone() : new THREE.Vector3();
    if (vel.length() > 400) vel.setLength(400);
    const rel = pos.clone().sub(V);
    const rho = Math.hypot(rel.x, rel.z);
    let phi = Math.atan2(rel.x * across.x + rel.z * across.z, rel.x * B.x + rel.z * B.z); // from B toward `across`
    if (phi > Math.PI) phi -= 2 * Math.PI;
    const e = endPose();
    start = { pos, target, fov: now.seen ? now.fov : ctx.camera.fov, vel, rho, phi, h: rel.y, aim: e.aim, fovEnd: e.fov, lift: new Float32Array(0), least: Infinity };
    // never through the ground or the lighthouse: where the flight would come within its margin of either, it is
    // lifted, and the lift is smoothed along the path so that it is a rise and not a kink
    const N = 240, lift = new Float32Array(N + 1);
    const margin = (s: number) => 1.0 + 30 * Math.pow(1 - s, 0.7);
    for (let i = 1; i < N; i++) {
      const s = i / N, q = raw(s, s * T, v);
      let need = groundAt(q.x, q.z) + margin(s) - q.y;
      for (const bx of o.boxes ?? []) {
        if (q.x > bx[0] - 6 && q.x < bx[3] + 6 && q.z > bx[2] - 6 && q.z < bx[5] + 6) need = Math.max(need, bx[4] + 6 - q.y);
      }
      lift[i] = Math.max(0, need);
    }
    const wide = lift.slice();
    for (let i = 1; i < N; i++) for (let k = -5; k <= 5; k++) wide[i] = Math.max(wide[i], lift[Math.min(N, Math.max(0, i + k))]);
    for (let pass = 0; pass < 10; pass++) {
      const src = wide.slice();
      for (let i = 1; i < N; i++) wide[i] = (src[i - 1] + 2 * src[i] + src[i + 1]) / 4;
    }
    wide[0] = wide[N] = 0;
    start.lift = wide;
    for (let i = 1; i < N; i++) {
      const s = i / N, q = raw(s, s * T, v);
      start.least = Math.min(start.least, q.y + wide[i] - groundAt(q.x, q.z));
    }
  };

  const liftAt = (s: number) => {
    const Lf = start!.lift, x = clamp01(s) * (Lf.length - 1), i = Math.min(Lf.length - 2, Math.floor(x)), f = x - i;
    return Lf[i] + (Lf[i + 1] - Lf[i]) * f;
  };

  const pose = (p: number): Pose => {
    if (!start) begin(p > 0.02);
    const S = start!;
    const s = travel(p), t = p * T;
    const pos = raw(s, t, v);
    pos.y += liftAt(s);
    // the look turns to the lighthouse in the first half (so it leads the travel) and then holds the last aim
    const w = glide(p / 0.55);
    const target = S.target.clone().lerp(S.aim, w);
    return {
      position: [pos.x, pos.y, pos.z],
      target: [target.x, target.y, target.z],
      fov: S.fov + (S.fovEnd - S.fov) * glide(p / 0.9),
      roll: 0,
    };
  };

  return {
    seconds: T,
    pose,
    record: (dt) => {
      const cam = ctx.camera;
      if (now.seen && dt > 0) now.vel.copy(cam.position).sub(lastPos).divideScalar(dt);
      lastPos.copy(cam.position);
      now.pos.copy(cam.position);
      now.target.copy(ctx.rig.centre);
      now.fov = cam.fov;
      now.at = performance.now();
      now.seen = true;
    },
    reset: () => { start = null; },
    end: () => {
      const e = endPose();
      return { position: [V.x, V.y, V.z], target: [e.aim.x, e.aim.y, e.aim.z], fov: e.fov, roll: 0 };
    },
    lines: () => {
      const out: Record<string, Record<string, number>> = {};
      for (const g of [12, 14, 16, 18, 21, 24, 27, 30, 33]) {
        out[g] = {};
        for (let a = -70; a <= 70; a += 10) out[g][a] = Math.round(lineClear(turn(back, a * RAD), g * RAD) * 10) / 10;
      }
      return out;
    },
    probe: () => ({
      line: { bearingFromBehindDeg: chosen.bearing, glideDeg: chosen.glide / RAD, clearM: Math.round(chosen.clear * 10) / 10 },
      started: !!start,
      leastOverGroundM: start ? Math.round(start.least * 10) / 10 : null,
      maxLiftM: start ? Math.round(Math.max(...start.lift) * 10) / 10 : null,
      carriedSpeed: start ? Math.round(start.vel.length() * 10) / 10 : null,
      end: endPose().lampAt,
    }),
  };
}
