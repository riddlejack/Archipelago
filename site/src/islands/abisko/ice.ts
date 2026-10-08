// The lake's ice: the black ice of the top (recoloured from the room's ice-crack photograph, its cracks drawn from
// the crack field), how it answers the light (the aurora's sheen in it, the sky in its surface), the slot a
// click's crack is drawn into, and the ice as the cut faces show it. ground.ts lays the ice and the snow on the
// one top mesh and mixes them by the snow's cover; this file is the ice's own half, so the ice can be worked on
// without touching the snow.
//
// Nothing here reads a light by name. iceSurface() is called inside the top material's surface function, with
// the fields the ground has already sampled there; it returns the ice's colour and normal and the two halves of
// its light, which ground-light.ts TopLight calls from direct() and indirect().
import * as THREE from 'three/webgpu';
import {
  abs, clamp, dot, exp, float, fract, length, luminance, max, min, mix, mx_noise_float, normalize, pow, smoothstep, sqrt, step, texture, vec2, vec3,
} from 'three/tsl';
import { KEY_REF, STAR_SHARE, SKY, beforeTone, hueOf, lumOf } from './ground-light';
import { crackField, type Cracks } from './ground-tex';
import type { Terrain } from './terrain';
import type { Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** an sRGB colour (0..255) as the scene colour that reaches the screen as it, through the tone mapping */
export const shown = (r: number, g: number, b: number): number[] =>
  beforeTone([r, g, b].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)));
export const v3 = (c: number[]) => vec3(c[0], c[1], c[2]);

/** a colour ramp: stops as [position, r, g, b], linear between them */
export function ramp(t: N, stops: number[][]): N {
  let c: N = vec3(stops[0][1], stops[0][2], stops[0][3]);
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1][0];
    const b = stops[i][0];
    c = mix(c, vec3(stops[i][1], stops[i][2], stops[i][3]), clamp(t.sub(a).div(b - a), 0, 1));
  }
  return c;
}

// The black ice's colours, sampled from the room's ice-crack photograph (ref crack-full.png; sRGB as it shows):
// its ice by lightness from the darkest plate to clear teal (the 2nd, 10th, 25th, 40th, 60th percentile of its
// ice), and its clear ice by distance from a snow-filled crack, far to near (the median at each distance).
const ICE_BODY = [[0, 3, 6, 7], [0.25, 4, 8, 9], [0.5, 6, 13, 14], [0.75, 10, 22, 25], [1, 21, 52, 58]]
  .map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_GLOW = [
  [0, 7, 16, 18], [0.16, 10, 37, 42], [0.32, 16, 60, 67], [0.48, 27, 82, 91], [0.62, 38, 93, 102],
  [0.74, 56, 106, 116], [0.84, 74, 125, 135], [0.92, 101, 145, 154], [1, 131, 161, 168],
].map(([p, r, g, b]) => [p, ...shown(r, g, b)]);
const ICE_SNOW = shown(214, 221, 224);

// ---- the slot for a click's crack ----

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
// (linear, as whatever is handed to the slot will be: the slot is compiled once, for this texture's filtering)
blank.magFilter = blank.minFilter = THREE.LinearFilter;
blank.needsUpdate = true;
const slot = texture(blank);
/** the ground's top materials alive now, which the slot marks when its texture changes (iceCracks.touch) */
export const liveTops = new Set<THREE.MeshBasicNodeMaterial>();
/**
 * The slot for cracks made while the island is watched (the click that cracks the ice): one texture over the
 * whole slab, read by the ice with one tap at uv = (x / size + 0.5, z / size + 0.5), the rasters' own frame
 * (u across x, v along z, row 0 at z = -size / 2). To draw into the ice, hand it a texture of any size:
 *
 *     iceCracks.texture = myTexture;   // RGBA8, linear filter, clamp to edge, not flipped; redraw it and set
 *                                      // myTexture.needsUpdate = true as the crack grows
 *
 * R  a fresh crack's snow-filled core, 0 to 1: drawn as the lake's own cracks' cores are (the photograph's white)
 * G  the clear ice lifted beside it, 0 to 1, already blurred by whoever draws it: the same teal-to-cyan ramp
 * B  black ice opened round the click, 0 to 1: the snow lying on the ice is cleared by that much
 * On land the slot does nothing. The default is one black texel: the picture is as it was.
 *
 * After redrawing the texture call iceCracks.touch() (setting .texture calls it for you). three only looks at
 * a material's textures again on a frame where it has seen something of the mesh, its material or its lights
 * change, and the ground's top keeps its nodes inside its lighting model, where three does not look: on a held
 * minute, a paused island or a still tier nothing changes, and the new texels would wait. touch() changes a
 * number three does watch on each live top material and the ground never reads (aoMapIntensity: there is no
 * aoMap), so the next frame drawn refreshes that material's bindings once: the swapped texture is bound, the
 * redrawn one uploaded. It compiles nothing and draws nothing itself.
 */
