// The façade's travertine as a material, true to scale (the Rome façade lane, November 24, 2026). Jack's ruling of that
// day (docs/ideation/2026-11-24-rome-facade-no-projection.verbatim.md): "I just wanted improved stone textures. I did
// not want a projection of my image onto the stone. I wanted to use the photo as a reference point". So his cover gives
// the stone, never its place: stone-shaft.webp is the visible faces of four of the giant order's shafts in his cover
// (rome-first-20250413-001, DSC_6834), each unwrapped round its own axis, its light and its height's weather taken
// out, joined round one shaft's whole circumference: 360 degrees by 12.25 m, and under it the same turned half round
// and mirrored, so 24.5 m (a whole shaft) before it repeats; 1.6 cm a texel (pipeline/holy_cities_stone/stone_tiles.py).
// Each channel is the stone's colour over its mean, stored as 0.5 + (ratio - 1): the pits, the bedding's dashes, the
// mottling, the old repairs, his travertine's own. Under its 1.6 cm, for the close views, stone-fine.webp: the pores
// along the bedding and a faint grain, 0.64 m square at 2.5 mm a texel (drawn, not his: the same script).
//
// The material (materials.ts travertine) wraps it round each column by angle and height, each column turned and
// lifted its own way so no two are alike, and lays it flat on every other face in metres (along the façade or back
// into it, by height; a level face by along and back). Nothing in it is tied to a place on the model, so it is the
// same stone from every side and at every distance; the island's own light, shelter and weather do the rest.
//
// Two textures (512 x 1536 and 256 x 256 RGBA with mips, about 4.5 MB on the GPU; 109 KB over the wire), loaded with
// the island and the reveal held for them; until they have loaded (or if one fails) the stone is drawn at its mean.
import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, Texture, type Node } from 'three/webgpu';
import { float, mix, texture, uniform, vec2, vec3 } from 'three/tsl';
import shaftUrl from './stone-shaft.webp?url';
import fineUrl from './stone-fine.webp?url';

type V3 = Node<'vec3'>;
type F = Node<'float'>;

/** The tile's size: metres round a shaft at r (its 512 texels), metres up (its 1536); the fine tile's metres. */
export const STONE_TILE = { round: 2 * Math.PI * 1.3, up: 24.5, r: 1.3, fine: 0.64 } as const;

const make = (name: string): { tex: Texture; ready: ReturnType<typeof uniform> } => {
  const tex = new Texture();
  tex.name = name;
  tex.colorSpace = NoColorSpace;
  tex.flipY = false;
  tex.premultiplyAlpha = false;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  return { tex, ready: uniform(0) };
};
const SHAFT = make('holy-cities travertine (his shafts)');
const FINE = make('holy-cities travertine (pores)');

const put = (t: { tex: Texture; ready: ReturnType<typeof uniform> }, url: string): Promise<void> =>
  fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.blob();
    })
    .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'from-image' }))
    .then((bmp) => {
      t.tex.image = bmp;
      t.tex.needsUpdate = true;
      t.ready.value = 1;
    })
    .catch((e) => console.warn('holy-cities: a travertine tile did not load; the stone is drawn at its mean', e));

let loading: Promise<void> | null = null;
/** Fetch and decode the tiles (no colour management: their values are ratios). Resolves when set, or when they failed. */
export function loadStoneTile(): Promise<void> {
  if (!loading) loading = Promise.all([put(SHAFT, shaftUrl), put(FINE, fineUrl)]).then(() => undefined);
  return loading;
}

/** The stone's colour over its mean at tile coordinates `uv` (repeating; 1 a whole tile): about 0.8 to 1.2 a channel. */
export function stoneRatio(uv: Node<'vec2'>): V3 {
  return mix(vec3(1, 1, 1), texture(SHAFT.tex, uv).rgb.add(0.5), SHAFT.ready as unknown as F) as V3;
}
/** The pores and the fine grain at metres `m` (along a face, up it): about 0.89 to 1.04 (the tile's own depth at 0.4, round 2; at 0.55 it still read as a grey speckle up close;
 * at full depth a column's base read as speckled, round two). */
export function stoneFine(m: Node<'vec2'>): F {
  const d = texture(FINE.tex, m.div(STONE_TILE.fine)).r.sub(0.5).mul(0.4).add(1);
  return mix(float(1), d, FINE.ready as unknown as F) as F;
}
/** A face's tile coordinates from metres along it and up it (the tile's rows run down the shaft, as in his frame). */
export const tileUv = (s: F, y: F): Node<'vec2'> => vec2(s.div(STONE_TILE.round), y.div(-STONE_TILE.up));
