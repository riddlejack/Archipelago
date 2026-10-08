// The lakefront row: the houses the tripod's view is made of, with their windows, shutters, galleries and dormers
// built, not painted. town.ts leaves the painted windows off every building this module says it models
// (`?row=painted` puts the paint back and this module off). Stub until the first build.
import type * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';

/** Is this building (by its OpenStreetMap way id) modelled here? */
export function isModelled(_osm: number): boolean {
  return false;
}

export async function createLakefront(_cut: Cut, _env: Env, _q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  return null;
}
