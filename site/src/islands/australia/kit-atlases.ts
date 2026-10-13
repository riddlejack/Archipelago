// The kit's two atlases (pipeline/australia_rock/kit/bake_kit.mjs: the three scans' tone and normal maps, each 4096
// px square), one pair of textures for the cliff's rock (cliff/kit.ts) and the stacks' (stacks/kit.ts): decoded once
// (textures.ts shares the bitmap) and, since both now take the same Texture, uploaded once and held once on the GPU.
// Each kept its own pair until round seven's stacks landed: about 180 MB more on the GPU with the mips, and a second
// upload of 128 MB at the first frame.
import { NoColorSpace, type Texture } from 'three/webgpu';
import type { IslandContext } from '../types';
import { loadTexture } from '../textures';

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/kit`;

const held = new WeakMap<IslandContext, Promise<[Texture, Texture]>>();

/** The tone atlas and the normal atlas for this mount; freed when the island is. */
export function kitAtlases(ctx: IslandContext): Promise<[Texture, Texture]> {
  let p = held.get(ctx);
  if (!p) {
    const made = Promise.all([
      loadTexture(`${BASE}/diff.webp`, { preview: false, name: 'australia kit diffuse' }),
      loadTexture(`${BASE}/nor.webp`, { preview: false, name: 'australia kit normal', colorSpace: NoColorSpace }),
    ]);
    p = made;
    held.set(ctx, made);
    ctx.onDispose(() => {
      held.delete(ctx);
      void made.then(([d, n]) => (d.dispose(), n.dispose()), () => undefined);
    });
  }
  return p;
}