export const iceCracks = {
  get texture(): THREE.Texture { return slot.value; },
  set texture(t: THREE.Texture) { slot.value = t; iceCracks.touch(); },
  touch(): void { for (const m of liveTops) m.aoMapIntensity += 1; },
};
/** the slot at an island uv: R core, G lift, B black ice opened */
export const clickAt = (uvI: N): N => slot.sample(uvI).xyz;

// ---- the crack field ----

interface IceFields {
  crack: Cracks;
  cracks: THREE.DataTexture;
}
const cache = new WeakMap<Terrain, IceFields>();
export function iceFields(terrain: Terrain): IceFields {
  let f = cache.get(terrain);
  if (!f) {
    const crack = crackField(terrain.size);
    const t = new THREE.DataTexture(crack.data, crack.n, crack.n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    f = { crack, cracks: t };
    cache.set(terrain, f);
  }
  return f;
}
export function releaseIce(terrain: Terrain): void {
  const f = cache.get(terrain);
  if (!f) return;
  f.cracks.dispose();
  cache.delete(terrain);
}

/** the crack field at an island uv: distance to the nearest crack (m), the unit vector toward it, its weight */
export function crackAt(F: IceFields, uvn: N) {
  const C = F.crack;
  const c = texture(F.cracks, uvn.mul((C.n - 1) / C.n).add(0.5 / C.n));
  const v = c.xy.sub(0.5).mul(2 * C.near);
  const dn = length(v);
  const df = c.z.mul(C.far);
  return { d: mix(dn, df, smoothstep(C.near * 0.5, C.near * 0.85, df)).toVar(), dir: v.div(max(dn, 1e-5)), w: c.w.toVar() };
}

// ---- the top ----

/** What the ground has sampled at the pixel and the ice reads (all already variables). */
export interface IceInputs {
  /** world x, z; the island uv; how much of the drawn detail is shown (1 at true scale); ground to eye */
  xz: N;
  uvI: N;
  near: N;
  view: N;
  /** the island-wide slow field (x and w), and two sizes of the snow's tile (x and w): the ice's mottle and jitter */
  fld: N;
  t1: N;
  t2: N;
  /** the tile's two slopes, a metre: the ice's dimples */
  g1: N;
  g2: N;
  /** the slot here, already zero on land */
  click: N;
  /** the pixel's footprint across the screen, world x, z */
  dX: N;
  dY: N;
}

/** What the light needs at the pixel from the key (direct) and from the rest (indirect). */
export interface IceKey {
  L: N;
  H: N;
  /** the key's level over the reference, with its shadow and without */
  E: N;
  E0: N;
  /** the key's colour at unit luminance, as the ground's snow takes it */
  keyHue: N;
  lightColor: N;
}

export interface IceSurface {
  /** the ice's normal (dimpled) and the colour of what lies in it at the photograph's exposure */
  nIce: N;
  ice: N;
  direct(k: IceKey): { diffuse: N; specular: N };
  indirect(fill: N, env: Env, view: N): { diffuse: N; specular: N };
}

// The aurora in the ice. It is a band of light across half the sky, not a lamp, so what the black ice returns of
// it is a wide sheen in its own green that rises gently toward the mirror direction, with a small soft core.
// Both are given as they should show under the reference key (sRGB), carried back through the tone mapping,
// and the key's level is held at SHEEN_KEY_MAX, so no minute's key can take the ice to white.
const lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const SHEEN_WIDE = beforeTone([26, 94, 80].map(lin));
const SHEEN_PEAK = beforeTone([70, 162, 136].map(lin));
const SHEEN_HUE = hueOf(SHEEN_PEAK);
const SHEEN_WIDE_LUM = lumOf(SHEEN_WIDE);
const SHEEN_CORE_LUM = lumOf(SHEEN_PEAK) - lumOf(SHEEN_WIDE);
const SHEEN_KEY_MAX = 1.2;
/** the two lobes' tightness: the wide one spans the lake from the orbit, the core a few metres of it */
const SHEEN_WIDE_POWER = 130;
const SHEEN_CORE_POWER = 2400;

/** The black ice at a pixel of the top. */
export function iceSurface(terrain: Terrain, F: IceFields, i: IceInputs): IceSurface {
  const size = terrain.size;
  const { xz, near, view, fld, t1, t2, g1, g2, click, dX, dY } = i;
  const uvI = i.uvI;
  // what lies below a point of the surface is seen shifted toward the eye (refracted), and the cracks' planes lean
  const sinR = sqrt(max(float(1).sub(view.y.mul(view.y)), 0)).div(1.31);
  const tanR = sinR.div(sqrt(float(1).sub(sinR.mul(sinR))));
  const shift = view.xz.div(max(length(view.xz), 1e-4)).mul(tanR).add(vec2(0.3, 0.2)).toVar();

  // no crack runs true: the field is read a little off its place, by the island's slow field and the tile
  const jit = vec2(fld.x.sub(0.5), fld.w.sub(0.5)).mul(0.3 / size).add(vec2(t1.w.sub(0.5), t1.x.sub(0.5)).mul(0.012 / size)).mul(near).toVar();
  const m = crackAt(F, uvI.add(jit));
  // snow packed in the crack: hair-thin to a hand wide along its length, in blobs
  const swell = smoothstep(0.35, 0.85, fld.x).mul(1.5).add(t1.w.mul(0.8)).add(0.2);
  // and here and there a drift of it over the crack, a hand or two wide
  const blob = smoothstep(0.74, 0.92, fld.x.mul(0.7).add(fld.w.mul(0.45))).mul(smoothstep(0.5, 0.8, m.w)).mul(t1.w.mul(0.06).add(0.03));
  const half = mix(float(0.002), float(0.016), m.w.mul(m.w)).mul(swell).add(blob);
  const aa = abs(dot(m.dir, dX)).add(abs(dot(m.dir, dY))).mul(0.7).add(0.0004);
  const core = float(1).sub(smoothstep(half.sub(aa), half.add(aa), m.d));
  // the crack's plane, seen through the ice on the side it leans to: bright at the trace, fading with depth
  const side = dot(shift, m.dir.negate());
  const zSeen = m.d.div(max(side, 0.03));
  const deep = mix(float(0.06), float(0.6), m.w).mul(fld.w.mul(0.9).add(0.55));
  const plane = step(0, side).mul(float(1).sub(smoothstep(deep.mul(0.45), deep, zSeen))).mul(exp(zSeen.div(deep).mul(-1.1))).mul(smoothstep(0.12, 0.5, m.w));
  const sheet = plane.mul(t2.w.mul(0.7).add(t1.w.mul(0.5)).add(0.3));
  // the clear ice lifts beside the heavy cracks, along some stretches and not others, never an even tube
  const lit = smoothstep(0.2, 0.7, fld.w.mul(0.6).add(fld.x.mul(0.5))).mul(0.8).add(0.2);
  const halo = m.w.mul(m.w).mul(exp(m.d.mul(-1 / 0.2))).mul(lit).mul(t1.w.mul(0.7).add(0.62)).add(m.w.mul(exp(m.d.mul(-1 / 0.035))).mul(0.5));
  // a second layer of cracks under the first, half a metre down
  const below = crackAt(F, vec2(uvI.y, float(1).sub(uvI.x)).add(vec2(shift.y, shift.x.negate()).mul(-0.5 / size)).add(vec2(jit.y, jit.x).mul(1.6)));
  const under = float(1).sub(smoothstep(0.006, 0.06, below.d)).mul(below.w).mul(0.42).add(below.w.mul(exp(below.d.mul(-1 / 0.18))).mul(0.3));
  // hairlines: the same field, finer, turned and mirrored so it has no edge
  const hp = vec2(xz.x.mul(0.94).sub(xz.y.mul(0.342)), xz.x.mul(0.342).add(xz.y.mul(0.94))).mul(3.3 / size).add(0.5).add(jit.mul(2.2)).toVar();
  const flip = step(0.5, fract(hp.mul(0.5))).mul(2).sub(1); // which way the mirror runs here
  const hm = crackAt(F, abs(fract(hp.mul(0.5)).mul(2).sub(1)));
  const hd = hm.d.div(3.3);
  const hdir = hm.dir.mul(flip);
  const rx = vec2(dX.x.mul(0.94).sub(dX.y.mul(0.342)), dX.x.mul(0.342).add(dX.y.mul(0.94)));
  const ry = vec2(dY.x.mul(0.94).sub(dY.y.mul(0.342)), dY.x.mul(0.342).add(dY.y.mul(0.94)));
  const ha = abs(dot(hdir, rx)).add(abs(dot(hdir, ry))).mul(0.7).add(0.0003);
  const hw = hm.w.mul(0.0026).add(0.0012);
  const hair = float(1).sub(smoothstep(hw.sub(ha), hw.add(ha), hd)).mul(hm.w.mul(0.5).add(0.3)).mul(min(hw.div(ha), 1).mul(0.6).add(0.4));
  const hairHalo = hm.w.mul(exp(hd.mul(-1 / 0.035))).mul(0.32);

  // the plates: mottled, darker and lighter by plate-sized fields; the clear ice lifts beside the cracks
  const mottle = clamp(fld.w.mul(1.1).add(t1.w.mul(0.6)).add(t2.w.mul(0.35)).sub(0.42), 0, 1);
  const body = ramp(mottle, ICE_BODY);
  const lift = max(clamp(max(max(halo, sheet.mul(0.95)), max(under, max(hair.mul(0.7), hairHalo))), 0, 1).mul(near), click.y);
  const clear = ramp(lift, ICE_GLOW);
  // bubbles and grains of snow frozen in near the surface, fine and coarse, thick in places and thin in others
  const thickly = smoothstep(0.3, 0.7, fld.x.mul(0.6).add(t1.w.mul(0.5)));
  const specks = smoothstep(0.74, 0.8, t2.w).mul(thickly).mul(0.9).add(smoothstep(0.79, 0.84, t1.w).mul(smoothstep(0.4, 0.7, t2.w)).mul(0.85));
  // the packed snow is not one white: thinner toward its edges, grey where the ice shows through it
  const packed = core.mul(t2.w.mul(0.35).add(0.68)).mul(smoothstep(-0.4, 0.6, float(1).sub(m.d.div(max(half, 1e-4)))).mul(0.4).add(0.6));
  const white = max(clamp(packed.add(specks), 0, 1).mul(near), click.x);
  const ice = mix(max(body, clear), v3(ICE_SNOW), white).toVar();
  // its surface: all but flat, dimpled
  const dimple = g1.mul(0.001).add(g2.mul(0.00035)).mul(near);
  const nIce = normalize(vec3(dimple.x.negate(), 1, dimple.y.negate())).toVar();

  return {
    nIce,
    ice,
    direct({ L, H, E, E0, keyHue, lightColor }) {
      // what lies in the ice is seen by the light it scatters back; in the pine's shadow about half
      const nl = clamp(dot(nIce, L), 0, 1).toVar();
      const iceHue = mix(keyHue, vec3(1), 0.93);
      const diffuse = ice.mul(iceHue).mul(E.mul(nl).mul(0.55 / 0.9).add(E0.mul(0.45)).mul(1 - STAR_SHARE));
      // the curtain's sheen (see SHEEN_WIDE). No lamp's highlight: the widest thing in the sky has no point
      // to reflect. The surface's dimples only trouble it a little (half their tilt), so the core is a soft
      // patch and not a scatter of sparks; toward a glancing eye the ice returns more, up to three times.
      const nh = clamp(dot(normalize(mix(vec3(0, 1, 0), nIce, 0.5)), H), 0, 1);
      const fres = pow(clamp(float(1).sub(dot(view, H)), 0, 1), 5).mul(0.98).add(0.02);
      const lobes = pow(nh, SHEEN_WIDE_POWER).mul(SHEEN_WIDE_LUM).add(pow(nh, SHEEN_CORE_POWER).mul(SHEEN_CORE_LUM));
      const sheenHue = mix(SHEEN_HUE, lightColor.div(max(luminance(lightColor), 1e-4)), 0.3);
      const specular = sheenHue.mul(lobes.mul(clamp(E, 0, SHEEN_KEY_MAX)).mul(clamp(fres.mul(1 / 0.02), 1, 3)).mul(nl));
      return { diffuse, specular };
    },
    indirect(fill, env, v) {
      const diffuse = ice.mul(luminance(fill).mul(6).add(STAR_SHARE));
      // the lake carries the sky: the aurora's light in the ice's surface, strongest at a glancing eye
      const nv = clamp(dot(nIce, v), 0, 1);
      const fres = pow(float(1).sub(nv), 5).mul(0.98).add(0.02);
      const sky = env.uSkyLight;
      const specular = mix(sky, vec3(0.3, 1.0, 0.86).mul(luminance(sky)), 0.5).mul(0.03 / KEY_REF).add(SKY.mul(0.004)).mul(fres);
      return { diffuse, specular };
    },
  };
}

// ---- the ice in the cut faces ----

// The section's ice and water, as they should show (the faces carry their own light: ground-light.ts FaceLight).
const SEC = {
  rim: shown(226, 244, 248),
  iceTop: shown(178, 214, 220),
  iceMid: shown(88, 158, 170),
  iceLow: shown(42, 112, 128),
  water: shown(22, 62, 92),
  waterDeep: shown(9, 28, 52),
};

/**
 * The lake's ice and the water under it where a cut face goes through them: y the world height on the face (the
 * ice's top is 0), q metres along the faces, uvI the island uv, w3 a fine field of the face, aa the height of a
 * pixel. `lake` is the colour; `isWater` 1 below the ice.
 */
export function iceSection(F: IceFields, y: N, q: N, uvI: N, w3: N, aa: N): { lake: N; isWater: N; rim: N } {
  // --- ice: milky at the top with fine columns of bubbles, clearer and tealer below; cracks cut through it ---
  const di = y.negate();
  const cols = smoothstep(0.1, 0.55, mx_noise_float(vec2(q.mul(70), y.mul(3.2)))).mul(float(1).sub(smoothstep(0.05, 0.55, di)));
  const milk = float(1).sub(smoothstep(0.0, 0.3, di.add(w3.mul(0.05))));
  let ice: N = mix(mix(v3(SEC.iceLow), v3(SEC.iceMid), float(1).sub(smoothstep(0.2, 0.75, di))), v3(SEC.iceTop), milk.mul(0.85).add(cols.mul(0.35)));
  const ck = crackAt(F, uvI);
  const split = float(1).sub(smoothstep(0.004, 0.02, ck.d)).mul(float(1).sub(smoothstep(ck.w.mul(0.5), ck.w.mul(0.8).add(0.02), di))).mul(smoothstep(0.2, 0.5, ck.w));
  ice = mix(ice, v3(SEC.rim), split.mul(0.8));
  // --- water under the ice ---
  const dw = float(-0.8).sub(y);
  // (a little light comes down through the ice: the water is palest under it, and never black)
  const water = mix(v3(SEC.waterDeep), v3(SEC.water), exp(max(dw, 0).mul(-1 / 1.6))).mul(w3.mul(0.06).add(1));
  const isWater = float(1).sub(smoothstep(aa.negate(), aa, y.add(0.8).add(w3.mul(0.008))));
  return { lake: mix(ice, water, isWater), isWater, rim: v3(SEC.rim) };
}
