// Sand to sea island: the dune sand. A node material (three.js TSL, so it runs on WebGPU and on the WebGL2 fallback).
// The bar is Jack's own dune photographs (DSC_5104, DSC_5106; sand he finds dreamlike); the
// colours in SAND were read from them (lit face, lee shadow) and nothing of the photographs is drawn.
//
// What is on the surface: wind ripples from a grown tile (ripples.png, pipeline/island_sand_to_sea_ripples.py),
// laid across the modelled wind and read at three sizes that hand over to one another with distance, so the sand has
// its corduroy whether the camera is a metre or a kilometre away; none on a slip face (sand that has just slid has no
// ripples); long pale streaks down the wind; a soft sheen at a glancing angle and a few grains that flash.
import * as THREE from 'three/webgpu';
import {
  cameraPosition, cross, dFdx, dFdy, dot, float, floor, fract, length, max, mix, mx_noise_float, normalWorld, normalize,
  positionWorld, pow, saturate, sin, smoothstep, texture, transformNormalToView, uniform, vec2, vec3,
} from 'three/tsl';

export const SAND = {
  /** linear albedo of the lit sand; with the lab's sun and tone curve it lands on the photographs' lit face */
  albedo: [0.80, 0.375, 0.085] as [number, number, number],
  /** ripples in one tile of ripples.png */
  wavesPerTile: 26,
  /** ripple wavelengths in metres: the true one, then two larger ones that stand in for it from further off */
  wavelengths: [0.11, 0.62, 3.4] as [number, number, number],
};

export interface SandOptions {
  /** ripples.png: RGB tangent normal (x downwind), A height */
  ripples: THREE.Texture;
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  /** unit vector to the sun, world space (for the grains that flash) */
  sunDir: [number, number, number];
  /** the modelled wind's speed at 10 m, metres a second */
  windMs?: number;
  /** a world-space normal node to use instead of the mesh's own (a baked normal map with crisper crests) */
  macroNormal?: any;
}

