// Sand to sea island: the dune sand. A node material (three.js TSL, so it runs on WebGPU and on the WebGL2 fallback).
// The bar is Jack's own dune photographs (DSC_5104, DSC_5106; sand he finds dreamlike); the
// colours in SAND were read from them (lit face, lee shadow) and nothing of the photographs is drawn.
//
// What is on the surface: wind ripples from a grown tile (ripples.png, pipeline/island_sand_to_sea_ripples.py),
// laid across the modelled wind and read at three sizes that hand over to one another with distance, so the sand has
// its corduroy whether the camera is a metre or a kilometre away; none on a slip face (sand that has just slid has no
// ripples); long pale streaks down the wind; a soft sheen at a glancing angle and a few grains that flash.
//
// Every slow noise here (the swells, where the ripples stand, the bends in their crests, the streaks, the streamers
// and the gusts) is read from one grown tile (noise.png, pipeline/island_sand_to_sea_noise.py), not computed: it is
// the same gradient noise, made once. Computed for every pixel, the ground's thirty noises were two thirds of its frame.
import * as THREE from 'three/webgpu';
import {
  Fn, If, cameraPosition, cos, cross, dFdx, dFdy, dot, float, floor, fract, length, max, mix, normalWorld, normalize,
  positionWorld, pow, property, saturate, sin, smoothstep, texture, transformNormalToView, uniform, vec2, vec3, vec4,
} from 'three/tsl';

export const SAND = {
  /** linear albedo of the lit sand; with the lab's sun and tone curve it lands on the photographs' lit face */
  albedo: [0.80, 0.37, 0.07] as [number, number, number],
  /** ripples in one tile of ripples.png */
  wavesPerTile: 26,
  /** ripple wavelengths in metres: the true one (his frame's near ripples are 15 to 20 cm from crest to crest, measured on
   * DSC_5106 from the lens' height), then two larger ones that stand in for it from further off */
  wavelengths: [0.17, 0.62, 3.4] as [number, number, number],
};

/** Lattice cells across noise.png (the script's default; eight texels a cell). */
export const NOISE_CELLS = 64;

/**
 * The ground's noises, read from the grown tile. `at(u, v)` takes a point in lattice cells (what mx_noise_float took)
 * and gives four independent noises about zero, each with that function's spread (standard deviation 0.27), so one
 * tap serves a use that wants two or four. A feature d metres long is u = metres / d; the tile then repeats every
 * 64 d, which for all but the finest detail is wider than the ground it lies on. `ou`, `ov` start a use somewhere
 * else on the tile (in tiles), so no two uses show one pattern.
 * The tile is read at its full size whatever the distance, as the computed noise was (a noise finer than a pixel
 * stays a grain, it is not averaged away: the scrub's mats keep their ragged edge from across the slab), so it has
 * no smaller copies, and a tap may sit anywhere: after a step from bed to bed, or in the veil's vertex stage.
 */
export function noiseTaps(tile: THREE.Texture) {
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.colorSpace = THREE.NoColorSpace;
  tile.flipY = false;
  tile.generateMipmaps = false;
  tile.minFilter = tile.magFilter = THREE.LinearFilter;
  tile.needsUpdate = true;
  const at = (u: any, v: any, ou = 0, ov = 0): any =>
    texture(tile, vec2(u, v).div(NOISE_CELLS).add(vec2(ou, ov))).level(0).mul(2).sub(1);
  /**
   * A noise of all three axes from the flat tile: `across` metres a cell on the map, `up` metres a cell in height.
   * The map's pattern turns over with height (the four channels in turn), so a cliff, which has no width on the
   * map, still changes down its face, and a slope is not combed along its fall. It comes round again every four
   * cells of height, which a ground that is one sheet can never show.
   */
  const solid = (p: any, across: number, up: number, ou = 0, ov = 0): any =>
    turning(at(p.x.div(across), p.z.div(across), ou, ov), p.y.div(up));
  return { at, solid };
}

