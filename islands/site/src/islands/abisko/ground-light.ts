// How the ground answers the island's light. One lighting model for the top (snow, ice, the far fells) and one
// for the cut faces: three's lights call direct() once for the key (the aurora, its shadow already in the colour)
// and indirect() once for the rest. Nothing here reads a light by name, so the engine's light drives it as the
// stand-in's does.
//
// The targets are the cover photograph's own values (env.ts PALETTE: snow in the open, at its brightest, in
// shade), carried back through the engine's tone mapping (ACES filmic), so that what reaches the screen is the
// photograph's colour and not what ACES makes of it. The aurora is a wide source: most of its light on the snow
// is soft and casts no edge; the rest is the key's own, which the shadow map cuts. So the pine's shadow is the
// photograph's shade (about six tenths of the open snow, greener), not a black hole.
//
// The aurora stands high (the key is never under 35 degrees and mostly near 70), and drifts a hand or two high
// do not shade under a high light. So the soft share is taken from the key's bearing brought down to a raking
// height: the form light. It casts nothing; it only tells the flanks of the drifts apart.
import * as THREE from 'three/webgpu';
import { cameraWorldMatrix, clamp, dot, float, length, luminance, max, mix, normalize, pow, smoothstep, vec2, vec3 } from 'three/tsl';
import { PALETTE, type Env } from './env';
import type { IceSurface } from './ice';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/**
 * The key's luminance at which the ground sits at the photograph's exposure: the one number to refit if the
 * key's strength changes. (The engine's key is the aurora's own light times 3.2, about 2 at the record's
 * brightest minute, so the open snow then stands a little over the photograph's.)
 */
export const KEY_REF = 1.45;

// ACES filmic as three applies it, and its inverse by iteration: the linear colour that leaves the screen as c.
const IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const mul3 = (m: number[][], v: number[]) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const aces = (v: number[]) => mul3(OUT, mul3(IN, v.map((x) => x / 0.6)).map((c) => (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081)));
/** the scene colour that the tone mapping turns into this linear display colour */
export function beforeTone(target: number[]): number[] {
  let x = target.slice();
  for (let i = 0; i < 3000; i++) {
    const y = aces(x);
    x = x.map((v, k) => Math.max(1e-6, v + 0.5 * (target[k] - y[k])));
  }
  return x;
}
export const lumOf = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const pre = (c: THREE.Color) => beforeTone([c.r, c.g, c.b]);
export const hueOf = (v: number[]) => vec3(v[0] / lumOf(v), v[1] / lumOf(v), v[2] / lumOf(v));

// open snow: the cover's snow near the pine, round its foot and either side of the lamp's pool (sRGB 59, 102, 104,
// measured at 1:1 on 3200.webp): pale blue-white with the aurora's green cast. Round A took the middle distance
// behind the pine (30, 94, 64) as the open snow, and from the orbit the whole land read as a green lawn: that band is
// what snow far off and seen at grazing does (FAR below), not what the snow is
const lin8 = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
/** (exported: what the headlamp's pool divides the screen by, dogs-lamp.ts snowNow) */
export const OPEN = beforeTone([59, 102, 104].map(lin8));
const SNOW = hueOf(OPEN);
/** the cover's band of snow behind the pine, 20 to 60 m off and seen at a few degrees: the aurora's green, which
 *  snow takes as it is seen toward grazing (its forward scatter is mostly the low curtain's light) */
const FAR_PRE = beforeTone([31, 95, 63].map(lin8));
/** what turns the open snow's colour into the far band's, channel by channel at the same luminance: the surface
 *  takes it toward grazing (ground.ts), so the direct light and the sky's alike go green there */
export const GRAZE_FILTER = OPEN.map((v, i) => (FAR_PRE[i] / lumOf(FAR_PRE)) / (v / lumOf(OPEN)));
const BRIGHT = hueOf(pre(PALETTE.snowBright));
const SHADE = hueOf(pre(PALETTE.snowShade));
/** open, level snow under the reference key */
const SNOW_LUM = lumOf(OPEN);
/**
 * How far the snow's hue is the photograph's own through its falloff (shade, open, brightest) rather than the
 * key's colour as it stands this minute (1 wholly the photograph's). The aurora's light is itself fitted to the
 * photograph's snow, so the two agree at an ordinary minute; the key's share is what lets a storm's pink show.
 */
