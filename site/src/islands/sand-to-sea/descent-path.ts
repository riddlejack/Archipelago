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
// under it, and since round nine beside it too: it keeps the ground its margin away all round the eye, not only
// beneath, so a flight that swings off a cliff's lip toward that line stays over the lip and does not slide past the
// face (from Jack's review-9 start view it hung 3.3 m off the cape's northern face; `?s2sdesc=old`). The orbit's own speed when Enter is pressed is carried in and dies away in a third of a second
// (as the engine's own flight does), so nothing stops dead at the start; the end is at rest.
//
// The flight starts from the free eye as Enter finds it (`From`: where it stands, its heading and its pitch; until
// the engine hands that pose in, it is read off the camera itself on the last frame before the flight), looking
// where it looks. The view is a heading and a pitch, eased (in the first 55% of the flight) from the eye's own to
// the line to the lighthouse from wherever the camera is by then, the heading the short way round; from there on the
// view follows that line to the end. (It used to ease a point looked at, from the orbit's centre to the lighthouse;
// with the free eye that point is the surface at the window's centre, which can be a metre off or behind, and the
// view whipped at 387 to 2,400 degrees a second, and 96 degrees in one frame from under the ground. October 9.)
//
// The last pose is his lens, aimed so the lamp falls where the room will show it a moment later: the room's arrival
// clears the dark off his photograph covering the window, centred, holds it there and then moves it into its place
// (Room.astro, the arrival; since October 16, after Jack's review 9 noted it did not fill the window first), so the
// lamp's last flare stands where that full-screen photograph puts its lamp, at every window size. Until then
// (`?arrival=old`) it fell where the room's column shows it: at Jack's window size (wider than 960 px) right of
// its rail (Room.astro: --rail clamp(260px, 24vw, 340px)), cover-cropped at object-position 58% 50% (measured on
// the built room at 2000 x 1200: the lamp at x 1137, y 466 CSS px); narrower, the frame covered the window.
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
/** An angle (radians) brought into (-pi, pi]. */
const wrapPi = (a: number) => {
  const w = a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
  return w === -Math.PI ? Math.PI : w;
};
/** The view's heading and pitch (radians, the engine's: heading 0 looks toward -z, positive turns the view toward
 *  -x; the pitch up positive) of a direction. */
const facing = (d: THREE.Vector3): [number, number] => [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))];
/** No speed and no acceleration at either end. */
export const glide = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** The travel's ease: glide on t^0.82, so the speed peaks a little early and the landing is long and soft
 *  (still no speed and no acceleration at either end). */
export const travel = (p: number) => glide(Math.pow(clamp01(p), 0.82));
/** The share of the flight in which the view turns from the eye's own to the line to the lighthouse. */
const TURN_P = 0.55;
/** The view's turn, 0 to 1 over the flight's progress (no speed and no acceleration at either end). */
const turnAt = (p: number) => glide(p / TURN_P);
/** The carried speed dies away over about this long, s (the engine's flight: TAU_CARRY). */
const TAU = 0.35;

/** `?arrival=old` (on this page or a room, kept for the visit in sessionStorage; `?arrival=new` undoes it, the same
 *  switch as Room.astro's arrival): the last pose puts the lamp where the room's column shows it, as before October 16. */
export const OLD_ARRIVAL = (() => {
  try {
    const asked = new URLSearchParams(location.search).get('arrival');
    if (asked) sessionStorage.setItem('island-arrival-switch', asked);
    return (asked ?? sessionStorage.getItem('island-arrival-switch')) === 'old';
  } catch {
    return false;
  }
})();

/** `?s2sdesc=old` (kept for the visit in sessionStorage; `?s2sdesc=new` undoes it): the lift keeps its margin over the
 *  ground beneath the eye only, as before round nine (the flight could hang beside a cliff's face). */
const OLD_PATH = (() => {
  try {
    const asked = new URLSearchParams(location.search).get('s2sdesc');
    if (asked) sessionStorage.setItem('island-s2sdesc-switch', asked);
    return (asked ?? sessionStorage.getItem('island-s2sdesc-switch')) === 'old';
  } catch {
    return false;
  }
})();

