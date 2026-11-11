// The stacks' and the rubble's rock (Port Campbell Limestone), and the light the sea throws back onto it.
//
// Colour is the vertex paint (loft.ts: the band at each height from his cover, the stains, the red-brown cap, the
// wet foot and the weed) times two CC0 scanned sets from Poly Haven, read from the side by world position
// (triplanar) at two scales so no repeat shows: cliff_side (bedded sandstone: the fine beds and their edges) and
// worn_rock_natural_01 (pitted, worn rock: the burrowed band's pits and the close grain). Each set only adds its
// relief about its own mean (its low frequencies divided out), and both fade to that mean as the pixel's footprint
// grows (mipmaps, and the partings through filteredPulsePeriodic), so nothing crawls in orbit.
// The partings are drawn at the geometry's own bed edges (the `shade.w` coordinate is a whole number at each), as
// thin dark lichen-streaked lines in the grain, in the normal as a groove.
// Wet: the vertex's swash band and, live, the sea's wetness memory at the foot (ctx.water.foamAt(xz).y), darker
// and glossier. Light: the engine's sun, sky and shadow map; the vertex's own sun visibility (loft.ts: the stack's
// rings marched toward the sun at every vertex) takes over where a notch or ledge is finer than a shadow texel;
// and `groundBounce` below, the sea and surf in front of a face lighting it back.
import { Color, MeshStandardNodeMaterial, NoColorSpace, SRGBColorSpace, type Texture, type Vector3 } from 'three/webgpu';
import { loadTexture } from '../../textures';
import { Fn, attribute, cameraViewMatrix, clamp, cross, dFdx, dFdy, dot, float, fwidth, hash, length, max, min, mix, normalWorldGeometry, normalize, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { filteredPulsePeriodic } from '../../tsl-helpers';
import type { IslandContext, TslNode } from '../../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const BASE = `${(import.meta.env.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/_textures`;

export interface RockTextures { bedDiff: Texture; bedNor: Texture; pitDiff: Texture; pitNor: Texture; relief: Texture }

const loaded = new WeakMap<IslandContext, Promise<RockTextures>>();

/** The two scanned sets, loaded once per mount (the stacks and the rubble share them) and freed with the island. */
export function loadRockTextures(ctx: IslandContext): Promise<RockTextures> {
  let p = loaded.get(ctx);
  if (!p) {
    p = loadSets(ctx);
    loaded.set(ctx, p);
  }
  return p;
}

async function loadSets(ctx: IslandContext): Promise<RockTextures> {
  // decoded off the main thread, one decode per file shared by the cliff and the stacks (textures.ts)
  const load = (set: string, map: 'diff' | 'nor'): Promise<Texture> =>
    loadTexture(`${BASE}/${set}/${map}.webp`, {
      name: `australia rock ${set}/${map}`,
      colorSpace: map === 'diff' ? SRGBColorSpace : NoColorSpace,
      anisotropy: ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy()),
      share: true,
    });
  // the close relief (pipeline/australia_rock/rock_relief.py: a scanned height of pitted, honeycombed limestone)
  const relief = loadTexture(`${BASE.replace(/_textures$/, 'australia/stacks')}/relief.webp`, {
    name: 'australia rock relief',
    colorSpace: NoColorSpace,
    anisotropy: ctx.governor.tier >= 2 ? 1 : Math.min(8, ctx.renderer.getMaxAnisotropy()),
    share: true,
  });
  const [bedDiff, bedNor, pitDiff, pitNor, rel] = await Promise.all([load('cliff_side', 'diff'), load('cliff_side', 'nor'), load('worn_rock_natural_01', 'diff'), load('worn_rock_natural_01', 'nor'), relief]);
  ctx.onDispose(() => [bedDiff, bedNor, pitDiff, pitNor, rel].forEach((t) => t.dispose()));
  return { bedDiff, bedNor, pitDiff, pitNor, relief: rel };
}

export interface BounceOptions {
  /** World y of the ground or sea in front of the face (the sea's still level for the stacks, the beach for the cliff). */
  level: number;
  /** The ground's albedo there, linear (a constant, or a node of the world position: the stacks read the surf). */
  albedo: TslNode | Color;
  /** Metres over which the bounce falls to half as a face rises above the ground (how far out the bright ground runs). */
  reach: number;
}

/**
 * Light thrown back onto a face by the sunlit ground or sea below and in front of it: the reason his shaded faces
 * are gold and not brown (australia-log.md, the plan, item 3). A vec3 of irradiance over pi, in the units three's
 * lights use, to multiply by the surface's albedo and add as emission:
 *   E = albedo_ground x sun (colour x intensity) x sin(altitude) x F x fall,
 * F = (1 - n.y) / 2, the share of the view of an infinite plane below a face turned to normal n, and
 * fall = 1 / (1 + (h / reach)^2) for a face h metres over the ground (the bright ground is not infinite).
 * Shared with the cliff's builder (cliff.ts); the sun is read from ctx.sun and ctx.sunDirection every frame.
 */