const KEEP = 0.8;
/**
 * Starlight: what the ground keeps when the record is quiet, in the photograph's sky's hue, as a share of the
 * open snow's level under the reference key. The key's own share is cut by as much, so the two sum to the
 * photograph's exposure at the reference.
 */
export const STAR_SHARE = 0.2;
/** the snow's forward lobe at grazing, as a share of the open snow's level */
const FWD = 0.9;
export const SKY = hueOf([PALETTE.sky.r, PALETTE.sky.g, PALETTE.sky.b]);
/** the cover's dark zenith, sRGB 46, 51, 54: what a hollow or a lee face sees more of, the curtain less */
const ZENITH = hueOf([46, 51, 54].map(lin8));
/** his lamp on the snow, as the cover shows it: what it adds to the aurora-lit snow at the trunk's foot, where it
 *  is strongest (sRGB 112, 148, 189 against the open snow's 30, 94, 64, both carried back through the tone mapping,
 *  the open snow's share taken at three quarters: the cone's face is turned from the curtain), a cold blue-white through the camera's white balance. (The old fit,
 *  from his feet, 73, 116, 125, held a lot of the aurora's green and showed the strong lamp lavender.) */
const LAMP_HUE = (() => {
  const foot = beforeTone([112, 148, 189].map(lin8));
  return hueOf(foot.map((v, i) => Math.max(1e-4, v - OPEN[i] * 0.75)));
})();
/** the form light's height above the horizon (sine, cosine), and its bearing when the key stands overhead */
const FORM_SIN = Math.sin((24 * Math.PI) / 180);
const FORM_COS = Math.cos((24 * Math.PI) / 180);
const FORM_BEARING = vec2(-0.6, -0.8);

/** What the top's surface function hands the light: all world space, all already in variables. */
export interface TopSurface {
  /** snow: its normal, its albedo about 1 (cavities and hollows under; crests and crust plates over), its cover 0..1 */
  nSnow: N;
  albedo: N;
  /** the snow's colour over the light's (a vec3 near 1) */
  tint: N;
  cover: N;
  /** how glazed the snow is here, 0 matt .. 1 a wind crust */
  crust: N;
  /** the lake's ice (ice.ts): its colour and normal, and its own share of the light */
  ice: IceSurface;
  /** from the ground to the eye */
  view: N;
  /** glints: two sizes of facet, each a normal and a weight */
  facetA: N;
  facetB: N;
  glintA: N;
  glintB: N;
  /** how much of the sky the snow sees, 1 open and level (a crest more, a hollow less) */
  vis: N;
  /** his lamp on the snow: its irradiance here (the normal already counted; 0.8 is the aurora's at the reference),
   *  and the way to it */
  lamp: N;
  lampDir: N;
  /** the far fell's dark cover (forest, rock): 0 none .. 1, and its colour beside snow's 1 */
  dark: N;
  darkColour: N;
}

export interface SnowLook {
  /** share of the light that is soft and casts no edge, and how hard that share models a flank (its power) */
  soft: number;
  model: number;
  /** how far the key wraps past the terminator, and the falloff's power (above 1 a firmer terminator) */
  wrap: number;
  power: number;
  /** the shade's hue at unit luminance, and the levels (open snow 1) between which it gives way to the open snow's */
  shade: N;
  shadeAt: [number, number];
  /** a crust's sheen toward the light: strength and tightness */
  sheen: number;
  sheenPower: number;
  /** glints: strength and the cosine at which a facet starts to fire */
  glint: number;
  glintCos: number;
}

export const LOOKS: Record<'a' | 'b', SnowLook> = {
  // wind-packed: the photograph's green shade, a sheen on the crust, few hard glints; the terminator wraps a
  // little (round A's 0.12 left the sastrugi's lee faces near black, dark dashes that read as stones from the orbit;
  // the cover's drift shadows are soft and only a little darker than the open snow, 46, 98, 87 against 59, 102, 104)
  a: { soft: 0.62, model: 2.6, wrap: 0.35, power: 1.3, shade: mix(SHADE, ZENITH, 0.5), shadeAt: [0.5, 1.0], sheen: 0.6, sheenPower: 22, glint: 5.5, glintCos: 0.9978 },
  // powder: the light wraps well round, the shade goes blue and reaches up every flank turned from the light, no
  // sheen, many small glints
  b: { soft: 0.68, model: 1.7, wrap: 0.7, power: 0.85, shade: hueOf([0.38, 0.98, 1.45]), shadeAt: [0.74, 1.0], sheen: 0.0, sheenPower: 8, glint: 1.5, glintCos: 0.9915 },
};

