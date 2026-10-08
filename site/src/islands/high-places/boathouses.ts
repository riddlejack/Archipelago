// The water's edge of the town: boathouses on their piles, landing stages, the quay's wall. Stub until the
// first build. `?edge=0` turns it off.
import type * as THREE from 'three/webgpu';
import type { Cut } from './cut';
import type { Env } from './light';

/** Is this building (by its OpenStreetMap way id) drawn here in place of the fitted town's version? */
export function isBoathouse(_osm: number): boolean {
  return false;
}

export async function createWatersEdge(_cut: Cut, _env: Env, _q: URLSearchParams): Promise<{ object: THREE.Object3D } | null> {
  return null;
}