/** The sand as nodes (colour, world normal, flash), for a ground that is sand in one place and rock in another. */
export function sandSurface(o: SandOptions) {
  const tex = o.ripples;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.flipY = false; // the normal's y runs down the image's rows
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;

  const u = {
    wind: uniform(new THREE.Vector2(o.windTo[0], o.windTo[1])),
    sun: uniform(new THREE.Vector3(...o.sunDir)),
    albedo: uniform(new THREE.Color().setRGB(...SAND.albedo, THREE.LinearSRGBColorSpace)),
    ripple: uniform(0.8), // strength of the ripple normals
    swell: uniform(1.0), // the low swells on a dune's back, to the light
    sparkle: uniform(1.0),
    time: uniform(0), // seconds; the stage sets it each frame (and can hold it)
    blow: uniform(1.0), // how much sand is in the air along the ground: 0 a still day, 1 the modelled afternoon
    windMs: uniform(o.windMs ?? 8), // metres a second at 10 m (the record's)
  };

  const p = positionWorld;
  const N0 = normalize(o.macroNormal ?? normalWorld);
  const along = p.x.mul(u.wind.x).add(p.z.mul(u.wind.y)); // metres downwind
  const across = p.z.mul(u.wind.x).sub(p.x.mul(u.wind.y)); // metres across it
  // A dune's back is never one clean curve: low swells a few metres to a few tens of metres long ride on it, lying
  // across the wind, and they are what the light pools in (the soft dark and light of the photographs' foregrounds).
  // They are given to the light only (a slope of a few degrees), not to the mesh.
  const wind3 = vec3(u.wind.x, 0, u.wind.y);
  const side3 = vec3(u.wind.y.negate(), 0, u.wind.x);
  const swellA = mx_noise_float(vec3(along.div(34), across.div(85), 1.3)).mul(0.2)
    .add(mx_noise_float(vec3(along.div(9.5), across.div(27), 4.6)).mul(0.085));
  const swellB = mx_noise_float(vec3(along.div(70), across.div(46), 8.2)).mul(0.1);
  const gentle = smoothstep(0.82, 0.93, N0.y); // none on a slip face
  const N = normalize(N0.add(wind3.mul(swellA).add(side3.mul(swellB)).mul(gentle).mul(u.swell)));
  // metres of ground one pixel covers (the larger of the two screen directions, so a foreshortened slope counts as far)
  const footprint = max(length(dFdx(p)), length(dFdy(p))).max(1e-4);

  // where there are ripples: not on a slip face (steep and facing downwind), thinner on anything steep
  const lee = saturate(dot(N, wind3).mul(3.0));
  const steep = smoothstep(0.90, 0.845, N.y); // 26 to 32 degrees
  const slip = steep.mul(lee);
  // and not everywhere alike: the ripples stand up in some stretches and lie nearly flat in others
  const stand = smoothstep(-0.55, 0.35, mx_noise_float(vec3(p.x.div(46), p.z.div(46), 21.9)));
  const standNear = mx_noise_float(vec3(along.div(7), across.div(13), 30.7)).mul(0.5).add(0.5);
  const rippled = float(1).sub(slip).mul(mix(0.35, 1.0, stand)).mul(mix(0.55, 1.0, standNear));

  const octave = (lambda: number, seed: number) => {
    const tile = lambda * SAND.wavesPerTile;
    // crests bend a little over tens of wavelengths, differently at each size, so the three never line up
    const f = 1 / (lambda * 60);
    const warp = vec2(
      mx_noise_float(vec3(p.x.mul(f), p.z.mul(f), seed)),
      mx_noise_float(vec3(p.z.mul(f), p.x.mul(f), seed + 11.3)),
    ).mul(lambda * 3.2);
    return texture(tex, vec2(along, across).add(warp).div(tile));
  };
  const [l0, l1, l2] = SAND.wavelengths;
  const t0 = octave(l0, 1.7);
  const t1 = octave(l1, 5.1);
  const t2 = octave(l2, 9.4);
  // a size shows once its ripple is a few pixels wide, and gives way as the next size down comes in
  const seen = (lambda: number) => smoothstep(1.3, 3.2, float(lambda).div(footprint));
  const w0 = seen(l0);
  const w1 = seen(l1).mul(float(1).sub(smoothstep(2.0, 5.0, float(l0).div(footprint)))).mul(0.6);
  const w2 = seen(l2).mul(float(1).sub(smoothstep(2.0, 5.0, float(l1).div(footprint)))).mul(0.28);
  const slopeXY = t0.xy.mul(2).sub(1).mul(w0)
    .add(t1.xy.mul(2).sub(1).mul(w1))
    .add(t2.xy.mul(2).sub(1).mul(w2))
    .mul(u.ripple).mul(rippled);
  const rippleHeight = t0.a.sub(0.5).mul(w0).add(t1.a.sub(0.5).mul(w1).mul(0.6)).add(t2.a.sub(0.5).mul(w2).mul(0.4)).mul(rippled);

  // the ripples' frame on the slope: T downwind along the surface, B across it
  const T = normalize(wind3.sub(N.mul(dot(wind3, N))));
  const B = cross(T, N);
  const n = normalize(T.mul(slopeXY.x).add(B.mul(slopeXY.y)).add(N));

  // tone: pale streaks combed down the wind, slow patches, troughs a touch darker than crests, slid sand a touch paler
  const streak = mx_noise_float(vec3(along.div(120), across.div(9), 3.3));
  const patch = mx_noise_float(vec3(p.x.div(70), p.z.div(70), 7.7));
  const tone = float(1).add(streak.mul(0.045)).add(patch.mul(0.05)).add(rippleHeight.mul(0.13)).add(slip.mul(0.05));

  // sand on the move: thin pale streamers snaking down the wind close to the ground, in gusts that travel with it.
  // They run over windward backs and crests and die in the lee. Near the ground the air moves at about half the
  // record's 10 m speed; the gust fronts travel at the full speed.
  const run = along.sub(u.time.mul(u.windMs).mul(0.5));
  const meander = mx_noise_float(vec3(along.div(55), across.div(40), u.time.mul(0.05))).mul(9);
  const snakeA = float(1).sub(mx_noise_float(vec3(run.div(42), across.add(meander).div(3.6), u.time.mul(0.11))).abs());
  const snakeB = float(1).sub(mx_noise_float(vec3(run.div(19), across.add(meander).div(1.7), u.time.mul(0.17).add(4))).abs());
  const gust = smoothstep(-0.25, 0.55, mx_noise_float(vec3(along.sub(u.time.mul(u.windMs)).div(260), across.div(170), u.time.mul(0.02))));
  const exposed = saturate(float(1).sub(lee.mul(steep).mul(1.4))).mul(smoothstep(-0.25, 0.1, dot(N, wind3).negate().add(0.12)));
  const near = float(1).sub(smoothstep(6, 26, footprint)); // from very far the streamers melt into the tone
  const streamers = pow(snakeA, 7).mul(0.75).add(pow(snakeB, 9).mul(0.45)).mul(gust).mul(exposed).mul(u.blow).mul(near);

  // grains that flash: sparse cells whose own facet happens to mirror the sun; cell size follows the pixel so they
  // neither crawl nor vanish with distance
  const lod = floor(footprint.log2());
  const cell = pow(float(2), lod).mul(1.6);
  const g = vec3(p.x, p.y, p.z).div(cell);
  const gi = floor(g);
  const rnd = fract(sin(dot(gi, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
  const rnd2 = fract(sin(dot(gi, vec3(269.5, 183.3, 246.1))).mul(43758.5453));
  const V = normalize(cameraPosition.sub(p));
  const H = normalize(V.add(u.sun));
  const facet = normalize(n.add(vec3(rnd.sub(0.5), 0, rnd2.sub(0.5)).mul(0.9)));
  const flash = pow(saturate(dot(facet, H)), 220).mul(smoothstep(0.93, 1.0, rnd)).mul(saturate(dot(N, u.sun).mul(4)))
    .mul(float(1).sub(smoothstep(0.08, 0.4, footprint))); // only near: from across the slab they would be specks

  return {
    uniforms: u,
    // a streamer is sand in the air, lit: paler and a little cooler than the packed surface under it
    color: mix(u.albedo.mul(tone), vec3(0.93, 0.74, 0.47), saturate(streamers.mul(0.55))),
    /** world space, unit */
    normal: n,
    emissive: vec3(1.0, 0.93, 0.8).mul(flash).mul(u.sparkle).mul(2.2),
    roughness: 0.94,
    sheen: 0.3,
  };
}

/** A material that is sand everywhere (the lab bench). */
export function createSandMaterial(o: SandOptions) {
  const sfc = sandSurface(o);
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.colorNode = sfc.color;
  m.normalNode = transformNormalToView(sfc.normal);
  m.roughness = sfc.roughness;
  m.metalness = 0;
  m.specularIntensity = 0.22;
  m.sheen = sfc.sheen;
  m.sheenRoughness = 0.55;
  m.sheenColor = new THREE.Color().setRGB(...SHEEN, THREE.LinearSRGBColorSpace);
  m.aoNode = float(SAND_SKY_SHARE);
  m.emissiveNode = sfc.emissive.add(sfc.color.mul(vec3(...SAND_BOUNCE)));
  return Object.assign(m, { sandUniforms: sfc.uniforms });
}

/** The sand's glancing sheen, linear. */
export const SHEEN: [number, number, number] = [1.0, 0.72, 0.38];

/** How much of the scene's sky fill the sand takes (the rest of its shade is its own bounce, below). */
export const SAND_SKY_SHARE = 0.14;
/** The light a shaded sand face gets from the lit sand round it, as a share of its own colour, linear: warm, so a lee
 * face goes the deep brown of the photographs (86, 48, 16 in DSC_5106), never grey. */
export const SAND_BOUNCE: [number, number, number] = [0.034, 0.016, 0.005];