/**
 * A noise that changes where it stands (what a walk along the computed noise's third axis did): the tap's four
 * channels taken in turn, each giving way to the next over one unit of `c`, with weights whose squares sum to one,
 * so the spread holds while the pattern turns over.
 */
export function turning(tap: any, c: any) {
  const away = fract(c.sub(vec4(0, 1, 2, 3)).mul(0.25).add(0.5)).mul(4).sub(2); // each channel's distance from its turn, -2..2
  return dot(tap, max(cos(away.mul(Math.PI / 2)), 0));
}

/**
 * The gusts: fronts some 260 m deep and 170 m wide that travel down the wind at the record's speed and slowly change.
 * A noise about zero. The sand's streamers and the veil off the crests (dust.ts) both read it, so a brink streams
 * while the streamers under it run.
 */
export function gustNoise(noise: ReturnType<typeof noiseTaps>, along: any, across: any, time: any, windMs: any) {
  return turning(noise.at(along.sub(time.mul(windMs)).div(260), across.div(170), 0.47, 0.23), time.mul(0.02));
}

/**
 * One tap of a tile, taken only where `counts` is above nothing; elsewhere the tile is not read and the tap is `idle`.
 * A tap whose weight is nothing costs as much as any other, and the dearest are ones nobody sees: a side of the
 * stone that a flat ground does not face is read edge-on, at the sampler's full anisotropy. A shader may not measure
 * a pixel's reach inside a branch, so the tap is handed it: `dx` and `dy`, how far `uv` moves over one pixel across
 * and one down. The filtering is then an ordinary tap's.
 * Two things about the reach, both found by drawing a frame with every tap taken and one with the branches and
 * taking the difference (they must agree to a level in 255):
 *  - Derive it from the ground's own reach (dFdx and dFdy of the world position, which the weights use as well),
 *    never from dFdx(uv) of a point nothing else measures. A measure used only inside the branch is moved inside it
 *    by the GPU's compiler, where it is wrong beside any pixel that does not take the branch.
 *  - It and the point are set down by assignment before the branch, not left to `toVar` for the shader's writer to
 *    place. Two taps may share them, and what is first worked out inside one tap's branch is not there for the other
 *    when the first is not taken: the stone's scrub came out wrong wherever its middle tone was skipped.
 */
export function tapWhere(t: THREE.Texture, uv: any, dx: any, dy: any, counts: any, idle: [number, number, number, number]): any {
  return Fn(() => {
    const at = property('vec2'), gx = property('vec2'), gy = property('vec2'), out = property('vec4');
    at.assign(uv);
    gx.assign(dx);
    gy.assign(dy);
    out.assign(vec4(...idle));
    If(counts.greaterThan(0), () => {
      out.assign(texture(t, at).grad(gx, gy));
    });
    return out;
  })();
}

