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
const lumOf = (v: number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const pre = (c: THREE.Color) => beforeTone([c.r, c.g, c.b]);
const hueOf = (v: number[]) => vec3(v[0] / lumOf(v), v[1] / lumOf(v), v[2] / lumOf(v));

const OPEN = pre(PALETTE.snow);
const SNOW = hueOf(OPEN);
const BRIGHT = hueOf(pre(PALETTE.snowBright));
const SHADE = hueOf(pre(PALETTE.snowShade));
/** open, level snow under the reference key */
const SNOW_LUM = lumOf(OPEN);
/**
 * How far the snow's hue is the photograph's own through its falloff (shade, open, brightest) rather than the
 * key's colour as it stands this minute (1 wholly the photograph's). The aurora's light is itself fitted to the
 * photograph's snow, so the two agree at an ordinary minute; the key's share is what lets a storm's pink show.
 */
const KEEP = 0.6;
/**
 * Starlight: what the ground keeps when the record is quiet, in the photograph's sky's hue, as a share of the
 * open snow's level under the reference key. The key's own share is cut by as much, so the two sum to the
 * photograph's exposure at the reference.
 */
const STAR_SHARE = 0.2;
const SKY = hueOf([PALETTE.sky.r, PALETTE.sky.g, PALETTE.sky.b]);
/** the form light's height above the horizon (sine, cosine), and its bearing when the key stands overhead */
const FORM_SIN = Math.sin((24 * Math.PI) / 180);
const FORM_COS = Math.cos((24 * Math.PI) / 180);
const FORM_BEARING = vec2(-0.6, -0.8);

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

/** What the top's surface function hands the light: all world space, all already in variables. */
export interface TopSurface {
  /** snow: its normal, its albedo about 1 (cavities and hollows under; crests and crust plates over), its cover 0..1 */
  nSnow: N;
  albedo: N;
  cover: N;
  /** how glazed the snow is here, 0 matt .. 1 a wind crust */
  crust: N;
  /** ice: its normal (dimpled), the colour of what lies in it at the photograph's exposure */
  nIce: N;
  ice: N;
  /** from the ground to the eye */
  view: N;
  /** glints: two sizes of facet, each a normal and a weight */
  facetA: N;
  facetB: N;
  glintA: N;
  glintB: N;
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
  // wind-packed: a firm terminator, the photograph's green shade, a sheen on the crust, few hard glints
  a: { soft: 0.56, model: 2.6, wrap: 0.12, power: 1.3, shade: SHADE, shadeAt: [0.55, 0.9], sheen: 0.6, sheenPower: 22, glint: 5.5, glintCos: 0.9978 },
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
    const level = soft.mul(look.soft).add(hard.mul(1 - look.soft)).mul(1 - STAR_SHARE).toVar();
    const rel = level.div(max(E0, 1e-3)).mul(1 / (1 - STAR_SHARE));
    // (broken crust and the scoured patch at the trunk are the photograph's brightest snow, bluer-white, where
    // the key reaches them; in the pine's shade they keep the shade's hue)
    const tint = mix(mix(look.shade, SNOW, smoothstep(look.shadeAt[0], look.shadeAt[1], rel)), BRIGHT, max(smoothstep(1.3, 2.1, rel), smoothstep(1.3, 1.75, s.albedo).mul(smoothstep(0.75, 1.05, rel)).mul(0.8)));
    const snowHue = mix(keyHue, tint, KEEP).toVar();
    const snow = snowHue.mul(s.albedo).mul(level.mul(SNOW_LUM));
    const dark = snowHue.mul(s.darkColour).mul(level.mul(SNOW_LUM));
    this.key = E0;
    this.hue = snowHue;
    // ice: what lies in it is seen by the light it scatters back; in the pine's shadow about half
    const nl = clamp(dot(s.nIce, L), 0, 1).toVar();
    const iceHue = mix(keyHue, vec3(1), 0.93);
    const ice = s.ice.mul(iceHue).mul(E.mul(nl).mul(0.55 / 0.9).add(E0.mul(0.45)).mul(1 - STAR_SHARE));
    reflectedLight.directDiffuse.addAssign(mix(ice, mix(snow, dark, s.dark), s.cover));

    // snow's glints and the crust's sheen: the photograph's brightest
    const gA = smoothstep(look.glintCos, 1.0, dot(s.facetA, H)).mul(s.glintA);
    const gB = smoothstep(look.glintCos, 1.0, dot(s.facetB, H)).mul(s.glintB);
    const sheen = pow(clamp(dot(s.nSnow, H), 0, 1), look.sheenPower).mul(s.crust).mul(look.sheen * 0.16);
    const facing = clamp(raw.mul(3).add(0.5), 0, 1);
    const snowSpec = BRIGHT.mul(gA.add(gB).mul(look.glint)).add(mix(SNOW, BRIGHT, 0.4).mul(sheen)).mul(E).mul(facing).mul(s.dark.oneMinus());
    // ice: the curtain's sheen (see SHEEN_WIDE). No lamp's highlight: the widest thing in the sky has no point
    // to reflect. The surface's dimples only trouble it a little (half their tilt), so the core is a soft
    // patch and not a scatter of sparks; toward a glancing eye the ice returns more, up to three times.
    const nh = clamp(dot(normalize(mix(vec3(0, 1, 0), s.nIce, 0.5)), H), 0, 1);
    const fres = pow(clamp(float(1).sub(dot(s.view, H)), 0, 1), 5).mul(0.98).add(0.02);
    const lobes = pow(nh, SHEEN_WIDE_POWER).mul(SHEEN_WIDE_LUM).add(pow(nh, SHEEN_CORE_POWER).mul(SHEEN_CORE_LUM));
    const sheenHue = mix(SHEEN_HUE, lightColor.div(max(luminance(lightColor), 1e-4)), 0.3);
    const iceSpec = sheenHue.mul(lobes.mul(clamp(E, 0, SHEEN_KEY_MAX)).mul(clamp(fres.mul(1 / 0.02), 1, 3)).mul(nl));
    reflectedLight.directSpecular.addAssign(mix(iceSpec, snowSpec, s.cover));
  }

  indirect(builder: N): void {
    const { s, look, env } = this;
    const { irradiance, reflectedLight } = builder.context;
    // the stage's fill at the ground's exposure, and starlight. Starlight is the photograph's sky's blue only
    // when the key is down; under the key it takes the snow's own hue, so it adds no colour of its own.
    const up = s.nSnow.y.mul(0.5).add(0.5);
    const fill = irradiance.mul(0.3 / Math.PI);
    const star = mix(SKY, this.hue, clamp(this.key, 0, 1)).mul(up.mul(STAR_SHARE * SNOW_LUM));
    const snow = mix(look.shade.mul(luminance(fill)), fill, 0.4).add(star).mul(s.albedo);
    const dark = fill.add(star).mul(s.darkColour);
    const ice = s.ice.mul(luminance(fill).mul(6).add(STAR_SHARE));
    reflectedLight.indirectDiffuse.addAssign(mix(ice, mix(snow, dark, s.dark), s.cover));
    // the lake carries the sky: the aurora's light in the ice's surface, strongest at a glancing eye
    const nv = clamp(dot(s.nIce, s.view), 0, 1);
    const fres = pow(float(1).sub(nv), 5).mul(0.98).add(0.02);
    const sky = env.uSkyLight;
    const mirror = mix(sky, vec3(0.3, 1.0, 0.86).mul(luminance(sky)), 0.5).mul(0.03 / KEY_REF).add(SKY.mul(0.004)).mul(fres);
    reflectedLight.indirectSpecular.addAssign(mirror.mul(s.cover.oneMinus()));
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
