// Australia's door (the manual in types.ts, DESCENT): where he stood for the cover photograph, and the cover that
// closes over the arrival, spray and haze off the surf.
//
// The vantage, solved from the four stacks in the cover against VCDEM 2021 to 8 px RMS (pipeline/australia_vantage/
// solve.json): GDA94 -38.664013, 143.104053, about 12 m back from the brink; the eye 49.87 m AHD, 1.45 m above the
// survey's clifftop; the optical axis on bearing 292.85 at pitch -6.47, but his frame is a crop whose centre looks
// along 295.71 at -6.71, and the camera looks there so the arrival is framed as his photograph is; the pinhole
// equivalent of his lens at the frame's centre, 29.3 degrees vertically; roll 0 for the spray; on the cut his frame's
// roll (the solve's 1.23, Lightroom's crop rotation included: it is in the published frame the room shows), which with
// his lens puts the horizon within about a pixel of his once the dome's horizon dips for the eye's height (asked). In a slab of bearing 40 a bearing B points along (sin(B - 40), -cos(B - 40)).
//   ?cut=lookout  the vantage itself: x 361.55, z -116.76 (the bake's own lat/lon mapping; x 399.05, z -161.76 on the
//                 October cut, before it grew inland on November 6), y 49.87: the foot of the timber steps, where the
//                 boardwalk to the lookout starts (lookout.ts).
//   ?cut=near     the slab ends 323 m short of the vantage, so the camera stands on his line of sight where it
//                 enters that slab, 330 m from his eye: 12.45 m over the beach at x 253.7, z -74.5, looking the same way.
// The target is 300 m along the axis.
//
// The cover, in the order it arrives (progress is the descent's clock, 0 to 1):
//   from 0.55  a bank of spray stands up over the surf and the beach: soft puffs in the world between the
//              vantage and the stacks, the farthest first, each rising and drifting on the wind, hidden by the
//              cliffs and the stacks in front of them, so the far coast pales before the near one does;
//   from 0.70  the camera is in it: a veil over the whole window that thickens from below in billows;
//   at 1       the window is one colour, 209,223,236: the photograph's own sky just above the sea's horizon.
// Everything is drawn in colours found by inverting the tone curve (renderer.ts), so they come out as stated.
import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, MeshBasicNodeMaterial, PlaneGeometry, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, float, length, mix, positionWorld, screenUV, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { IslandContext, IslandDescent, TslNode } from '../types';

/** The cover at progress 1, as shown. */
export const COVER_SRGB = [209, 223, 236];
const COVER_HEX = '#d1dfec';
/** Spray in the sun, and in its own shade. */
const LIT_SRGB = [246, 248, 248];
const SHADE_SRGB = [178, 198, 216];

const PUFFS = 64;
const VEIL_FROM = 0.7;

