// Lamps on strings, round the sign of a theatre or along the eaves of a carousel (photocopy/things.py, `bulbs`). Each is a ball of glass that gives
// its own light: by day as bright as paper in the shade, by night much brighter than anything it hangs on. Far off, where a lamp is smaller than a
// dot of the picture, it is drawn as large as one and dimmer by as much, or a sign would flicker as one goes by.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, length, max, mix, normalize, oneMinus, positionGeometry, positionViewDirection, renderGroup, transformNormalToView, uniform, varying, vec3 } from 'three/tsl';
import { solid } from './casters';
import type { Source, WorldDoc } from './load';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** a dot of the picture, as a share of how far it is off */
const DOT = 0.0005;

export class Bulbs {
  readonly group = new THREE.Group();
  /** how bright white paper in the sun is, as the eye is open now */
  private readonly paper = uniform(1).setGroup(renderGroup) as N;

  private constructor(private readonly sky: Sky) { this.group.name = 'bulbs'; }

  static async load(src: Source, doc: WorldDoc, sky: Sky): Promise<Bulbs> {
    const b = new Bulbs(sky), told = doc.bulbs;
    if (!told?.count) return b;
    const rows = new Float32Array(await src.bin(told.file)), ball = new THREE.IcosahedronGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), at = new Float32Array(told.count * 4), lit = new Float32Array(told.count * 3);
    for (let i = 0; i < told.count; i++) { at.set(rows.subarray(i * 7, i * 7 + 4), i * 4); lit.set(rows.subarray(i * 7 + 4, i * 7 + 7), i * 3); }
    g.setAttribute('position', ball.attributes.position); g.setAttribute('normal', ball.attributes.normal);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('lit', new THREE.InstancedBufferAttribute(lit, 3));
    g.instanceCount = told.count;
    const mesh = new THREE.Mesh(g, b.glass());
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = true;
    b.group.add(mesh);
    return b;
  }

  private glass(): THREE.Material {
    const m = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 })), at = attribute('at', 'vec4') as N, p = positionGeometry as N;
    m.userData.snow = false;
    const wide = max(at.w, length(at.xyz.sub(cameraPosition)).mul(DOT)) as N, small = varying(at.w.div(wide).mul(at.w.div(wide))) as N, light = varying(attribute('lit', 'vec3')) as N;
    m.positionNode = at.xyz.add(p.mul(wide));
    const n = transformNormalToView(normalize(varying(p))) as N;
    m.normalNode = n;
    m.colorNode = mix(vec3(0.55, 0.52, 0.46), light, 0.35);
    // brightest in the middle, where one looks through the glass at the thread of light itself
    const middle = n.dot(positionViewDirection).clamp(0, 1) as N, dark = this.sky.darkness as N;
    m.emissiveNode = light.mul(mix(float(0.55), float(1.25), middle.mul(middle))).mul(mix(float(0.62), float(5), dark)).mul(small.max(oneMinus(dark).mul(0.35))).mul(this.paper);
    return m;
  }

  update(eased = 1): void {
    const dark = this.sky.darkness.value as number;
    this.paper.value = (dark + (1 - dark) / Math.max(1, eased) ** 0.7) / this.sky.exposure;
  }
}