export function groundBounce(ctx: IslandContext, o: BounceOptions, position: TslNode = positionWorld, normal: TslNode = normalWorldGeometry): TslNode {
  const sun = uniform(new Color(1, 1, 1));
  const update = (): void => {
    const lift = Math.max(0, (ctx.sunDirection as Vector3).y);
    sun.value.copy(ctx.sun.color).multiplyScalar((ctx.sun.intensity * lift) / Math.PI);
  };
  update();
  ctx.onFrame(update);
  const n = normalize(normal);
  const view = float(1).sub(n.y).mul(0.5);
  const h = max(position.y.sub(o.level), 0);
  const fall = float(1).div(float(1).add(h.div(o.reach).pow(2)));
  const albedo = o.albedo instanceof Color ? vec3(o.albedo.r, o.albedo.g, o.albedo.b) : o.albedo;
  return (sun as N).mul(albedo).mul(view.mul(fall));
}

/** The sea and surf below the stacks as an albedo: white water where the sea's foam field says so, clear blue-green water elsewhere. */
export function surfAlbedo(ctx: IslandContext): TslNode {
  const water = vec3(0.045, 0.07, 0.075);
  const foam = vec3(0.62, 0.66, 0.68);
  const sea = ctx.water;
  if (!sea) return mix(water, foam, 0.35);
  return Fn(() => {
    // the water a few metres out from the face (out along the face's horizontal normal), and further
    const n = normalize(normalWorldGeometry);
    const out = normalize(vec2(n.x, n.z).add(vec2(1e-4, 0)));
    const xz = positionWorld.xz;
    const a = sea.foamAt(xz.add(out.mul(7))).x;
    const f = clamp(a.mul(0.9).add(0.12), 0, 1);
    return mix(water, foam, f);
  })();
}

export interface RockOptions {
  /** Light back from the ground below (groundBounce), or null for none. */
  bounce: TslNode | null;
  /** Read the sea's live wetness memory at the foot. */
  liveWet: boolean;
}

/**
 * The rock material. Vertex attributes: position, normal, `tint` (vec3, linear albedo), `shade` (vec4: sky share, sun
 * visibility, wet, bed coordinate), `mark` (vec4: pitted, clay cap, weed, stain).
 */
export function rockMaterial(ctx: IslandContext, tex: RockTextures, o: RockOptions): MeshStandardNodeMaterial {
  const shade = attribute('shade', 'vec4');
  const { albedo, normal } = rockPaint(ctx, tex, o);
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'australia rock';
  m.colorNode = albedo;
  m.normalNode = normal;
  const wetR = clamp(shade.z, 0, 1);
  m.roughnessNode = mix(float(0.95), float(0.55), wetR);
  m.aoNode = shade.x;
  // the vertex's own sun visibility where a notch or ledge is finer than the shadow map's texel
  (m as unknown as { receivedShadowNode: unknown }).receivedShadowNode = (shadow: N) => vec3(shadow).mul(min(shade.y.mul(1.15), float(1)));
  if (o.bounce) m.emissiveNode = albedo.mul(o.bounce).mul(shade.x);
  return m;
}

/** Where the paint comes from: the vertex's attributes (the loft, the rubble) or, for the stacks' kit far off
 *  (stacks/kit.ts, r7 stacks-3), the loft's paint read per pixel from its sheet, on the sheet's own normal. */
export interface PaintSource { tint: TslNode; shade: TslNode; mark: TslNode; normal: TslNode }

