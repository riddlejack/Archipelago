// The light that rock throws on itself.
//
// A side turned from the sun is not lit by the sky alone. The sunlit wall it stands on fills part of what it sees and sends the sun on, in its own colour: a side square to its
// wall sees wall over half its view. Without that light every crack and every shaded side goes black, and rock looks from the middle distance as if somebody had turned its
// sharpness all the way up. In photographs of canyon and sea cliffs the darkest tenth of the rock is a sixth to a third as bright as the middle of it.
import * as THREE from 'three/webgpu';
import { clamp, dot, float, max, mix, normalView, normalize, positionViewDirection, positionWorld, select, smoothstep, step, texture, transformNormalToView, uniform, vec2, vec3 } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What a shadow lets through so that what fell on it can be told again afterwards. */
const LEAST = 0.02;
/** So much of the light there is on a wall in the sun there is about a place that lies in shade: something not far off always has the sun. */
const ABOUT = 0.35;
/** How much of the rock's own colour that light has. Full, a hollow in red rock was painted orange; what lies about is not all of one rock, and there is dust and scrub and sky in it. */
const TINT = 0.25;
/** The sky's light beside the land's, as the land would send as much if so much of what falls on it came back. */
const SKY = 0.3;
/** How rough broken stone is, 0 to 1. A rough thing is not shaded as plaster is: what turns away from the sun still shows the eye grains that face it, so it looks flatter, as the full moon
 *  does. (Oren and Nayar 1994, in the form Fujii gave it.) */
const ROUGH = 0.6, A = 1 / (1 + (0.5 - 2 / (3 * Math.PI)) * ROUGH), B = ROUGH * A;

/** The colour of the land about, which is what the sky's light holds for whatever looks down. Under a lip in a wall it is the wall's own foot that lies there, not the wood or the soil of
 *  the whole valley: grey granite was stained brown under every overhang. */
export const landAbout = uniform(new THREE.Color(0.16, 0.15, 0.12));

/** What the ground before a wall throws back, as photocopy/thrown.py has it: a map of its lightness, where it lies, and what its brightest pixel says. Without one, nothing is added. */
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
const strewn = texture(blank), lies = uniform(new THREE.Vector4(0, 0, 1, 0));
export function thrown(t: THREE.Texture | null, d: { half: number; cx: number; cz: number; full: number } | null): void {
  strewn.value = t ?? blank;
  if (t && d) lies.value.set(d.cx - d.half, d.cz - d.half, 2 * d.half, d.full); else lies.value.set(0, 0, 1, 0);
}
/** How much lighter the ground some steps out from a wall is than the land about, 0 where it is no lighter. A wall sees most of what lies as far off as it is above it. */
const lighter = (wall: N): N => {
  const uv = positionWorld.xz.add(vec2(wall.x, wall.z).mul(28)).sub(lies.xy).div(lies.z), inside = step(max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()), 0.5);
  return max(strewn.sample(uv).level(0).r.mul(lies.w).mul(inside).sub(dot(vec3(landAbout), vec3(0.2126, 0.7152, 0.0722))), 0);
};

/** hollow.ts asks how much sky a place sees and takes light away by that, which is right for ground and wrong for what looks down: that never saw the sky, and here has the light of the
 *  land already. Taken twice, a small overhang in a sunlit wall was a black scrap stuck to it. This gives back what is taken the second time: of the
 *  sky's own light only half, or on a cloudy day a ledge has no shade under it. */
// (measured in Manarola: the darkest underside there has an eighth of the light of the wall under it, and had a twelfth. If hollow.ts changes, measure again)
const underneath = (much: number): N => smoothstep(-0.2, -0.7, dot(normalView, transformNormalToView(vec3(0, 1, 0)))).mul(much).add(1);

export interface Thrown {
  /** which way the wall as a whole faces, in the world */
  wall: N;
  /** the colour of the rock about, and the rock's own */
  rock: N; own: N;
  /** how open it lies, 0 to 1: in a hollow there is rock all round */
  open: N;
  /** the shadow the world throws there, and what the stone's own cracks leave of the sun */
  shade: N; lit: N;
}

