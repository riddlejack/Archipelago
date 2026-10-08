// Sand to sea island: the slab's ground as one material. The composed ground comes with sheets that say what each
// metre is (pipeline/island_sand_to_sea.py: masks.png = loose sand, vegetation, wetness; aux.png = road, building
// footprints, the cape's measured rock; normal.png = the ground's own normal at half a metre, so crest lines stay
// crisp on a 2 m mesh). Here the sand (sand.ts) and the stone with its scrub (rock.ts) are laid by those sheets.
// The noises that break the sheets' edges are read from the grown noise tile (noise.png; sand.ts has the taps).
import * as THREE from 'three/webgpu';
import {
  float, mix, normalize, positionWorld, saturate, smoothstep, texture, transformNormalToView, vec2, vec3,
} from 'three/tsl';
import { rockSurface } from './rock';
import { SAND_BOUNCE, SAND_SKY_SHARE, SHEEN, noiseTaps, sandSurface } from './sand';

export type Layout = 'a' | 'b';


export interface GroundOptions {
  layout: Layout;
  /** the composed slab's own length along the arc and width across it, metres (meta.json's size) */
  L: number;
  W: number;
  masks: THREE.Texture;
  aux: THREE.Texture;
  normal: THREE.Texture;
  ripples: THREE.Texture;
  rockTile: THREE.Texture;
  rockTone: THREE.Texture;
  /** noise.png: four independent noises (sand.ts, noiseTaps) */
  noise: THREE.Texture;
  /** the composed slab's x from which the ground is the measured cape */
  capeFromX: number;
  /** unit vectors in the engine's world */
  windTo: [number, number];
  sunDir: [number, number, number];
  windMs: number;
}

/**
 * The composed slab's own coordinates (x along the arc from the dune end, z across from the front edge) from a world
 * position. Layout A lies with the arc left to right: world x = xs - L/2, world z = W/2 - zs. Layout B has the dune
 * end nearest: world x = W/2 - zs, world z = L/2 - xs.
 */
export function slabCoords(layout: Layout, L: number, W: number) {
  const p = positionWorld;
  return layout === 'a'
    ? { xs: p.x.add(L / 2), zs: float(W / 2).sub(p.z) }
    : { xs: float(L / 2).sub(p.z), zs: float(W / 2).sub(p.x) };
}

/** The same, for a point in JS. */
export function slabToWorld(layout: Layout, L: number, W: number, xs: number, zs: number): [number, number] {
  return layout === 'a' ? [xs - L / 2, W / 2 - zs] : [W / 2 - zs, L / 2 - xs];
}

function sheet(t: THREE.Texture, srgb = false) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function createGroundMaterial(o: GroundOptions) {
  const { xs, zs } = slabCoords(o.layout, o.L, o.W);
  // the sheets' row 0 is the front edge (zs = 0) and three flips images, so v runs the other way
  const uvS = vec2(xs.div(o.L), float(1).sub(zs.div(o.W)));
  const M = texture(sheet(o.masks), uvS);
  const A = texture(sheet(o.aux), uvS);
  const nS = texture(sheet(o.normal), uvS).xyz.mul(2).sub(1);
  const macroNormal = normalize(o.layout === 'a' ? vec3(nS.x, nS.y, nS.z.negate()) : vec3(nS.z.negate(), nS.y, nS.x.negate()));

  const noise = noiseTaps(o.noise);
  // where the sand lies: the sheet's edge broken a little, so a sand sheet thins over stone instead of ending on a line
  const p = positionWorld;
  const ragged = noise.at(p.x.div(6.5), p.z.div(6.5), 0.25, 0.95).z.mul(0.14).add(noise.at(p.x.div(1.4), p.z.div(1.4), 0.69, 0.33).w.mul(0.05));
  const sandK = smoothstep(0.38, 0.62, M.r.add(ragged));

  // (each surface is told how much of it shows, and does not read its tiles where that is nothing)
  const sand = sandSurface({ ripples: o.ripples, noise: o.noise, windTo: o.windTo, sunDir: o.sunDir, windMs: o.windMs, macroNormal, shows: sandK });
  // The foothills' ochre gives way to the cape's limestone over a few hundred metres and along no line: the bake's
  // own weight (aux.b) steps where the measured ground begins, which would draw a ruled edge down a cliff.
  const p0 = positionWorld;
  const turn = noise.solid(p0, 75, 40, 0.13, 0.47).mul(130).add(noise.solid(p0, 17, 11, 0.63, 0.81).mul(28));
  const limestone = smoothstep(o.capeFromX - 330, o.capeFromX + 60, xs.add(turn));
  const rock = rockSurface({
    tile: o.rockTile, tone: o.rockTone, noise: o.noise, macroNormal, limestone, vegetation: M.g, shows: float(1).sub(sandK),
  });

  const wet = M.b.mul(smoothstep(-1.5, 0.3, p.y)); // only the land's wetness; under the sea it is the sea's business
  const road = smoothstep(0.35, 0.65, A.r);
  const kerb = smoothstep(0.12, 0.3, A.r).mul(float(1).sub(smoothstep(0.38, 0.6, A.r))); // the mask's own edge

  let color: any = mix(rock.color, sand.color, sandK);
  color = color.mul(mix(float(1), float(0.56), saturate(wet.mul(1.15)))); // wet sand and wet stone are darker
  color = mix(color, vec3(0.2, 0.195, 0.19), road);
  color = mix(color, vec3(0.6, 0.57, 0.5), kerb.mul(0.85));
  const normal = normalize(mix(mix(rock.normal, sand.normal, sandK), macroNormal, road));

  const m = new THREE.MeshPhysicalNodeMaterial();
  m.colorNode = color;
  m.normalNode = transformNormalToView(normal);
  m.roughnessNode = mix(mix(rock.roughness, float(sand.roughness), sandK), float(0.42), saturate(wet.mul(0.9))).mul(mix(float(1), float(0.9), road));
  m.metalness = 0;
  m.specularIntensity = 0.25;
  m.sheenNode = vec3(...SHEEN).mul(sandK).mul(sand.sheen);
  m.sheenRoughness = 0.55;
  // The island's fill is the open sky (def.ts): right for stone, scrub and the lighthouse in shade. A shaded sand
  // face among dunes sees little sky and a great deal of lit sand, so the sand takes only a share of the fill and is
  // given its neighbours' warm bounce instead.
  m.aoNode = mix(float(1), float(SAND_SKY_SHARE), sandK);
  m.emissiveNode = sand.emissive.mul(sandK).mul(float(1).sub(wet)).add(sand.color.mul(vec3(...SAND_BOUNCE)).mul(sandK));
  return Object.assign(m, { sandUniforms: sand.uniforms });
}