export class TopLight extends THREE.LightingModel {
  private s!: TopSurface;
  /** the key's level over the reference and the snow's hue under it, kept from direct() for the starlight */
  private key: N = float(0);
  private hue: N = SNOW;

  constructor(private surface: () => TopSurface, private look: SnowLook, private env: Env) {
    super();
  }

  start(builder: N): void {
    this.s = this.surface();
    super.start(builder);
  }

  direct({ lightDirection, lightColor, lightNode, reflectedLight }: N): void {
    const { s, look } = this;
    const L = lightDirection.transformDirection(cameraWorldMatrix).toVar();
    const H = normalize(L.add(s.view)).toVar();
    // the key with its shadow, and without (the soft share comes from the whole curtain and casts none)
    const E = luminance(lightColor).mul(1 / KEY_REF).toVar();
    const whole = lightNode.baseColorNode ?? lightColor;
    const E0 = luminance(whole).mul(1 / KEY_REF).toVar();
    const keyHue = whole.div(max(luminance(whole), 1e-4));

    // snow. The form light: the key's bearing, low (a fixed bearing when the key is overhead and has none).
    const flat = L.xz;
    const bearing = normalize(mix(FORM_BEARING, flat.div(max(length(flat), 1e-4)), smoothstep(0.03, 0.2, length(flat))));
    const raking = dot(s.nSnow, vec3(bearing.x.mul(FORM_COS), FORM_SIN, bearing.y.mul(FORM_COS)));
    const level0 = Math.pow(FORM_SIN * 0.5 + 0.5, look.model); // what level ground gets
    const soft = pow(clamp(raking.mul(0.5).add(0.5), 0, 1), look.model).mul(1 / level0).mul(E0);
    const raw = dot(s.nSnow, L).toVar();
    const hard = pow(clamp(raw.add(look.wrap).div(1 + look.wrap), 0, 1), look.power).mul(1 / 0.9).mul(E);
    const level = soft.mul(look.soft).add(hard.mul(1 - look.soft)).mul(1 - STAR_SHARE).mul(s.vis).toVar();
    const rel = level.div(max(E0, 1e-3)).mul(1 / (1 - STAR_SHARE));
    // (the snow of his cover is matt: a lit crest is brighter, never whiter or bluer; the white-blue is the lamp's)
    // (the cover's snow runs from green in its shade to blue-white at its brightest, the lenses and the drift's lit
    // crest at 138, 176, 221: a flank or a crust lit over the level snow goes toward that white, one turned away
    // toward the shade's green; the surface's tint turns all of it greener toward grazing, as the band behind the pine)
    const lit = mix(look.shade, SNOW, smoothstep(look.shadeAt[0], look.shadeAt[1], rel));
    const tint = mix(lit, BRIGHT, smoothstep(1.05, 1.6, rel).mul(0.55).add(s.crust.mul(0.7)).min(0.85));
    const snowHue = mix(keyHue, tint, KEEP).toVar();
    // snow scatters forward: seen low toward the light it is brighter and paler, a broad lobe about the mirror
    // direction that grows toward grazing (the far snow from the orbit; never a highlight)
    const nv = clamp(dot(s.nSnow, s.view), 0, 1);
    const fwd = pow(clamp(dot(L.negate().reflect(s.nSnow), s.view), 0, 1), 3).mul(pow(nv.oneMinus(), 2)).mul(FWD).mul(s.vis);
    const snow = snowHue.mul(s.albedo).mul(s.tint).mul(level.mul(SNOW_LUM)).add(snowHue.mul(fwd.mul(E0).mul(SNOW_LUM)));
    const dark = snowHue.mul(s.darkColour).mul(level.mul(SNOW_LUM));
    this.key = E0;
    this.hue = snowHue;
    // ice (ice.ts)
    const ice = s.ice.direct({ L, H, E, E0, keyHue, lightColor });
    reflectedLight.directDiffuse.addAssign(mix(ice.diffuse, mix(snow, dark, s.dark), s.cover));

    // snow's glints and the crust's sheen: the photograph's brightest
    const gA = smoothstep(look.glintCos, 1.0, dot(s.facetA, H)).mul(s.glintA);
    const gB = smoothstep(look.glintCos, 1.0, dot(s.facetB, H)).mul(s.glintB);
    const sheen = pow(clamp(dot(s.nSnow, H), 0, 1), look.sheenPower).mul(s.crust).mul(look.sheen * 0.16);
    const facing = clamp(raw.mul(3).add(0.5), 0, 1);
    // (and the same facets toward his lamp, where it reaches: the sparkle at his feet)
    const HL = normalize(s.lampDir.add(s.view)).toVar();
    const gL = smoothstep(look.glintCos, 1.0, dot(s.facetA, HL)).mul(s.glintA).add(smoothstep(look.glintCos, 1.0, dot(s.facetB, HL)).mul(s.glintB));
    const snowSpec = BRIGHT.mul(gA.add(gB).mul(look.glint)).add(mix(SNOW, BRIGHT, 0.4).mul(sheen)).mul(E).mul(facing)
      .add(LAMP_HUE.mul(gL.mul(look.glint * 0.5)).mul(s.lamp))
      .mul(s.dark.oneMinus());
    reflectedLight.directSpecular.addAssign(mix(ice.specular, snowSpec, s.cover));
  }