/** A tileable noise, 128 x 128: four octaves of smoothed lattice noise in each of two channels. */
function noiseTexture(): DataTexture {
  const n = 128;
  const data = new Uint8Array(n * n * 4);
  let seed = 20260317;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let ch = 0; ch < 2; ch++) {
    const sum = new Float32Array(n * n);
    let amp = 0.5;
    for (const period of [4, 8, 16, 32]) {
      const lattice = Float32Array.from({ length: period * period }, rand);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = (i / n) * period;
          const y = (j / n) * period;
          const x0 = Math.floor(x);
          const y0 = Math.floor(y);
          const fx = x - x0;
          const fy = y - y0;
          const sx = fx * fx * (3 - 2 * fx);
          const sy = fy * fy * (3 - 2 * fy);
          const at = (a: number, b: number): number => lattice[(b % period) * period + (a % period)];
          const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
          const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
          sum[j * n + i] += (top + (bottom - top) * sy) * amp;
        }
      }
      amp /= 2;
    }
    // spread over the whole range: the sum sits between about 0.2 and 0.75
    for (let k = 0; k < n * n; k++) data[k * 4 + ch] = Math.round(255 * Math.min(1, Math.max(0, (sum[k] / 0.9375 - 0.2) / 0.6)));
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.name = 'australia spray noise';
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** What the cover is drawn with, made at the first call (mount). Returns the per-frame update. */
function makeCover(ctx: IslandContext, spec: IslandDescent): (progress: number) => void {
  const [px, , pz] = spec.position;
  const eyeY = spec.eye !== undefined ? ctx.heightAt(px, pz) + spec.eye : spec.position[1];
  // along the line of sight on the ground, and across it
  const sight = new Vector3(spec.target[0] - px, 0, spec.target[2] - pz).normalize();
  const across = new Vector3(-sight.z, 0, sight.x);

  const noise = noiseTexture();
  ctx.onDispose(() => noise.dispose());
  const linear = (srgb: number[]): Vector3 => new Vector3().fromArray(beforeToneMapping(srgb, ctx.exposure));
  const coverColour = uniform(linear(COVER_SRGB));
  const lit = uniform(linear(LIT_SRGB));
  const shade = uniform(linear(SHADE_SRGB));
  const progress = uniform(0);
  const time = uniform(0);
  const right = uniform(new Vector3(1, 0, 0));
  const up = uniform(new Vector3(0, 1, 0));
  const aspect = uniform(1);
  /** the camera's heading and pitch, so the veil's billows slide as it turns instead of riding on the glass */
  const turn = uniform(new Vector2());

  // ---- the bank: puffs in the world, each a square that faces the camera
  let seed = 4021;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const centre = new Float32Array(PUFFS * 4 * 3);
  const corner = new Float32Array(PUFFS * 4 * 2);
  const puff = new Float32Array(PUFFS * 4 * 4);
  const floor = new Float32Array(PUFFS * 4);
  const index = new Uint16Array(PUFFS * 6);
  const reach = 540;
  for (let i = 0; i < PUFFS; i++) {
    // a few round the lookout at the eye's height; the rest over the sea and the beach, out to the stacks and
    // past them, and never beyond the slab (a puff out in the void is smoke, not spray)
    const round = i < 8;
    let along = 0;
    let x = px;
    let z = pz;
    for (let tries = 0; tries < 24; tries++) {
      along = round ? -20 + 80 * rand() : 30 + reach * Math.pow(rand(), 1.3);
      const side = (rand() - 0.5) * (70 + 0.9 * Math.abs(along));
      x = px + sight.x * along + across.x * side;
      z = pz + sight.z * along + across.z * side;
      const inside = Math.abs(x) < ctx.slab.width / 2 - 8 && Math.abs(z) < ctx.slab.depth / 2 - 8;
      if (inside && (round || ctx.heightAt(x, z) < 8)) break;
    }
    const far = Math.max(0, along) / reach;
    const y = round ? eyeY - 12 + 30 * rand() : 4 + eyeY * 0.75 * Math.pow(rand(), 1.6);
    const size = 26 + 55 * far + 30 * rand();
    // the farthest stand up first
    const on = 0.55 + 0.2 * (1 - far) + 0.05 * rand();
    const su = rand();
    const sv = rand();
    for (let c = 0; c < 4; c++) {
      const v = i * 4 + c;
      centre.set([x, y, z], v * 3);
      corner.set([c & 1 ? 1 : -1, c & 2 ? 1 : -1], v * 2);
      puff.set([size, on, su, sv], v * 4);
      floor[v] = Math.max(0, ctx.heightAt(x, z));
    }
    index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(centre, 3));
  geometry.setAttribute('corner', new BufferAttribute(corner, 2));
  geometry.setAttribute('puff', new BufferAttribute(puff, 4));
  geometry.setAttribute('floor', new BufferAttribute(floor, 1));
  geometry.setIndex(new BufferAttribute(index, 1));

  const at: TslNode = attribute('position', 'vec3');
  const cornerAt: TslNode = attribute('corner', 'vec2');
  const puffAt: TslNode = attribute('puff', 'vec4');
  const size: TslNode = puffAt.x;
  const born: TslNode = progress.sub(puffAt.y).max(0);
  const bankMaterial = new MeshBasicNodeMaterial();
  bankMaterial.name = 'australia spray bank';
  // it rises as it thickens: 45 m for the whole of the descent's clock
  bankMaterial.positionNode = at
    .add(right.mul(cornerAt.x.mul(size)))
    .add(up.mul(cornerAt.y.mul(size)))
    .add(uniform(new Vector3(0, 45, 0)).mul(born));
  const wind: TslNode = vec2(time.mul(0.021), time.mul(-0.012));
  const grain: TslNode = texture(noise, cornerAt.mul(0.31).add(puffAt.zw).add(wind));
  const fine: TslNode = texture(noise, cornerAt.mul(0.83).add(puffAt.wz).sub(wind.mul(1.7)));
  const body: TslNode = grain.r.mul(0.65).add(fine.g.mul(0.35));
  // soft to its rim, and ragged: the noise eats the rim before the middle
  const soft: TslNode = smoothstep(1, 0.15, length(cornerAt));
  const cloud: TslNode = smoothstep(0.18, 0.75, soft.mul(body.mul(1.3).add(0.25)));
  // a puff the camera is inside would show its square as it passes the lens: it thins out near the eye
  const near: TslNode = smoothstep(size.mul(0.3), size.mul(1.0), length(at.sub(cameraPosition)));
  bankMaterial.colorNode = mix(shade, lit, cornerAt.y.mul(0.3).add(0.42).add(fine.r.sub(0.5).mul(0.6)).clamp(0, 1));
  // and thins out toward the sea (or the ground) under it, so its square never meets the water in a straight line
  const floorAt: TslNode = attribute('floor', 'float');
  const lifted: TslNode = smoothstep(floorAt.add(0.5), floorAt.add(16), positionWorld.y);
  bankMaterial.opacityNode = cloud.mul(near).mul(lifted).mul(smoothstep(0, 0.2, born)).mul(0.62);
  bankMaterial.transparent = true;
  bankMaterial.depthWrite = false;
  bankMaterial.fog = false;
  const bank = new Mesh(geometry, bankMaterial);
  bank.name = 'australia spray bank';
  bank.frustumCulled = false;
  bank.renderOrder = ctx.order.afterWater + 20;
  bank.visible = false;
  ctx.world.add(bank);

  // ---- the veil: the spray the camera is in, over the whole window
  const veilMaterial = new MeshBasicNodeMaterial();
  veilMaterial.name = 'australia spray veil';
  const closing: TslNode = progress.sub(VEIL_FROM).div(1 - VEIL_FROM).clamp(0, 1);
  const frame: TslNode = screenUV.mul(vec2(aspect, 1));
  const rising: TslNode = vec2(time.mul(0.017), time.mul(0.045));
  const billow: TslNode = texture(noise, frame.mul(0.42).add(turn).add(rising)).r;
  const wisp: TslNode = texture(noise, frame.mul(1.15).add(turn.mul(1.8)).add(rising.mul(1.9))).g;
  // thicker low in the window (it comes up off the surf), 0 to 1
  const thick: TslNode = billow.mul(0.6).add(wisp.mul(0.25)).add(screenUV.y.mul(0.15));
  // at closing 1 this is 1 everywhere whatever the noise; at 0 it is 0 everywhere
  veilMaterial.opacityNode = smoothstep(0, 1, closing.mul(1.9).sub(float(1).sub(thick).mul(0.9)));
  // where it is thin it is sunlit spray, and it settles to the cover's colour as it closes
  veilMaterial.colorNode = mix(mix(lit, coverColour, 0.55), coverColour, smoothstep(0.35, 1, closing));
  veilMaterial.transparent = true;
  veilMaterial.depthWrite = false;
  veilMaterial.depthTest = false;
  veilMaterial.fog = false;
  const veil = new Mesh(new PlaneGeometry(2, 2), veilMaterial);
  veil.name = 'australia spray veil';
  veil.frustumCulled = false;
  veil.renderOrder = ctx.order.afterWater + 30;
  veil.visible = false;
  ctx.world.add(veil);

  const forward = new Vector3();
  const began = performance.now();
  return (p: number): void => {
    progress.value = p;
    bank.visible = p > 0.55;
    veil.visible = p > VEIL_FROM;
    if (p <= 0.55) return;
    const cam = ctx.camera;
    time.value = (performance.now() - began) / 1000;
    aspect.value = cam.aspect;
    const e = cam.matrixWorld.elements;
    right.value.set(e[0], e[1], e[2]);
    up.value.set(e[4], e[5], e[6]);
    forward.set(-e[8], -e[9], -e[10]);
    turn.value.set(Math.atan2(forward.x, forward.z) * 1.4, -Math.asin(Math.max(-1, Math.min(1, forward.y))) * 1.4);
    // the veil stands just past the near plane and is far larger than the window
    const d = cam.near * 3;
    const half = d * Math.tan((cam.fov * Math.PI) / 360) * 3;
    veil.position.copy(cam.position).addScaledVector(forward, d);
    veil.quaternion.copy(cam.quaternion);
    veil.scale.set(half * cam.aspect, half, 1);
    veil.updateMatrixWorld();
  };
}

