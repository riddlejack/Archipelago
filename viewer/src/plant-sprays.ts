// The sheet of plant-sheet.ts as textures. A worker draws it (aside.ts), so ask for it once everything that grows here has its cell.
import * as THREE from 'three/webgpu';
import { aside, later } from './aside';
import { sheetAsk, sheetSize } from './plant-sheet';

export function sprays(): { sheet: THREE.DataTexture; lean: THREE.DataTexture; rows: number; ready: Promise<void> } {
  const { rows, W, H } = sheetSize(), [t, lean] = [0, 1].map(() => new THREE.DataTexture(null, W, H));
  for (const x of [t, lean]) {
    x.magFilter = THREE.LinearFilter;
    x.minFilter = THREE.LinearMipmapLinearFilter;
    x.anisotropy = 4;
  }
  t.generateMipmaps = false;
  lean.generateMipmaps = true;
  const ready = aside('sprayPixels', sheetAsk()).then((p) => {
    t.image.data = p.sheet[0].data; t.mipmaps = p.sheet as never;
    lean.image.data = p.lean;
    t.needsUpdate = lean.needsUpdate = true;
  });
  later(ready, true);
  return { sheet: t, lean, rows, ready };
}