export interface SandOptions {
  /** ripples.png: RGB tangent normal (x downwind), A height */
  ripples: THREE.Texture;
  /** noise.png: four independent noises (see noiseTaps) */
  noise: THREE.Texture;
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  /** unit vector to the sun, world space (for the grains that flash) */
  sunDir: [number, number, number];
  /** the modelled wind's speed at 10 m, metres a second */
  windMs?: number;
  /** a world-space normal node to use instead of the mesh's own (a baked normal map with crisper crests) */
  macroNormal?: any;
  /** 0..1 how much of this ground is sand to the eye (left out: all of it); where it is 0 the ripples are not read */
  shows?: any;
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
    ripple: uniform(0.6), // strength of the ripple normals
    swell: uniform(1.0), // the low swells on a dune's back, to the light
    sparkle: uniform(1.0),
    time: uniform(0), // seconds; the stage sets it each frame (and can hold it)
    blow: uniform(1.0), // how much sand is in the air along the ground: 0 a still day, 1 the modelled afternoon
    windMs: uniform(o.windMs ?? 8), // metres a second at 10 m (the record's)
  };

  const noise = noiseTaps(o.noise);
  const p = positionWorld;
  const N0 = normalize(o.macroNormal ?? normalWorld);
  const along = p.x.mul(u.wind.x).add(p.z.mul(u.wind.y)); // metres downwind
  const across = p.z.mul(u.wind.x).sub(p.x.mul(u.wind.y)); // metres across it
  // A dune's back is never one clean curve: low swells a few metres to a few tens of metres long ride on it, lying
  // across the wind, and they are what the light pools in (the soft dark and light of the photographs' foregrounds).
  // They are given to the light only (a slope of a few degrees), not to the mesh.
  // (Where each of the sand's seven still noises starts on the tile, and which channel it reads, is noise.json's
  // `anchors`: the stretch of the tile most like the noise as it was computed, on the ground the dune vantage's
  // frame shows. So the sand beside his photograph keeps its large swells and the stretches where its ripples stand
  // (alike 0.8 to 1.0 there; the streaks and patches of tone less, 0.6 to 0.7); everywhere else the pattern is new.
  // Bake the tile again and these must be copied again.)
  const wind3 = vec3(u.wind.x, 0, u.wind.y);
  const side3 = vec3(u.wind.y.negate(), 0, u.wind.x);
  const swellA = noise.at(along.div(34), across.div(85), 0.9062, 0.625).y.mul(0.2)
    .add(noise.at(along.div(9.5), across.div(27), 0.3457, 0.3672).x.mul(0.085));
  const swellB = noise.at(along.div(70), across.div(46), 0.0566, 0.4844).w.mul(0.1);
  // (The rolls a lens standing on a back sees under its feet, a few metres long, are in the ground itself: the bake's
  // ROLLS. Given to the light alone they did not bend the ripples' lines, and the back stayed a ruled flat sheet.)
  const gentle = smoothstep(0.82, 0.93, N0.y); // none on a slip face
  // the pixel's reach on the ground, across and down; the metres of ground one pixel covers are the larger of the
  // two (so a foreshortened slope counts as far)
  const reachX = dFdx(p), reachY = dFdy(p);
  const footprint = max(length(reachX), length(reachY)).max(1e-4);
  // The swells have their full depth (some seven degrees) only for a camera standing among them, where a low sun
  // must pool on the back as it does in his foreground: light on the rises, soft shade lying in the hollows. From
  // across the slab they keep the three degrees they had, or they would mottle every dune.
  const among = float(1).sub(smoothstep(0.1, 0.55, footprint));
  const N = normalize(N0.add(wind3.mul(swellA).add(side3.mul(swellB)).mul(gentle).mul(u.swell).mul(mix(float(1), float(2.4), among))));

  // where there are ripples: not on a slip face (steep and facing downwind), thinner on anything steep
  const lee = saturate(dot(N, wind3).mul(3.0));
  const steep = smoothstep(0.90, 0.845, N.y); // 26 to 32 degrees
  const slip = steep.mul(lee);
  // and not everywhere alike: the ripples stand up in some stretches and lie nearly flat in others
  const stand = smoothstep(-0.55, 0.35, noise.at(p.x.div(46), p.z.div(46), 0.7656, 0.5312).w);
  const standNear = noise.at(along.div(7), across.div(13), 0.1133, 0.3027).y.mul(0.5).add(0.5);
  // (nor in the wind's shadow just over a brink: any face turned downwind by more than a few degrees is smooth.
  // Without this the ripples run on under each crest into grazing light and stitch a dark dotted seam along it.)
  const sheltered = smoothstep(0.06, 0.24, dot(N0, wind3));
  const rippled = float(1).sub(slip).mul(float(1).sub(sheltered)).mul(mix(0.2, 1.0, stand)).mul(mix(0.45, 1.0, standNear));

  // a size shows once its ripple is a few pixels wide, and gives way as the next size down comes in
  const [l0, l1, l2] = SAND.wavelengths;
  const seen = (lambda: number) => smoothstep(1.3, 3.2, float(lambda).div(footprint));
  const w0 = seen(l0);
  const w1 = seen(l1).mul(float(1).sub(smoothstep(2.0, 5.0, float(l0).div(footprint)))).mul(0.6);
  const w2 = seen(l2).mul(float(1).sub(smoothstep(2.0, 5.0, float(l1).div(footprint)))).mul(0.28);
  // the tile at one size, read only where that size is seen (at most two of the three at any distance), where the
  // ripples stand, and where there is sand
  const octave = (lambda: number, weight: any, ou: number, ov: number) => {
    const tile = lambda * SAND.wavesPerTile;
    // crests bend a little over tens of wavelengths, differently at each size, so the three never line up (one tap
    // of the noise: two of its four are the bend's two parts)
    // and waver over a dozen (a second tap): his crests are never ruled lines, each wanders half a wavelength
    const f = 1 / (lambda * 60);
    const waver = noise.at(p.x.mul(f * 5.5), p.z.mul(f * 5.5), ov, ou).z.mul(lambda * 1.5);
    const warp = noise.at(p.x.mul(f), p.z.mul(f), ou, ov).xy.mul(lambda * 4.5).add(vec2(waver, 0));
    const uv = vec2(along, across).add(warp).div(tile);
    // the tap's reach: the pixel's reach on the ground laid along the wind and across it (the bend would add under a
    // tenth to it, and is left out)
    const onWind = (r: any) => vec2(r.x.mul(u.wind.x).add(r.z.mul(u.wind.y)), r.z.mul(u.wind.x).sub(r.x.mul(u.wind.y))).div(tile);
    return tapWhere(tex, uv, onWind(reachX), onWind(reachY), weight.mul(rippled).mul(o.shows ?? 1), [0.5, 0.5, 1, 0.5]);
  };
  const t0 = octave(l0, w0, 0.17, 0.43);
  const t1 = octave(l1, w1, 0.51, 0.91);
  const t2 = octave(l2, w2, 0.79, 0.27);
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
  const streak = noise.at(along.div(120), across.div(9), 0.5645, 0.6348).z;
  const patch = noise.at(p.x.div(70), p.z.div(70), 0.4922, 0.7285).w;
  // (the troughs: a lens low over the sand looks into each ripple's lee, which a flat sheet with a normal map cannot
  // show it; so near the lens a trough is darker by a sixth than its crests. Tried and found: with the normals turned
  // down and the troughs left to this alone (0.8 and 0.5) the ripples are hairlines ruled on a flat sheet)
  const tone = float(1).add(streak.mul(0.045)).add(patch.mul(0.05)).add(rippleHeight.mul(mix(float(0.13), float(1.0), among))).add(slip.mul(0.05));

  // sand on the move: thin pale streamers snaking down the wind close to the ground, in gusts that travel with it.
  // They run over windward backs and crests and die in the lee. Near the ground the air moves at about half the
  // record's 10 m speed; the gust fronts travel at the full speed. (The tile slides under the ground at those speeds,
  // and each noise turns over where it stands at the rate it had when it was computed.)
  const run = along.sub(u.time.mul(u.windMs).mul(0.5));
  const meander = turning(noise.at(along.div(55), across.div(40), 0.31, 0.77), u.time.mul(0.05)).mul(9);
  const snakeA = float(1).sub(turning(noise.at(run.div(42), across.add(meander).div(3.6), 0.05, 0.37), u.time.mul(0.11)).abs());
  const snakeB = float(1).sub(turning(noise.at(run.div(19), across.add(meander).div(1.7), 0.61, 0.13), u.time.mul(0.17).add(4)).abs());
  const gust = smoothstep(-0.25, 0.55, gustNoise(noise, along, across, u.time, u.windMs));
  const exposed = saturate(float(1).sub(lee.mul(steep).mul(1.4))).mul(smoothstep(-0.25, 0.1, dot(N, wind3).negate().add(0.12)));
  // from very far the streamers melt into the tone; and they are for the island seen from the air. A lens standing
  // on the sand does not see them (his frame shows none on its near back: what blows there is too thin to see from
  // beside it), and drawn there they are pale rays running to the horizon.
  const near = float(1).sub(smoothstep(6, 26, footprint)).mul(smoothstep(0.07, 0.3, footprint));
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
