// Construction "cross", the control: each bush is three upright cards crossed through its middle, each carrying one
// whole crown from the atlas. It reads from the side and is expected to fail from above; it is here so the
// difference is on the table.
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, float, normalGeometry, normalize, positionLocal, texture, transformDirection, uv, vec3, vec4 } from 'three/tsl';
import type { Built, Builder } from './leaves';
import { turn } from './materials';
import { mulberry32 } from './rng';
import { swayOffset } from './sway';

interface Sprite { id: string; kind: 'sage' | 'rabbitbrush'; rect: [number, number, number, number]; heightFt: number; widthFt: number }
interface Atlas { size: [number, number]; sprites: Sprite[] }

function crossGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI, c = Math.cos(a), s = Math.sin(a), f = k * 4;
    pos.push(-0.5 * c, 0, -0.5 * s, 0.5 * c, 0, 0.5 * s, 0.5 * c, 1, 0.5 * s, -0.5 * c, 1, -0.5 * s);
    for (let i = 0; i < 4; i++) nrm.push(-s, 0, c);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

export async function crossBuilder(atlasUrl: string, jsonUrl: string): Promise<Builder> {
  const [tex, atlas] = await Promise.all([new THREE.TextureLoader().loadAsync(atlasUrl), fetch(jsonUrl).then((r) => r.json() as Promise<Atlas>)]);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }); // single sheets: both faces cast
  const iBase = attribute('iBase', 'vec4'), iQuat = attribute('iQuat', 'vec4'), iBush = attribute('iBush', 'vec4'), iCell = attribute('iCell', 'vec4'), iSize = attribute('iSize', 'vec4');
  const world = turn(positionLocal.mul(vec3(iSize.x, iSize.y, iSize.x)), iQuat).add(iBase.xyz);
  m.positionNode = world.add(swayOffset(world, iBush));
  // an upright card has no top to catch the sun: shade it as if it leant back, which is the kindest thing for it
  const leant: any = normalize(turn(normalGeometry, iQuat).mul(0.25).add(vec3(0, 1, 0)));
  m.normalNode = transformDirection(leant.toVarying('vCrossN'), cameraViewMatrix);
  const t = texture(tex, iCell.xy.add(uv().mul(iCell.zw)));
  m.colorNode = vec4(t.rgb.mul(1.1), t.a);
  m.alphaTest = 0.5;
  m.alphaToCoverage = true;
  m.maskShadowNode = t.a.greaterThan(0.45);
  m.roughnessNode = float(0.8);
  m.metalnessNode = float(0);
  const geo = crossGeometry();
  const big = (s: Sprite) => s.rect[2] >= 240;
  return (placed, lods): Built => {
    const shown = placed.map((_, i) => i).filter((i) => lods[i] >= 0);
    const n = shown.length;
    const d = new Float32Array(Math.max(1, n) * 20); // iBase, iQuat, iBush, iCell, iSize in one buffer
    shown.forEach((bi, i) => {
      const p = placed[bi], q = p.bush.params, r = mulberry32(q.seed ^ 0xc105), w = i * 20;
      // the crown from the atlas nearest this bush's proportions, among the larger cuts of its kind
      const pool = atlas.sprites.filter((s) => s.kind === q.species && big(s));
      const want = q.height / q.width;
      pool.sort((a, b) => Math.abs(a.rect[3] / a.rect[2] - want) - Math.abs(b.rect[3] / b.rect[2] - want));
      const s = pool[Math.floor(r() * Math.min(q.species === 'sage' ? 4 : 2, pool.length))];
      const [x, y, cw, ch] = s.rect, [W, H] = atlas.size;
      const wide = Math.min(q.width * 1.08, (q.height * 1.3 * cw) / ch); // the whole crown, no taller than the bush with its stalks
      d.set([p.x, p.y, p.z, 1, 0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2), p.x, p.y, p.z, q.height, x / W, 1 - (y + ch) / H, cw / W, ch / H, wide, (wide * ch) / cw, 0, 0], w);
    });
    const g = new THREE.InstancedBufferGeometry();
    g.index = geo.index;
    for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.attributes[name]);
    const buffer = new THREE.InstancedInterleavedBuffer(d, 20, 1);
    ['iBase', 'iQuat', 'iBush', 'iCell', 'iSize'].forEach((name, k) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
    g.instanceCount = n;
    return { meshes: n ? [new THREE.Mesh(g, m)] : [], triangles: n * 6 };
  };
}