export class RockLight extends THREE.PhysicalLightingModel {
  constructor(private readonly t: Thrown) { super(); }
  override direct(data: N, builder: N): void {
    const { shade, lit, wall, rock, own, open } = this.t, { lightDirection, lightColor, reflectedLight } = data;
    const sun = lightColor.div(max(shade, LEAST)).toVar();
    super.direct({ ...data, lightColor: sun.mul(shade).mul(lit) }, builder);
    const l = clamp(dot(normalView, lightDirection), 0, 1).toVar(), v = clamp(dot(normalView, positionViewDirection), 0, 1), s = dot(lightDirection, positionViewDirection).sub(l.mul(v)).toVar();
    reflectedLight.directDiffuse.addAssign(sun.mul(shade).mul(lit).mul(own).mul(l).mul(s.div(select(s.greaterThan(0), max(max(l, v), 0.05), float(1))).mul(B).add(A - 1)).div(Math.PI));
    const out = normalize(transformNormalToView(wall)).toVar();
    // (what closes a small hollow is its own two sides, which lie half in it themselves: they give back a part of the sky they take, not all of it)
    const sees = clamp(dot(normalView, out).oneMinus().mul(0.5).add(float(open).oneMinus().mul(open).mul(0.5)), 0, 0.75);
    // (what is turned from the sun lies in its own shade, and that says nothing of the wall about it: the underside of a block on a sunlit wall was as black as a cave)
    const away = smoothstep(0.1, -0.15, dot(normalView, lightDirection)).mul(0.95), up = transformNormalToView(vec3(0, 1, 0)).toVar();
    const there = max(dot(out, lightDirection), 0).mul(0.7).add(0.1).mul(mix(float(ABOUT), float(1), max(shade, away))); // some of the wall about has its own shadows on it
    const about = mix(vec3(dot(rock, vec3(0.2126, 0.7152, 0.0722))), rock, TINT);
    reflectedLight.directDiffuse.addAssign(sun.mul(there).mul(sees).mul(about).mul(own).mul(underneath(1.6)).div(Math.PI));
    // and whatever looks down has the sunlit land or sea at the wall's foot before it, some of it hidden by the wall (half was too much: a block's underside in a bright sea cliff was a black hole torn in it, where photographs show a fifth to a quarter of the wall's light)
    const below = max(dot(up, lightDirection), 0).mul(max(dot(normalView, up).negate(), 0)).mul(1.4).mul(mix(float(ABOUT), float(1), max(shade, away)));
    reflectedLight.directDiffuse.addAssign(sun.mul(below).mul(dot(vec3(landAbout), vec3(0.2126, 0.7152, 0.0722))).mul(own).mul(underneath(1.6)).div(Math.PI));
    // An upright wall sees that land over half its view, and has the light of the usual land from the sky's picture already; what a beach or the surf at its foot has over that is added.
    // With the sun behind the wall its foot lies in its own shade, the farther out the lower the sun stands.
    const high = max(dot(up, lightDirection), 0.02).toVar(), behind = max(dot(out, lightDirection).negate(), 0).div(high), seesLand = clamp(dot(normalView, up).oneMinus().mul(0.5), 0, 1);
    reflectedLight.directDiffuse.addAssign(sun.mul(high).mul(seesLand).mul(lighter(wall)).div(behind.mul(1.2).add(1)).mul(open).mul(own).div(Math.PI));
  }
  override indirect(builder: N): void {
    super.indirect(builder);
    // The half of its view that an upright wall has of the land lights it as well: in the shade above a wood pale limestone was mint. What the land sends is told again in gray, as large a part of
    // all its light as it is beside the sky's; taken out whole, gray gneiss was violet
    const under = dot(normalView, transformNormalToView(vec3(0, 1, 0))).mul(-0.5).add(0.5).toVar(), sky = under.oneMinus().mul(SKY), land = vec3(landAbout).mul(under);
    const plain = dot(land, vec3(0.2126, 0.7152, 0.0722)), told = vec3(sky.add(plain)).div(max(land.add(sky), 0.01));
    builder.context.reflectedLight.indirectDiffuse.mulAssign(mix(vec3(1), told, 1 - TINT).mul(underneath(0.3)));
  }
}

/** Has a material's shadow kept in `shade`, for `RockLight` to use. */
export function keeps(mat: THREE.MeshStandardNodeMaterial, shade: N, light: () => RockLight): void {
  mat.receivedShadowNode = ((s: N) => { shade.assign(vec3(s).x); return max(vec3(s), LEAST); }) as never;
  mat.setupLightingModel = () => light() as never;
}