/** His cover and his camera for it, for the cut (the manual, DESCENT, THE CUT): the solve's focal length and principal
 *  point on the 3200 px rendition (pipeline/australia_vantage/solve.json). Its lens is a strong pincushion (k1 0.99,
 *  Lightroom's manual distortion +60) that a pinhole frame cannot hold: registered with k and centre alone, the stacks and
 *  the horizon land within about 10 CSS px at 2000 x 1200 but the clifftop at the right about 75 px low (with his lens
 *  applied to the frame, about 15). The engine draws his lens on a cut's last frame (r4-engine-lens, E5: the clifftop
 *  at the right -2 to -7 px with it, +57 to +60 without), so the cut is the default (his review 5: no cloud);
 *  `?arrival=cover` plays the spray, `?lens=off` the pinhole frame. */
/** Where he stood for the cover on the lookout cut: his eye (x, y, z), over the boardwalk's first deck (lookout.ts). */
export const VANTAGE: [number, number, number] = [361.55, 49.87, -116.76];
/** (the cliff lane's wrap-up, November 21, 2026) THE GREEN IN THE LAST FRAME: the crop held to his cover's bottom
 *  edge. The engine shows the cover as CSS object-fit: cover (engine.ts, the cut), so a window wider than 3:2 loses
 *  rows; about its middle they went from the top and the bottom alike, and his bottom-right green (his cover's last 60
 *  rows, 2075 to 2133) was below the edge on both of his screens. Held to the bottom, every row lost is sky. The
 *  camera's last frame is fitted to the crop at any object-position (engine.ts cutFrame), so the line-up holds.
 *  THE GUARD: the crop's top row never goes lower than PHOTO_TOP_MAX (333, the Dell's 16:9 crop held to the bottom;
 *  his clifftop's crown reaches row 299 at the right edge, the horizon row 598, the stacks' tops about 400), so a
 *  window wider than 16:9 slides back toward the middle instead of losing the horizon (at 21:9 the bottom would start
 *  at row 762). Read from the window's aspect each time the engine asks (a getter), as the engine reads it at Enter.
 *  Jack's aim was "fit the cover's height so the green shows"; the whole cover in frame would need the engine (a
 *  per-photo fit by height, parked in the lane's LOG.md). Lab: ?photopos=mid the middle, as before. */
