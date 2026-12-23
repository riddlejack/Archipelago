// What cars-paint.ts paints, as textures. A worker does the painting (aside.ts); until it is done a car is bare paint.
import * as THREE from 'three/webgpu';
import { aside, later } from './aside';
import { SHEET, TRIM_SHEET, plan, type Plan, type PlateStyle } from './cars-paint';
import { SPECS } from './cars-shape';

export interface Sheet extends Plan { texture: THREE.DataTexture }

export function paintSheet(kind: keyof typeof SPECS, rhd: boolean): Sheet {
  return { texture: sheetTexture(aside('carSheet', { kind, rhd }), SHEET.w, SHEET.h), ...plan(SPECS[kind]) };
}

export const trimSheet = (style: PlateStyle): THREE.DataTexture => sheetTexture(aside('trimPixels', style), TRIM_SHEET.w, TRIM_SHEET.h);

function sheetTexture(coming: Promise<Uint8Array<ArrayBuffer>>, w: number, h: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(w * h * 4).fill(238), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  later(coming.then((d) => { t.image.data = d; t.needsUpdate = true; }));
  return t;
}