  indirect(builder: N): void {
    const { s, look, env } = this;
    const { irradiance, reflectedLight } = builder.context;
    // the stage's fill at the ground's exposure, and starlight. Starlight is the photograph's sky's blue only
    // when the key is down; under the key it takes the snow's own hue, so it adds no colour of its own.
    const up = s.nSnow.y.mul(0.5).add(0.5);
    const fill = irradiance.mul(0.3 / Math.PI);
    // (the sky a hollow sees is less, and more of it the zenith's grey)
    const star = mix(SKY, this.hue, clamp(this.key, 0, 1).mul(smoothstep(0.6, 1.1, s.vis))).mul(up.mul(STAR_SHARE * SNOW_LUM)).mul(s.vis);
    // his lamp: the snow's own white under it, not the aurora's tint
    const lamp = LAMP_HUE.mul(s.lamp.mul(SNOW_LUM)).mul(s.albedo).mul(s.dark.oneMinus());
    const snow = mix(look.shade.mul(luminance(fill)), fill, 0.4).add(star).mul(s.albedo).mul(s.tint).add(lamp);
    const dark = fill.add(star).mul(s.darkColour);
    const ice = s.ice.indirect(fill, env, s.view);
    reflectedLight.indirectDiffuse.addAssign(mix(ice.diffuse, mix(snow, dark, s.dark), s.cover));
    reflectedLight.indirectSpecular.addAssign(ice.specular.mul(s.cover.oneMinus()));
  }
}

/**
 * The cut faces: a section in a display case. At night almost none of the key reaches a wall, so the section
 * carries its own even light (its colours are given as they should show); the key only lifts it a little, and
 * lights the faces turned to it a little more, so it sits in the scene and dims with a quiet sky without going out.
 */
export class FaceLight extends THREE.LightingModel {
  private c!: { colour: N; normal: N };
  private key: N = float(0);

  constructor(private surface: () => { colour: N; normal: N }) {
    super();
  }

  start(builder: N): void {
    this.c = this.surface();
    super.start(builder);
  }

  direct({ lightDirection, lightColor, lightNode, reflectedLight }: N): void {
    const L = lightDirection.transformDirection(cameraWorldMatrix);
    const nl = clamp(dot(this.c.normal, L), 0, 1);
    const whole = lightNode.baseColorNode ?? lightColor;
    const E = clamp(luminance(whole).mul(1 / KEY_REF), 0, 1.5).toVar();
    this.key = E;
    const hue = mix(whole.div(max(luminance(whole), 1e-4)), vec3(1), 0.85);
    reflectedLight.directDiffuse.addAssign(this.c.colour.mul(hue).mul(E.mul(nl).mul(0.22)));
  }

  indirect(builder: N): void {
    const { reflectedLight } = builder.context;
    reflectedLight.indirectDiffuse.addAssign(this.c.colour.mul(clamp(this.key, 0, 1).mul(0.22).add(0.78)));
  }
}
