// Umbrellas of clear plastic, as many carry in Japan and Korea. Everybody else's is part of the one who holds it
// (person-gear.ts); these let through what is behind them, so they are drawn after all that, all of them at once.
import * as THREE from 'three/webgpu';
import { attribute, float, fwidth, max, mix, oneMinus, positionWorld, smoothstep, vec3 } from './nodes';
import { solid } from './casters';
import { lampLight } from './lamplight';

/** how many can be up near enough to be seen through, how far out the ribs go and how low they come */
const MOST = 200, WIDE = 0.49, LOW = 0.235, BOW = 1.22, RIBS = 8, RINGS = 5;
/** the middle of its top, as whoever holds it stands (person-gear.ts): high and far enough back to leave the face to be seen */
export const TOP = [0.098, 2.030, 0.030] as const;

/** A point of an umbrella, from the middle of its top: `q` out from there, `a` round. */
function canopy(q: number, a: number): [number, number, number] {
  const R = (WIDE * Math.sin(q * BOW)) / Math.sin(BOW), z = Math.cos(a) * R;
  return [Math.sin(a) * R, (LOW * (Math.cos(q * BOW) - 1)) / (1 - Math.cos(BOW)), z];
}

export class ClearUmbrellas {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();

  constructor() {
    const P: number[] = [], M: number[] = [], O: number[] = [], I: number[] = [], n = RIBS * 2, p = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    for (let r = 0; r <= RINGS; r++) for (let i = 0; i <= n; i++) {
      const q = r / RINGS, a = (i / n) * Math.PI * 2, flat = 1 - 0.055 * (i % 2) * q;
      p.fromArray(canopy(q, a));
      P.push(p.x * flat, p.y + 0.012 * (i % 2) * q * q, p.z * flat);
      const e = Math.max(q, 0.02);
      u.fromArray(canopy(e, a + 0.01)).sub(v.fromArray(canopy(e, a - 0.01)));
      v.fromArray(canopy(e + 0.01, a)).sub(p.fromArray(canopy(e - 0.01, a)));
      M.push(...v.cross(u).normalize().toArray()); O.push((i / n) * RIBS, q);
      if (r < RINGS && i < n) { const a = r * (n + 1) + i, b = a + n + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M, 3)); g.setAttribute('panel', new THREE.Float32BufferAttribute(O, 2).setUsage(THREE.StaticDrawUsage));
    g.setIndex(I);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const at = attribute('panel', 'vec2') as any, m = solid(new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.14, metalness: 0 }));
    // the wire of each rib, the white band round the edge, and the plastic between, a little milky
    const rib = at.x.sub(at.x.add(0.5).floor()).abs().mul(at.y).mul(0.36), wide = fwidth(rib).max(0.0005), wire = oneMinus(smoothstep(float(0.0028).sub(wide).max(0), wide.add(0.0028), rib)), edge = smoothstep(0.93, 0.95, at.y);
    const plastic = mix(vec3(0.66, 0.70, 0.71), vec3(0.72, 0.73, 0.73), edge);
    m.colorNode = plastic;
    // lamps shine through it from above
    m.emissiveNode = plastic.mul(lampLight(positionWorld)).mul(0.8);
    m.opacityNode = max(max(wire.mul(0.62), edge.mul(0.72)), float(0.20));
    this.mesh = new THREE.InstancedMesh(g, m, MOST);
    this.mesh.name = 'clear umbrellas'; this.mesh.frustumCulled = this.mesh.visible = false; this.mesh.count = 0; this.mesh.renderOrder = 3; this.mesh.receiveShadow = true;
  }

  begin(): void { this.mesh.count = 0; }
  /** One more: the middle of its top, how it is turned, how large whoever holds it is, and how far it has opened. */
  add(at: THREE.Vector3, turned: THREE.Quaternion, big: number, open: number): void {
    if (this.mesh.count < MOST && open > 0) this.mesh.setMatrixAt(this.mesh.count++, this.m.compose(at, turned, this.size.set(big * (0.07 + 0.93 * open), big, big * (0.07 + 0.93 * open))));
  }
  end(): void { const { mesh } = this; if ((mesh.visible = mesh.count > 0)) mesh.instanceMatrix.needsUpdate = true; }
}