const PHOTO_SIZE: [number, number] = [3200, 2133];
const PHOTO_TOP_MAX = 333;
function photoPosition(): [number, number] {
  if (typeof window === 'undefined') return [0.5, 1];
  if (new URLSearchParams(location.search).get('photopos') === 'mid') return [0.5, 0.5];
  const [pw, ph] = PHOTO_SIZE;
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const spare = ph - Math.min(ph, pw / aspect); // the rows the cover crop gives up at this window
  return [0.5, spare > PHOTO_TOP_MAX ? PHOTO_TOP_MAX / spare : 1];
}
export const PHOTO = {
  id: 'australia-20260317-003',
  size: PHOTO_SIZE,
  k: 4085.5,
  centre: [1396.4, 1053.4] as [number, number],
  k1: 0.99,
  get position(): [number, number] {
    return photoPosition();
  },
};
/** On a cut the engine fits the last frame as an off-axis window about the line from `position` to `target`, so
 *  `target` must then lie on his optical axis (bearing 292.85, pitch -6.47), not on his frame's centre (295.71, -6.71),
 *  which the spray's arrival looks at. 300 m along each from the vantage. */
export const AXIS_TARGET: [number, number, number] = [76.72, 16.07, -28.85];
/** His frame's roll on the cut (solve.json 1.23, the engine's sign), for whoever registers to his frame (cliff/photo.ts). */
export const PHOTO_ROLL = -1.23;
const CENTRE_TARGET: [number, number, number] = [72.82, 14.82, -43.22];
/** The arrival this page plays: the def's ('cut'), unless the address says otherwise (the engine reads the same). */
const CUT_ARRIVAL = typeof location === 'undefined' || new URLSearchParams(location.search).get('arrival') !== 'cover';

/** Australia's descent for a cut (def.ts): the vantage, and the cover. */
export function descent(cut: 'lookout' | 'near'): IslandDescent {
  // one cover per mount: the def outlives an island that is put to sleep and woken again
  let made: { ctx: IslandContext; update: (p: number) => void } | null = null;
  const spec: IslandDescent = {
    ...(cut === 'near'
      ? { position: [253.65, 12.45, -74.52] as [number, number, number], target: [-35.08, -22.6, -0.98] as [number, number, number] }
      : { position: VANTAGE, target: CUT_ARRIVAL ? AXIS_TARGET : CENTRE_TARGET, photo: PHOTO }),
    arrival: cut === 'lookout' ? 'cut' : 'cover',
    fov: 29.3,
    // his frame's roll (solve.json 1.23, + = the horizon rises to the right in the published frame, Lightroom's crop
    // rotation included), on the cut only: the engine's roll turns the camera anticlockwise as seen from behind it
    roll: cut === 'lookout' && CUT_ARRIVAL ? PHOTO_ROLL : 0,
    seconds: 3.5,
    colour: COVER_HEX,
    cover: (p, ctx) => {
      if (made?.ctx !== ctx) made = { ctx, update: makeCover(ctx, spec) };
      made.update(p);
    },
  };
  return spec;
}
