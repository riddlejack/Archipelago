// The kit's two atlases (pipeline/australia_rock/kit/bake_kit.mjs: the three scans' tone and normal maps, each 4096
// px square), one pair of textures for the cliff's rock (cliff/kit.ts) and the stacks' (stacks/kit.ts): decoded once
// (textures.ts shares the bitmap) and, since both now take the same Texture, uploaded once and held once on the GPU.
// Each kept its own pair until round seven's stacks landed: about 180 MB more on the GPU with the mips, and a second
// upload of 128 MB at the first frame.
// (r7 download) Sent smaller: the tone atlas at 4096 px and WebP q50 (2.70 MB to 1.35), the normal atlas at 2048 px
// and q88 (3.87 MB to 0.98; 64 MB less on the GPU before its mips), with no difference seen at W4, P3, P4, S1, P1 or
// the start view (bake_kit.mjs SEND). `?kitdl=0` loads the atlases before (diff-r7.webp, nor-r7.webp: lab files the
// bake writes with KIT_BEFORE=1) and has the workers fetch the fine level at once (kit-lib.ts).
import { NoColorSpace, type Texture } from 'three/webgpu';
import type { IslandContext } from '../types';
import { loadTexture } from '../textures';

const BASE = `${((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '')}/_islands/australia/kit`;

const held = new WeakMap<IslandContext, Promise<[Texture, Texture]>>();

/** The tone atlas and the normal atlas for this mount; freed when the island is. */
export function kitAtlases(ctx: IslandContext): Promise<[Texture, Texture]> {
  let p = held.get(ctx);
  if (!p) {
    const r7 = ctx.query.get('kitdl') === '0' ? '-r7' : '';
    const made = Promise.all([
      loadTexture(`${BASE}/diff${r7}.webp`, { preview: false, name: 'australia kit diffuse' }),
      loadTexture(`${BASE}/nor${r7}.webp`, { preview: false, name: 'australia kit normal', colorSpace: NoColorSpace }),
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