/** The rock's colour (linear albedo) and its normal (view space), from the paint's source. */
export function rockPaint(ctx: IslandContext, tex: RockTextures, o: RockOptions, src?: PaintSource): { albedo: N; normal: N } {
  const LUMA = vec3(0.2126, 0.7152, 0.0722);
  const low = (t: Texture): number => Math.max(0, Math.log2(((t.image as { width?: number } | null)?.width ?? 2048) / 8));
  const shade: N = src?.shade ?? attribute('shade', 'vec4');
  const mark: N = src?.mark ?? attribute('mark', 'vec4');
  const tint: N = src?.tint ?? attribute('tint', 'vec3');
  const geo: N = src?.normal ?? normalWorldGeometry;

  const weights = (): { bx: N; by: N; bz: N } => {
    const n: N = normalize(geo);
    const bx = max(n.x.abs().pow(4).sub(0.02), 0);
    const by = max(n.y.abs().pow(4).sub(0.02), 0);
    const bz = max(n.z.abs().pow(4).sub(0.02), 0);
    const sum = bx.add(by).add(bz).max(1e-4);
    return { bx: bx.div(sum), by: by.div(sum), bz: bz.div(sum) };
  };
  // the three planes' coordinates in metres: two walls (horizontal along the wall, vertical up it) and the top
  const planes = (): N[] => [vec2(positionWorld.z, positionWorld.y), vec2(positionWorld.x, positionWorld.y), vec2(positionWorld.x, positionWorld.z)];
  /** The set's grain about its own mean at one scale (metres a repeat), as a colour ratio. */
  const grain = (t: Texture, m: N, scale: number, offset: [number, number], contrast: number): N => {
    const p = m.div(scale).add(vec2(...offset));
    const sharp = texture(t, p).rgb;
    const blur = texture(t, p).level(float(low(t))).rgb;
    const g = dot(sharp, LUMA).div(max(dot(blur, LUMA), float(0.012)));
    return mix(vec3(g), sharp.div(max(blur, vec3(0.012))), 0.25).clamp(0.3, 2.4).pow(contrast);
  };

  // ---- the close relief: the scanned height (relief.webp, 1.36 m of pitted limestone), triplanar on the walls at two
  // scales that never line up (1.36 m stretched to 3.0 x 2.0 m, pits 4 to 30 cm running out along the beds as his
  // burrows do, and 7.1 x 5.3 m), and on the tops. The height `rh` and its own mean around it (`rlow`, the same
  // fetches five mip levels blurrier): their difference is the cavity, the pits dark and the lips a little light, and it goes to 0
  // as the pixel's footprint grows (both fall to the tile's mean), so far off the rock keeps its mean colour and
  // nothing crawls. The height also bends the normal (derivatives across the pixel, bump mapping without tangents).
  const relief = (() => {
    const { bx, by, bz } = weights();
    const [mx, mz, my] = planes();
    const at = (m: N, sx: number, sy: number, off: [number, number], bias: number): N => {
      const t = texture(tex.relief, vec2(m.x.div(sx), m.y.div(sy)).add(vec2(...off)));
      return (bias ? t.bias(float(bias)) : t).r;
    };
    const wall = (m: N, bias: number): N => at(m, 3.0, 2.0, [0.11, 0.53], bias).mul(0.6).add(at(m, 7.1, 5.3, [0.71, 0.29], bias).mul(0.4));
    const top = (m: N, bias: number): N => at(m, 2.5, 2.5, [0.37, 0.83], bias);
    const rh = wall(mx, 0).mul(bx).add(wall(mz, 0).mul(bz)).add(top(my, 0).mul(by));
    const rlow = wall(mx, 5).mul(bx).add(wall(mz, 5).mul(bz)).add(top(my, 5).mul(by));
    return { rh, rlow };
  })();
  // how deep the relief is: the burrowed band (mark.x) most, the plain beds less, the clay cap least
  const reliefK = mark.x.mul(0.75).add(0.35).mul(float(1).sub(mark.y.mul(0.45)));

  const colour = Fn(() => {
    const { bx, by, bz } = weights();
    const [mx, mz, my] = planes();
    const pitted = mark.x;
    // the beds' grain on the walls: cliff_side at 9.1 m a repeat, faint (its own beds are far more regular than these
    // stacks'); the pits over it: worn rock at 1.6 m; weathering streaks: the worn set stretched along the vertical.
    // Eleven fetches in all (each grain is the set's sample over its own blurred mean, two fetches; the streak one).
    const bed = (m: N): N => grain(tex.bedDiff, m, 9.1, [0.13, 0.37], 0.16);
    const pit = (m: N, c: N): N => grain(tex.pitDiff, m, 1.6, [0.29, 0.71], c);
    const pc = pitted.mul(1.1).add(0.38);
    const LUMA_MEAN = 0.293; // the set's mean linear luminance
    // (round three, stacks3b: the streaks are the far view's; close up, the stretched set read as brush strokes on D at
    // 10 m, so they fade out as the pixel's footprint falls under 3 cm, the cavity and the relief taking over)
    const far = smoothstep(0.006, 0.03, length(fwidth(positionWorld)));
    const streak = (m: N): N => vec3(dot(texture(tex.pitDiff, vec2(m.x.div(3.1), m.y.div(14)).add(vec2(0.47, 0.11))).rgb, LUMA).div(LUMA_MEAN).clamp(0.5, 1.6).pow(far.mul(0.3)));
    const d = vec3(0).toVar();
    d.addAssign(bed(mx).mul(pit(mx, pc)).mul(streak(mx)).mul(bx));
    d.addAssign(bed(mz).mul(pit(mz, pc)).mul(streak(mz)).mul(bz));
    d.addAssign(pit(my, float(0.8)).mul(by));
    // the partings at the geometry's bed edges: thin dark lines, fading to their share as they fall under a pixel
    const bc = shade.w;
    const wall = float(1).sub(by);
    // (about half the beds' partings are dark: lichen in the groove; the rest are flush and unseen)
    const marked = smoothstep(0.2, 0.6, hash(bc.add(0.5).floor().add(17)));
    const line = filteredPulsePeriodic(0.0, 0.045, bc.add(0.0225), 1).mul(wall).mul(float(1).sub(mark.y)).mul(marked);
    // thinner partings inside the thicker beds, fewer and fainter
    const half = filteredPulsePeriodic(0.0, 0.05, bc.mul(2).add(1.025), 2).mul(wall).mul(smoothstep(0.55, 0.85, hash(bc.mul(2).floor().add(29))));
    const parted = float(1).sub(line.mul(0.62)).sub(half.mul(0.35));
    // wet: the vertex's swash band, and the sea's own memory at the foot, live
    let wet: N = shade.z;
    if (o.liveWet && ctx.water) {
      const live = ctx.water.foamAt(positionWorld.xz).y.mul(float(1).sub(smoothstep(0.8, 3.5, positionWorld.y)));
      wet = max(wet, live);
    }
    const dark = mix(float(1), float(0.5), clamp(wet, 0, 1));
    // the cavity: pits dark, the lips between them a little lighter (scale 2.6 at full depth)
    const cavity = clamp(float(1).add(relief.rh.sub(relief.rlow).mul(reliefK).mul(2.6)), 0.28, 1.25);
    return tint.mul(d).mul(parted).mul(dark).mul(cavity);
  });

  const normal = Fn(() => {
    const n: N = normalize(geo);
    const { bx, by, bz } = weights();
    const [mx, mz, my] = planes();
    const bump = (t: Texture, m: N, scale: number, off: [number, number], U: N, V: N, k: number): N => {
      const s = texture(t, m.div(scale).add(vec2(...off))).rg.mul(2).sub(1);
      return U.mul(s.x).add(V.mul(s.y)).mul(k);
    };
    const pitK = mark.x.mul(0.9).add(0.45);
    const push = vec3(0).toVar();
    push.addAssign(bump(tex.bedNor, mx, 9.1, [0.13, 0.37], vec3(0, 0, 1), vec3(0, 1, 0), 0.35).mul(bx));
    push.addAssign(bump(tex.bedNor, mz, 9.1, [0.13, 0.37], vec3(1, 0, 0), vec3(0, 1, 0), 0.35).mul(bz));
    push.addAssign(bump(tex.pitNor, mx, 1.6, [0.29, 0.71], vec3(0, 0, 1), vec3(0, 1, 0), 1).mul(pitK).mul(bx));
    push.addAssign(bump(tex.pitNor, mz, 1.6, [0.29, 0.71], vec3(1, 0, 0), vec3(0, 1, 0), 1).mul(pitK).mul(bz));
    push.addAssign(bump(tex.pitNor, my, 1.6, [0.29, 0.71], vec3(1, 0, 0), vec3(0, 0, -1), 0.9).mul(by));
    // a parting is a groove: the face tilts down over its upper lip and up under it, fading under a pixel
    const bc = shade.w;
    const f = bc.sub(bc.floor()).sub(0.5);
    const near = smoothstep(0.44, 0.5, f.abs());
    const fw = fwidth(bc);
    const tilt = f.sign().mul(near).mul(float(1).sub(smoothstep(0.08, 0.25, fw))).mul(-0.6).mul(float(1).sub(by));
    push.addAssign(vec3(0, 1, 0).mul(tilt));
    const nb: N = normalize(n.add(push));
    // the relief's height in metres (8 cm at full depth) bends the normal: Mikkelsen's surface gradient from the
    // screen derivatives of the height and of the position
    const hm = relief.rh.mul(reliefK).mul(0.08);
    const p = positionWorld;
    const dpx = dFdx(p);
    const dpy = dFdy(p);
    const r1 = cross(dpy, nb);
    const r2 = cross(nb, dpx);
    const det = dot(dpx, r1);
    const grad = r1.mul(dFdx(hm)).add(r2.mul(dFdy(hm))).mul(det.sign());
    const bent = normalize(nb.mul(det.abs().max(1e-12)).sub(grad));
    return (cameraViewMatrix as N).transformDirection(bent);
  });

  return { albedo: colour(), normal: normal() };
}