/** Where the room's arrival puts the lamp, as a share of the window from the left and the top, and the lens
 *  (vertical field of view, degrees) that shows his frame at that scale in this window: his photograph covering the
 *  window, centred (Room.astro's arrival lays the room's opener so under the dark, then moves it into its place).
 *  With `column` (or `?arrival=old`), where the room's column shows it: right of its rail on a window 960 px or
 *  wider, cover-cropped at object-position 58% 50%. */
export function roomFrame(width: number, height: number, column = OLD_ARRIVAL): { lamp: [number, number]; fov: number } {
  const P = PHOTO;
  const rail = column && width >= 960 ? Math.min(340, Math.max(260, width * 0.24)) : 0;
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

/** The free eye as Enter finds it: where it stands and where it looks (degrees, the engine's: heading 0 looks toward
 *  -z, positive turns the view toward -x; the pitch up positive), and its lens when known. */
export interface From {
  position: [number, number, number];
  heading: number;
  pitch: number;
  fov?: number;
}

export interface DescentPath {
  /** The flight's length, s (the engine's `seconds`). */
  readonly seconds: number;
  /** The camera at progress p (the contract's `descent.path`). Captures where it starts on the first call: `from`,
   *  the eye at Enter, or (until the engine hands it in) the camera itself as it stood on the last frame before. */
  pose: (p: number, from?: From) => Pose;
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

  // ---- where the camera stands before the flight, and where it looks (recorded every frame outside one)
  const now = { pos: new THREE.Vector3(), heading: 0, pitch: 0, fov: 30, vel: new THREE.Vector3(), at: -1, seen: false };
  const lastPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let start: {
    pos: THREE.Vector3; fov: number; vel: THREE.Vector3;
    rho: number; phi: number; h: number; aim: THREE.Vector3; fovEnd: number; lift: Float32Array; least: number;
    /** the view at the start (radians), the line to the lighthouse's heading along the flight (unwrapped, by
     *  progress), and the whole turns added to it so that the view turns the short way round */
    yaw0: number; pitch0: number; track: Float64Array; wind: number; turnDeg: number; peakDegS: number;
  } | null = null;
  /** The camera itself, as it stood on the last frame before the flight (or now, if no frame was recorded). */
  const cameraFrom = (): From => {
    if (now.seen) return { position: [now.pos.x, now.pos.y, now.pos.z], heading: now.heading, pitch: now.pitch, fov: now.fov };
    const cam = ctx.camera;
    cam.getWorldDirection(look);
    const [h, pt] = facing(look);
    return { position: [cam.position.x, cam.position.y, cam.position.z], heading: h / RAD, pitch: pt / RAD, fov: cam.fov };
  };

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

  const begin = (from: From, held: boolean) => {
    const pos = new THREE.Vector3().fromArray(from.position);
    // a speed only from a run of frames just before (a jump of the view, or a held look, carries none)
    const fresh = !held && now.seen && performance.now() - now.at < 250;
    const vel = fresh ? now.vel.clone() : new THREE.Vector3();
    if (vel.length() > 400) vel.setLength(400);
    const rel = pos.clone().sub(V);
    const rho = Math.hypot(rel.x, rel.z);
    let phi = Math.atan2(rel.x * across.x + rel.z * across.z, rel.x * B.x + rel.z * B.z); // from B toward `across`
    if (phi > Math.PI) phi -= 2 * Math.PI;
    const e = endPose();
    start = {
      pos, fov: from.fov ?? ctx.camera.fov, vel, rho, phi, h: rel.y, aim: e.aim, fovEnd: e.fov, lift: new Float32Array(0), least: Infinity,
      yaw0: from.heading * RAD, pitch0: Math.max(-89.9, Math.min(89.9, from.pitch)) * RAD, track: new Float64Array(0), wind: 0, turnDeg: 0, peakDegS: 0,
    };
    // never through the ground or the lighthouse: where the flight would come within its margin of either, it is
    // lifted, and the lift is smoothed along the path so that it is a rise and not a kink. The margin is kept from the
    // ground beside the eye as well as beneath it (a ball of that radius round the eye, cleared by lifting it), so the
    // flight does not drop off a cliff's lip and slide past its face (round nine, review 9's start view: the flight left
    // the cape's top for the sea side and hung 3.3 m off the northern face at progress 0.28; `?s2sdesc=old`). From an
    // eye nearer the ground than the margin (his start view stands 3 m off it), the margin grows from the eye's own
    // clearance to the full one by S_IN of the travel (about a fifth of the flight), so the flight rises off the ground
    // as it sets out and does not spring 27 m up in its first half second (77 m/s, before round nine).
    const N = 240, lift = new Float32Array(N + 1);
    const full = (s: number) => 1.0 + 30 * Math.pow(1 - s, 0.7);
    const S_IN = 0.15;
    let own = full(0);
    if (!OLD_PATH) {
      for (let dx = -own; dx <= own; dx += 1) {
        for (let dz = -own; dz <= own; dz += 1) {
          own = Math.min(own, Math.hypot(dx, dz, Math.max(0, pos.y - groundAt(pos.x + dx, pos.z + dz))));
        }
      }
      own = Math.max(1, own);
    }
    const margin = (s: number) => (own >= full(0) ? full(s) : own + (full(s) - own) * glide(s / S_IN));
    for (let i = 1; i < N; i++) {
      const s = i / N, q = raw(s, s * T, v);
      const m = margin(s);
      let need = groundAt(q.x, q.z) + m - q.y;
      if (!OLD_PATH) {
        const step = Math.max(1, m / 7);
        for (let dx = -m; dx <= m; dx += step) {
          for (let dz = -m; dz <= m; dz += step) {
            const r2 = dx * dx + dz * dz;
            if (r2 < m * m) need = Math.max(need, groundAt(q.x + dx, q.z + dz) + Math.sqrt(m * m - r2) - q.y);
          }
        }
      }
      for (const bx of o.boxes ?? []) {
        if (q.x > bx[0] - 6 && q.x < bx[3] + 6 && q.z > bx[2] - 6 && q.z < bx[5] + 6) need = Math.max(need, bx[4] + 6 - q.y);
      }
      lift[i] = Math.max(0, need);
    }
    const wide = lift.slice();
    // (wider and softer since round nine: the lift off a lip comes and goes over about a second, not a fifth of one)
    const reach = OLD_PATH ? 5 : 10, passes = OLD_PATH ? 10 : 40;
    for (let i = 1; i < N; i++) for (let k = -reach; k <= reach; k++) wide[i] = Math.max(wide[i], lift[Math.min(N, Math.max(0, i + k))]);
    for (let pass = 0; pass < passes; pass++) {
      const src = wide.slice();
      for (let i = 1; i < N; i++) wide[i] = (src[i - 1] + 2 * src[i] + src[i + 1]) / 4;
    }
    wide[0] = wide[N] = 0;
    start.lift = wide;
    for (let i = 1; i < N; i++) {
      const s = i / N, q = raw(s, s * T, v);
      start.least = Math.min(start.least, q.y + wide[i] - groundAt(q.x, q.z));
    }
    // the view: the heading of the line to the lighthouse from where the camera is at each step of the flight (kept
    // unbroken across the back, so it is one continuous angle), and the whole turns added to it so that the eased view
    // turns the short way round: of the ways that turn by under a turn and a half, the one whose fastest step is least
    const M = 390, track = new Float64Array(M + 1), tilt = new Float64Array(M + 1);
    for (let k = 0; k <= M; k++) {
      const [hk, pk] = facing(look.copy(e.aim).sub(place(k / M, v)));
      track[k] = k ? track[k - 1] + wrapPi(hk - track[k - 1]) : hk;
      tilt[k] = pk;
    }
    const S = start;
    const near = S.yaw0 + wrapPi(track[0] - S.yaw0) - track[0];
    const f0 = new THREE.Vector3(), f1 = new THREE.Vector3();
    let best = Infinity;
    for (const c of [near - 2 * Math.PI, near, near + 2 * Math.PI]) {
      let peak = 0;
      for (let k = 0; k <= M; k++) {
        const w = turnAt(k / M);
        f1.copy(f0);
        ahead(S.yaw0 + (track[k] + c - S.yaw0) * w, S.pitch0 + (tilt[k] - S.pitch0) * w, f0);
        if (k) peak = Math.max(peak, Math.acos(Math.min(1, f0.dot(f1))) / RAD / (T / M));
      }
      if (peak < best - 1e-6) { best = peak; S.wind = c; }
    }
    S.track = track;
    S.peakDegS = best;
    S.turnDeg = (track[Math.round(TURN_P * M)] + S.wind - S.yaw0) / RAD;
  };

  const liftAt = (s: number) => {
    const Lf = start!.lift, x = clamp01(s) * (Lf.length - 1), i = Math.min(Lf.length - 2, Math.floor(x)), f = x - i;
    return Lf[i] + (Lf[i + 1] - Lf[i]) * f;
  };
  /** The camera's place at progress p: the flight with its lift. */
  const place = (p: number, out: THREE.Vector3) => {
    const s = travel(p);
    raw(s, p * T, out);
    out.y += liftAt(s);
    return out;
  };
  /** The line of sight for a heading and a pitch (radians). */
  const ahead = (h: number, pt: number, out: THREE.Vector3) => out.set(-Math.sin(h) * Math.cos(pt), Math.sin(pt), -Math.cos(h) * Math.cos(pt));

  let beginMs = 0;
  const pose = (p: number, from?: From): Pose => {
    if (!start) {
      const t0 = performance.now();
      begin(from ?? cameraFrom(), p > 0.02);
      beginMs = performance.now() - t0;
    }
    const S = start!;
    const pos = place(p, v);
    // the view turns from the eye's own to the line to the lighthouse in the first 55% (so it leads the travel), the
    // short way round, and then follows that line (the lighthouse grows in the window) to the last aim
    const [hk, pk] = facing(look.copy(S.aim).sub(pos));
    const x = clamp01(p) * (S.track.length - 1), i = Math.min(S.track.length - 2, Math.floor(x));
    const along = S.track[i] + (S.track[i + 1] - S.track[i]) * (x - i);
    const w = turnAt(p);
    const heading = S.yaw0 + (along + wrapPi(hk - along) + S.wind - S.yaw0) * w;
    const pitch = S.pitch0 + (pk - S.pitch0) * w;
    const target = ahead(heading, pitch, look.clone()).multiplyScalar(S.aim.distanceTo(pos)).add(pos);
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
      cam.getWorldDirection(look);
      [now.heading, now.pitch] = facing(look).map((a) => a / RAD) as [number, number];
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
      path: OLD_PATH ? 'old' : 'new',
      beginMs: Math.round(beginMs * 10) / 10,
      line: { bearingFromBehindDeg: chosen.bearing, glideDeg: chosen.glide / RAD, clearM: Math.round(chosen.clear * 10) / 10 },
      started: !!start,
      leastOverGroundM: start ? Math.round(start.least * 10) / 10 : null,
      maxLiftM: start ? Math.round(Math.max(...start.lift) * 10) / 10 : null,
      carriedSpeed: start ? Math.round(start.vel.length() * 10) / 10 : null,
      from: start ? { position: start.pos.toArray().map((x) => Math.round(x * 100) / 100), heading: Math.round((start.yaw0 / RAD) * 10) / 10, pitch: Math.round((start.pitch0 / RAD) * 10) / 10 } : null,
      turnDeg: start ? Math.round(start.turnDeg * 10) / 10 : null,
      peakTurnDegS: start ? Math.round(start.peakDegS * 10) / 10 : null,
      vantage: V.toArray().map((x) => Math.round(x * 100) / 100),
      lamp: L.toArray().map((x) => Math.round(x * 100) / 100),
      end: endPose().lampAt,
    }),
  };
}
