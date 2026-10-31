// The heath's leaves: an atlas baked offline (pipeline/australia_heath_atlas.py), two tiles a kind: a sprig (a twig
// and its leaves, for the cards near the camera; 0.2 m of world) and a cluster (a clump of sprigs, for the near clump
// cards and the middle distance; 0.4 m), so a leaf is its own size on either. Two maps:
//   leaves.webp  RGB each leaf's lightness and tint as factors about grey (128 is the plant's colour as it is),
//                un-premultiplied and bled outward from every leaf; A its coverage (mipmapped: the cards seen small)
//   edges.png    the signed distance to the nearest outline (0.5 on it): the cards seen large cut on it, so a leaf's
//                edge stays sharp at any magnification (the 2 m view puts leaves a few decimetres from the lens).
// Forms and sizes from the plants' descriptions (VicFlora); nothing photographed. Decoded off the main thread.
import { ClampToEdgeWrapping, NoColorSpace, type Texture } from 'three/webgpu';
import { loadTexture } from '../../textures';
import { KIND } from './field';

export const TILE = 512;
export const COLS = 4;
const ORDER: number[] = [KIND.OLEARIA, KIND.RHAGODIA, KIND.ALYXIA, KIND.LEUCOPOGON, KIND.CUSHION, KIND.MAT, KIND.SLUMP, KIND.DEAD];
/** tile index of a kind's sprig (near) and cluster (middle distance) */
export const tileOf = (kind: number, cluster: boolean): number => (ORDER.indexOf(kind) < 0 ? 0 : ORDER.indexOf(kind)) * 2 + (cluster ? 1 : 0);
/** World metres a sprig tile and a cluster tile span (the bake's SPRIG_M, CLUSTER_M). */
export const SPRIG_M = 0.2;
export const CLUSTER_M = 0.4;

export interface HeathAtlas {
  leaves: Texture;
  edges: Texture;
  dispose(): void;
}

const DIR = `${(import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/heath`;

export async function loadAtlas(): Promise<HeathAtlas> {
  const o = { colorSpace: NoColorSpace, wrap: ClampToEdgeWrapping, anisotropy: 4 };
  const [leaves, edges] = await Promise.all([
    loadTexture(`${DIR}/leaves.webp`, { ...o, name: 'australia heath leaves' }),
    loadTexture(`${DIR}/edges.png`, { ...o, name: 'australia heath leaf edges' }),
  ]);
  return {
    leaves,
    edges,
    dispose() {
      leaves.dispose();
      edges.dispose();
    },
  };
}
