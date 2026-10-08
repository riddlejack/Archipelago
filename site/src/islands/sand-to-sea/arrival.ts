// Sand to sea island: the arrival, behind `?arrive=1` (played once) and `?arriveAt=0..1` (held, for looking).
// One move of the camera from wherever the orbit stands down to the hill above the lighthouse where Jack stood on
// 6 April 2025, while the day goes to that evening: the sun sinks along its track to the record's dusk, the void
// becomes a dusk sky over a sea, the lamp comes on with its character (Fl(4) 20 s), and at the end the dark covers
// everything but the lamp, and his photograph (the room's first screen) comes up from under that dark.
// Everything is a function of one progress, 0..1 (MARKS below), so a held progress is the same picture every time.
//
// What is whose: the camera, the light, the dusk (a dome round the camera and a sea out to its horizon), the dark (a
// veil of the dusk's own colour between the scene and the lamp's light) and the beam are drawn here; the photograph is the page's (an <img> over the window, `object-fit: cover`),
// and the page is told its light through `onCover`. The camera's last pose is worked out from the photograph (its
// lens, and where its lamp sits in the frame), so the lamp in the picture is where the drawn lamp's flare was.
// (That puts the frame's centre 0.7 degrees under the horizon: the room's file has its sea horizon at mid-height.
// `?view=hill` in lab-page.ts stands 2.6 under, which is for the half-window comparison's crop, and would leave the
// lamp two degrees off this picture's.)
// The sun's track is a straight line in azimuth and elevation between the island's hour and the record's dusk
// (within a degree of the real path at these latitudes), and the light never goes under the ground: it goes out.
import * as THREE from 'three/webgpu';
import { cameraPosition, exp, mix, positionWorld, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { IslandContext } from '../types';
import { createBeam } from './lighthouse';

/** The photograph the arrival ends on, and what was measured in it (the file as the room shows it, 3200 x 2129). */
export const ARRIVAL_PHOTO = {
  src: '/photos/mallorca-20250406-013/3200.webp',
  aspect: 3200 / 2129,
  /** degrees across the frame (30 mm on the D7500, this crop) */
  acrossDeg: 41.7,
  /** the lamp's place in the frame, from the left and from the top (its sea horizon is at 0.498 from the top) */
  lamp: [0.4885, 0.3885] as [number, number],
};

/** Progress marks. The whole thing takes SECONDS. */
export const ARRIVAL_SECONDS = 7;
const MARKS = {
  cameraEnd: 0.92, // the camera is at rest on the hill (6.4 s)
  lightEnd: 0.85, // the sun is at the record's dusk (it crosses the horizon near 0.62)
  dome: [0.04, 0.42], // the dusk sky and sea come in round the island
  lamp: [0.52, 0.64], // the lamp comes on
  dark: [0.85, 0.925], // the dark comes over everything but the lamp's light
  flash: 0.93, // a beam is on the eye
  shafts: [0.925, 0.955], // the beams in the air go, before the photograph's sky is up (the flare stays)
  photo: [0.92, 1.0], // the photograph's own light comes up under the dark
  out: [0.95, 0.995], // what is drawn goes from the dark to nothing, under the photograph
};

type RGB = [number, number, number];
/** The dusk as shown, sRGB 0..255: overhead, 10 degrees up, on the horizon, the sea at the horizon and under the eye,
 *  and the glow over where the sun went. A: as the dome comes in; B: sunset; C: the blue hour; then the dark. */
const SKY: Record<'A' | 'B' | 'C', Record<'zen' | 'mid' | 'hor' | 'seaH' | 'seaD' | 'glow', RGB>> = {
  A: { zen: [17, 22, 32], mid: [26, 34, 50], hor: [52, 62, 80], seaH: [20, 30, 46], seaD: [9, 12, 18], glow: [150, 110, 80] },
  B: { zen: [20, 32, 58], mid: [44, 64, 98], hor: [120, 118, 124], seaH: [44, 62, 92], seaD: [16, 26, 44], glow: [236, 140, 72] },
  C: { zen: [34, 54, 88], mid: [40, 70, 108], hor: [62, 100, 136], seaH: [7, 36, 70], seaD: [3, 18, 38], glow: [96, 104, 128] },
};
/** The dark: the blue-black of his frame's sky taken down, not black. */
const DARK: RGB = [6, 13, 25];
const STOPS = ['zen', 'mid', 'hor', 'seaH', 'seaD', 'glow'] as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Eased at both ends, with no jolt in the speed either. */
const smoother = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const RAD = Math.PI / 180;

export interface ArrivalCover {
  progress: number;
  /** the photograph's own light, 0 (dark) to 1 (as he made it) */
  photo: number;
  /** nothing is drawn any more: the photograph alone */
  done: boolean;
  /** there was no move (the still tier, reduced motion): the photograph is simply shown */
  still: boolean;
}

export interface Arrival {
  readonly progress: number | null;
  /** Play it once from where the camera stands. False when the island is a still: the page shows the photograph. */
  play: () => boolean;
  /** Hold it at a progress, for looking. */
  hold: (p: number) => void;
  /** The page's part: called on every frame of the arrival with the photograph's light. */
  onCover: (fn: (c: ArrivalCover) => void) => void;
  /** For the checks: the path's least height over the ground, the pose now, where the lamp is in the window. */
  probe: () => Record<string, unknown>;
}

export interface ArrivalOptions {
  ctx: IslandContext;
  /** where he stood, eye height included; the lamp */
  vantage: THREE.Vector3;
  lamp: THREE.Vector3;
  /** the lantern's glow, 0..1 (lighthouse.ts) */
  lampGlow: { value: number };
  /** the record's dusk: the sun's compass azimuth and elevation, degrees, and the slab's up bearing */
  dusk: { azimuth: number; elevation: number };
  upBearing: number;
  /** the sand's and the veil's own uniforms, which hold the sun apart from the engine's light */
  sand: any;
  plumes: any;
  /** the road's centrelines in world metres, [x, y, z] (the long exposure's trails); may be empty */
  roads?: [number, number, number][][];
}

export function createArrival(o: ArrivalOptions): Arrival {
  const { ctx } = o;
  const P = ARRIVAL_PHOTO;

  // ---- the dusk round the camera: a sky over a sea out to the horizon, in six colours that the frame hook sets
  const U = {
    zen: uniform(new THREE.Vector3()), mid: uniform(new THREE.Vector3()), hor: uniform(new THREE.Vector3()),
    seaH: uniform(new THREE.Vector3()), seaD: uniform(new THREE.Vector3()), glow: uniform(new THREE.Vector3()),
    sunFlat: uniform(new THREE.Vector3(1, 0, 0)),
    dip: uniform(0), // the sine of the sea horizon's dip under the eye's level
    domeIn: uniform(0),
    seaIn: uniform(0),
    dark: uniform(0),
  };
  const ray = positionWorld.sub(cameraPosition).normalize();
  const h = ray.y.add(U.dip); // 0 on the sea horizon
  const sky = mix(mix(U.hor, U.mid, smoothstep(0.0, 0.16, h)), U.zen, smoothstep(0.1, 0.75, h));
  const sea = mix(U.seaH, U.seaD, smoothstep(0.0, 0.22, h.negate()));
  const toward = smoothstep(0.15, 1.0, vec3(ray.x, 0, ray.z).normalize().dot(U.sunFlat));
  const glow = toward.mul(toward).mul(exp(h.abs().mul(-8)));
  const dusk = mix(mix(sea, U.glow, glow.mul(0.3)), mix(sky, U.glow, glow.mul(0.9)), smoothstep(-0.0007, 0.0007, h));

  const domeMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, transparent: true });
  domeMaterial.colorNode = dusk;
  domeMaterial.opacityNode = U.domeIn;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(ctx.camera.far * 0.7, 48, 24), domeMaterial);
  dome.name = 'arrival dusk';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.visible = false;
  ctx.world.add(dome);

  // the sea of that dusk, from the island out to the horizon: one sheet at the sea's level, the dome's own colour
  // along each ray, so it has no edge against the dome; it lies over the stand-in sea and the slab's foot
  const seaMaterial = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, transparent: true });
  seaMaterial.colorNode = dusk;
  seaMaterial.opacityNode = U.seaIn;
  const seaSheet = new THREE.Mesh(new THREE.CircleGeometry(ctx.camera.far * 0.69, 64).rotateX(-Math.PI / 2), seaMaterial);
  seaSheet.name = 'arrival sea';
  seaSheet.renderOrder = ctx.order.water + 1;
  seaSheet.frustumCulled = false;
  seaSheet.visible = false;
  ctx.world.add(seaSheet);

  // the dark: a veil of the dusk's colour round the eye, over everything drawn but the lamp's light
  // (not the scene's fog: on this renderer the plain materials of the lighthouse came out of it unfogged)
  const veilMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false, transparent: true });
  veilMaterial.colorNode = dusk;
  veilMaterial.opacityNode = U.dark;
  const veil = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 12), veilMaterial);
  veil.name = 'arrival dark';
  veil.renderOrder = ctx.order.afterWater + 1;
  veil.frustumCulled = false;
  veil.visible = false;
  ctx.world.add(veil);

  // ---- the lamp's light in the air
  const beam = createBeam(o.lamp);
  beam.children.forEach((c) => { c.renderOrder = ctx.order.afterWater + 2; });
  beam.visible = false;
  ctx.world.add(beam);

  // ---- the long exposure's trails on the road, as the dusk comes: one lane warm white, the other red
  const trailGlow = uniform(0);
  let trailMesh: THREE.Mesh | null = null;
  if (o.roads?.length) {
    const pos: number[] = [], lane: number[] = [], idx: number[] = [];
    for (const line of o.roads) {
      if (line.length < 2) continue;
      const base = pos.length / 3;
      for (let i = 0; i < line.length; i++) {
        const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
        const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1;
        const px = -dz / n, pz = dx / n;
        // four vertices across: two lanes, each 1.1 m wide, 0.5 m either side of the centreline
        for (const [off, l] of [[-1.6, 0], [-0.5, 0], [0.5, 1], [1.6, 1]] as [number, number][]) {
          pos.push(line[i][0] + px * off, line[i][1] + 0.7, line[i][2] + pz * off);
          lane.push(l, off < -1 || off > 1 ? 1 : -1);
        }
        if (i < line.length - 1) {
          const k = base + i * 4;
          idx.push(k, k + 4, k + 1, k + 1, k + 4, k + 5, k + 2, k + 6, k + 3, k + 3, k + 6, k + 7);
        }
      }
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(lane, 2));
      g.setIndex(idx);
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const which = uv();
      m.colorNode = mix(vec3(1.0, 0.8, 0.46), vec3(0.9, 0.12, 0.04), which.x).mul(smoothstep(1.0, 0.15, which.y.abs())).mul(trailGlow);
      const trails = new THREE.Mesh(g, m);
      trails.name = 'arrival trails';
      trails.renderOrder = ctx.order.afterWater;
      trails.visible = false;
      ctx.world.add(trails);
      trailMesh = trails;
    }
  }

  // ---- state
  let progress: number | null = null;
  let held = false;
  let t0: number | null = null;
  let still = false;
  let done = false;
  const listeners: ((c: ArrivalCover) => void)[] = [];
  /** what stood before the arrival touched anything */
  let from: {
    pos: THREE.Vector3; target: THREE.Vector3; fov: number;
    sunA: number; sunH: number; sunColor: THREE.Color; sunIntensity: number;
    fillSky: THREE.Color; fillGround: THREE.Color; fillIntensity: number; exposure: number;
    voidCentre: THREE.Color; voidCorner: THREE.Color;
    veil: number; sparkle: number;
    p1: THREE.Vector3; p2: THREE.Vector3; lift: Float32Array; least: number;
  } | null = null;
  const placedSun = { a: 0, h: 0 };
  const duskA = (o.dusk.azimuth - o.upBearing) * RAD;
  const duskH = o.dusk.elevation * RAD;
  const fW = 0.5 / Math.tan((P.acrossDeg / 2) * RAD); // the lens's focal length in frame widths

  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const bezier = (s: number, out: THREE.Vector3) => {
    const f = from!, k = 1 - s;
    return out.set(0, 0, 0)
      .addScaledVector(f.pos, k * k * k).addScaledVector(f.p1, 3 * k * k * s)
      .addScaledVector(f.p2, 3 * k * s * s).addScaledVector(o.vantage, s * s * s);
  };

  /** The last pose: the photograph's lens for this window, aimed so that the lamp falls where the photograph's does. */
  const lastPose = () => {
    const aspect = ctx.camera.aspect;
    const fov = (2 * Math.atan(1 / (2 * fW * Math.max(aspect, P.aspect)))) / RAD;
    const tx = (P.lamp[0] - 0.5) / fW, ty = (0.5 - P.lamp[1]) / (P.aspect * fW);
    const d = v.copy(o.lamp).sub(o.vantage);
    const far = d.length();
    d.divideScalar(far);
    let yaw = Math.atan2(d.x, -d.z) - Math.atan(tx), pitch = Math.asin(d.y) - Math.atan(ty);
    const f = new THREE.Vector3();
    for (let it = 0; it < 6; it++) {
      f.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
      const r = v2.set(-f.z, 0, f.x).normalize(); // f x up
      const u = new THREE.Vector3().crossVectors(r, f);
      const along = d.dot(f);
      yaw += Math.atan(d.dot(r) / along) - Math.atan(tx);
      pitch += Math.atan(d.dot(u) / along) - Math.atan(ty);
    }
    f.set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw));
    return { fov, aim: f.multiplyScalar(far).add(o.vantage), pitch: pitch / RAD };
  };

  const begin = () => {
    if (from) return;
    const cam = ctx.camera;
    const pos = cam.position.clone();
    const target = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(ctx.rig.isFree ? 1500 : ctx.rig.dist).add(pos);
    const sd = ctx.sunDirection;
    // The path: a curve that leaves the orbit towards a point round behind the hill and above it, and comes down
    // onto the hill from there (steeply: the knoll's top is behind where he stood and 36 m higher).
    const P3 = o.vantage;
    const ahead = v.copy(o.lamp).sub(P3).setY(0).normalize();
    const behind = Math.atan2(-ahead.z, -ahead.x);
    let round = Math.atan2(pos.z - P3.z, pos.x - P3.x) - behind;
    round = ((round + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const r0 = Math.hypot(pos.x - P3.x, pos.z - P3.z);
    const b2 = behind + Math.max(-0.3, Math.min(0.3, round * 0.15));
    const p2 = new THREE.Vector3(P3.x + Math.cos(b2) * 380, P3.y + 450, P3.z + Math.sin(b2) * 380);
    const b1 = behind + round * 0.5, r1 = r0 * 0.5 + 200;
    const p1 = new THREE.Vector3(P3.x + Math.cos(b1) * r1, lerp(pos.y, p2.y, 0.45), P3.z + Math.sin(b1) * r1);
    from = {
      pos, target, fov: cam.fov,
      sunA: Math.atan2(sd.x, -sd.z), sunH: Math.asin(Math.max(-1, Math.min(1, sd.y))),
      sunColor: ctx.sun.color.clone(), sunIntensity: ctx.sun.intensity,
      fillSky: ctx.fill.color.clone(), fillGround: ctx.fill.groundColor.clone(), fillIntensity: ctx.fill.intensity,
      exposure: ctx.exposure, voidCentre: ctx.void.centre.clone(), voidCorner: ctx.void.corner.clone(),
      veil: o.plumes?.amount?.value ?? 1, sparkle: o.sand?.sparkle?.value ?? 1,
      p1, p2, lift: new Float32Array(0), least: Infinity,
    };
    placedSun.a = from.sunA;
    placedSun.h = from.sunH;
    // never through the ground: where the curve would come within its margin of the ground it is lifted, and the
    // lift is smoothed along the path so that it is a rise and not a kink
    const N = 200, lift = new Float32Array(N + 1), hw = ctx.slab.width / 2, hd = ctx.slab.depth / 2;
    const margin = (s: number) => 1.5 + 34 * Math.pow(1 - s, 0.7);
    for (let i = 1; i < N; i++) {
      const s = i / N, q = bezier(s, v);
      if (Math.abs(q.x) < hw && Math.abs(q.z) < hd) lift[i] = Math.max(0, ctx.heightAt(q.x, q.z) + margin(s) - q.y);
    }
    const wide = lift.slice();
    for (let i = 1; i < N; i++) for (let k = -4; k <= 4; k++) wide[i] = Math.max(wide[i], lift[Math.min(N, Math.max(0, i + k))]);
    for (let pass = 0; pass < 8; pass++) {
      const src = wide.slice();
      for (let i = 1; i < N; i++) wide[i] = (src[i - 1] + 2 * src[i] + src[i + 1]) / 4;
    }
    wide[0] = wide[N] = 0;
    from.lift = wide;
    for (let i = 1; i < N; i++) {
      const q = bezier(i / N, v);
      if (Math.abs(q.x) < hw && Math.abs(q.z) < hd) from.least = Math.min(from.least, q.y + wide[i] - ctx.heightAt(q.x, q.z));
    }
  };

  const liftAt = (s: number) => {
    const L = from!.lift, x = clamp01(s) * (L.length - 1), i = Math.min(L.length - 2, Math.floor(x)), f = x - i;
    return L[i] + (L[i + 1] - L[i]) * f;
  };

  const set = (name: (typeof STOPS)[number], rgb: RGB, exposure: number) => {
    (U[name].value as THREE.Vector3).fromArray(beforeToneMapping(rgb, exposure));
  };
  const shownColour = new THREE.Color();

  const apply = (p: number) => {
    const f = from!;
    const M = MARKS;

    // -- the camera
    const s = smoother(p / M.cameraEnd);
    const last = lastPose();
    const pos = bezier(s, v);
    pos.y += liftAt(s);
    const look = v2.copy(f.target).lerp(last.aim, smoother(s / 0.72));
    ctx.rig.setFree([pos.x, pos.y, pos.z], [look.x, look.y, look.z], lerp(f.fov, last.fov, smoother(s)));
    dome.position.copy(pos);
    veil.position.copy(pos);
    seaSheet.position.set(pos.x, 0.05, pos.z);

    // -- the sun, along its track from the island's hour to the record's dusk
    const w = lerp(clamp01(p / M.lightEnd), smoother(p / M.lightEnd), 0.6);
    const a = lerp(f.sunA, duskA, w), el = lerp(f.sunH, duskH, w);
    const elDeg = el / RAD;
    const lit = Math.max(el, 1 * RAD); // the light itself never goes under the ground: it goes out
    // The shadow map is redrawn only when the sun has gone a degree (about ten times a second while it is up, and
    // not at all once it is down); level ground is kept from stepping with it by the ratio of the two sines.
    const gone = Math.acos(Math.min(1, Math.sin(lit) * Math.sin(placedSun.h) + Math.cos(lit) * Math.cos(placedSun.h) * Math.cos(a - placedSun.a)));
    if (gone > 1 * RAD || p === 0) {
      placedSun.a = a;
      placedSun.h = lit;
    }
    ctx.sunDirection.set(Math.cos(placedSun.h) * Math.sin(placedSun.a), Math.sin(placedSun.h), -Math.cos(placedSun.h) * Math.cos(placedSun.a));
    const through = Math.pow(ss(-2, 30, elDeg), 1.3); // what the air lets through as the sun comes down
    ctx.sun.intensity = f.sunIntensity * through * (Math.sin(lit) / Math.sin(placedSun.h));
    ctx.sun.color.copy(f.sunColor).lerp(shownColour.setRGB(1, 0.74, 0.46), ss(26, 8, elDeg)).lerp(shownColour.setRGB(1, 0.45, 0.2), ss(9, 0, elDeg));
    const set1 = ss(0.35, 0.82, w), blue = ss(0.8, 1, w);
    ctx.fill.color.copy(f.fillSky).lerp(shownColour.setRGB(0.62, 0.62, 0.82), set1).lerp(shownColour.setRGB(0.28, 0.42, 0.8), blue);
    ctx.fill.groundColor.copy(f.fillGround).lerp(shownColour.setRGB(0.3, 0.24, 0.2), set1).lerp(shownColour.setRGB(0.04, 0.06, 0.1), blue);
    ctx.fill.intensity = lerp(f.fillIntensity, 0.2, blue); // the sky's own light stays through the sunset and goes in the blue hour
    const exposure = f.exposure * lerp(1, 1.1, w);
    ctx.exposure = exposure;
    // the sand and the veil hold the sun themselves
    const sunNow = v2.set(Math.cos(lit) * Math.sin(a), Math.sin(lit), -Math.cos(lit) * Math.cos(a));
    o.sand?.sun?.value.copy(sunNow);
    if (o.sand?.sparkle) o.sand.sparkle.value = f.sparkle * through;
    o.plumes?.sun?.value.copy(sunNow);
    if (o.plumes?.amount) o.plumes.amount.value = f.veil * (1 - ss(0.3, 0.78, w));
    U.sunFlat.value.set(Math.sin(a), 0, -Math.cos(a));

    // -- the dusk round the island, the dark, and what is left at the very end
    const dark = ss(M.dark[0], M.dark[1], p);
    const out = 1 - ss(M.out[0], M.out[1], p);
    const ab = ss(0.25, 0.82, w), bc = ss(0.82, 1, w);
    for (const name of STOPS) {
      const c = lerp3(lerp3(lerp3(SKY.A[name], SKY.B[name], ab), SKY.C[name], bc), DARK, dark);
      set(name, [c[0] * out, c[1] * out, c[2] * out], exposure);
    }
    U.domeIn.value = ss(M.dome[0], M.dome[1], p);
    U.seaIn.value = ss(M.dome[0] + 0.06, M.dome[1] + 0.06, p);
    U.dark.value = dark;
    U.dip.value = Math.sqrt((2 * Math.max(0, ctx.camera.position.y)) / 6371000);
    const round = ss(0, 0.5, p);
    ctx.void.centre.copy(f.voidCentre).lerp(shownColour.setRGB(14 / 255, 22 / 255, 36 / 255, THREE.SRGBColorSpace), round);
    ctx.void.corner.copy(f.voidCorner).lerp(shownColour.setRGB(6 / 255, 10 / 255, 18 / 255, THREE.SRGBColorSpace), round);

    // -- the lamp: lit from the dusk, its four beams turning so that one is on the eye as the dark is whole
    const on = ss(M.lamp[0], M.lamp[1], p);
    const angle = Math.atan2(o.vantage.z - o.lamp.z, o.vantage.x - o.lamp.x) + beam.turn * (p - M.flash) * ARRIVAL_SECONDS;
    const flash = p >= M.flash ? 1 : beam.onEye(ctx.camera.position, angle);
    beam.beamUniforms.angle.value = angle;
    beam.beamUniforms.power.value = on * 0.075 * (1 - ss(M.shafts[0], M.shafts[1], p));
    beam.beamUniforms.flare.value = on * (0.05 + 0.95 * flash) * out;
    o.lampGlow.value = on * Math.min(1, 0.22 + flash);
    trailGlow.value = ss(0.5, 0.85, w) * 0.8;
    // nothing is drawn that shows nothing (each comes in from 0, so there is no step when it starts to be drawn)
    dome.visible = U.domeIn.value > 0 && out > 0;
    seaSheet.visible = U.seaIn.value > 0 && dark < 1;
    veil.visible = dark > 0;
    beam.visible = on > 0 && out > 0;
    if (trailMesh) trailMesh.visible = trailGlow.value > 0 && dark < 1;

    const cover: ArrivalCover = { progress: p, photo: ss(M.photo[0], M.photo[1], p), done: p >= 1, still: false };
    for (const fn of listeners) fn(cover);
  };

  ctx.onFrame((_dt, t) => {
    if (progress === null || done) return;
    if (!held) {
      if (t0 === null) t0 = t;
      progress = clamp01((t - t0) / ARRIVAL_SECONDS);
    }
    apply(progress);
    if (!held && progress >= 1) done = true;
  });

  return {
    get progress() { return progress; },
    play: () => {
      if (ctx.governor.spec.still) {
        still = true;
        const cover: ArrivalCover = { progress: 1, photo: 1, done: true, still };
        for (const fn of listeners) fn(cover);
        return false;
      }
      begin();
      held = false;
      done = false;
      t0 = null;
      progress = 0;
      return true;
    },
    hold: (p: number) => {
      begin();
      held = true;
      done = false;
      progress = clamp01(p);
      ctx.requestFrame();
    },
    onCover: (fn) => { listeners.push(fn); },
    probe: () => {
      const cam = ctx.camera;
      const ndc = o.lamp.clone().project(cam);
      return {
        progress, still, done, leastOverGround: from?.least ?? null,
        position: cam.position.toArray().map((x) => Math.round(x * 10) / 10), fov: cam.fov,
        overGround: cam.position.y - ctx.heightAt(cam.position.x, cam.position.z),
        lampInWindow: [(ndc.x * 0.5 + 0.5), (0.5 - ndc.y * 0.5)],
        lastPitch: lastPose().pitch, sun: [placedSun.a / RAD, placedSun.h / RAD], sunIntensity: ctx.sun.intensity,
      };
    },
  };
}
