// The mat at the foot of the grass: short leaves and litter in a few thin sheets laid over the ground, one above another,
// each showing only what stands that high. It closes a lawn, which no number of single blades would, and shades a meadow's floor.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, clamp, dot, float, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, smoothstep, step, texture, textureLoad,
  transformNormalToView, uniform, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { mulberry, noiseTexture } from './noise';
import { GRAVEL } from './plant-ground';
import { patches, watered, type Shared } from './plant-sward';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const SHEETS = 6, NEAR = 18, FAR = 60, TILE = 0.62; // metres the sheets reach, and one tile of their picture covers

/** Leaves lying every way over each other: how high the topmost stands, its shade, and which way it lies. */
function strands(): THREE.DataTexture {
  const n = 512, d = new Uint8Array(n * n * 4), r = mulberry(77);
  for (let i = 0; i < n * n; i++) { d[i * 4] = 0; d[i * 4 + 1] = 90; d[i * 4 + 2] = d[i * 4 + 3] = 128; }
  for (let k = 0; k < 9000; k++) {
    const a = r() * 6.283, h = 0.25 + 0.75 * r() ** 0.8, len = 14 + r() * 30, x = r() * n, y = r() * n, w = 1.3 + r() * 1.5, shade = 90 + r() * 165, curl = (r() - 0.5) * 1.2;
    for (let s = 0; s <= 1; s += 0.6 / len) {
      const b = a + curl * s, px = x + Math.cos(b) * len * s, py = y + Math.sin(b) * len * s, half = w * (1 - s * s * 0.8), top = h * Math.min(1, 0.15 + s * 1.1) * 255;
      for (let q = -half; q <= half; q += 0.7) {
        const o = (((Math.round(py + Math.cos(b) * q) % n) + n) % n * n + ((Math.round(px - Math.sin(b) * q) % n) + n) % n) * 4;
        if (d[o] < top) { d[o] = top; d[o + 1] = shade * (Math.abs(q) < 0.5 ? 0.8 : 1); d[o + 2] = 128 + Math.cos(b + 1.57) * 90 * Math.sign(q || 1); d[o + 3] = 128 + Math.sin(b + 1.57) * 90 * Math.sign(q || 1); }
      }
    }
  }
  // spread the heights evenly, so that a cut at any height shows its fair share
  const many = new Uint32Array(257);
  for (let i = 0; i < n * n; i++) many[d[i * 4] + 1]++;
  for (let i = 0; i < 256; i++) many[i + 1] += many[i];
  for (let i = 0; i < n * n; i++) { const v = d[i * 4]; d[i * 4] = ((many[v] + r() * (many[v + 1] - many[v])) / (n * n)) * 255; }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export class Turf {
  readonly mesh: THREE.Mesh;
  private readonly picture = strands();
  private readonly at = uniform(new THREE.Vector2());

  constructor(readonly S: Shared) {
    const p: number[] = [], mid: number[] = [], idx: number[] = [];
    for (let k = SHEETS - 1; k >= 0; k--) {
      const R = k > 1 ? NEAR : FAR;
      for (let j = -R; j < R; j++) for (let i = -R; i < R; i++) {
        if (Math.hypot(i + 0.5, j + 0.5) > R) continue;
        const a = p.length / 3;
        // the ground's own squares, split the way it splits them, so that a sheet never dips below it
        p.push(i, j, k, i + 1, j, k, i, j + 1, k, i + 1, j + 1, k);
        for (let q = 0; q < 4; q++) mid.push(i + 0.5, j + 0.5);
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('mid', new THREE.Float32BufferAttribute(mid, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  get triangles(): number { return this.mesh.geometry.index!.count / 3; }

  private material(): THREE.MeshStandardNodeMaterial {
    const { ground, table, eye } = this.S, m = new THREE.MeshStandardNodeMaterial(), own = property('vec3', 'turfN');
    const vUp = varyingProperty('vec3', 'vTurfUp') as N, vK = varyingProperty('float', 'vTurfK') as N;
    const row = (xz: N, k: number) => textureLoad(table, ivec2(int(ground.classNode(xz)), int(k)), int(0));
    m.positionNode = Fn(() => {
      const q = attribute('position', 'vec3') as N, xz = q.xy.add(this.at).toVar(), c = (attribute('mid', 'vec2') as N).add(this.at).toVar(), k = q.z.div(SHEETS - 1).toVar();
      const g = ground.groundNode(xz), dist = length(eye.sub(vec3(xz.x, g.y, xz.y)));
      // squares with nothing short or thick on them are folded away
      const want = float(0).toVar();
      for (const [x, z] of [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
        const A = row(c.add(vec2(x, z)), 0).toVar();
        want.assign(max(want, max(smoothstep(0.35, 0.5, A.y), smoothstep(0.6, 0.75, ground.siteNode(c.add(vec2(x, z))).feed)).mul(select(q.z.greaterThan(1.5), step(A.x, 0.13), float(1)))));
      }
      vUp.assign(g.up);
      vK.assign(k);
      return select(want.lessThan(0.01), vec3(c.x, g.y.sub(5), c.y), vec3(xz.x, g.y.add(k.mul(0.042)).add(0.006).add(dist.mul(0.0008)), xz.y));
    })();
    m.colorNode = Fn(() => {
      const p = positionWorld, dist = length(eye.sub(p)).toVar();
      const n1 = texture(noiseTexture(), p.xz.div(7.3).add(0.4)).toVar(), n2 = texture(noiseTexture(), p.xz.div(1.1)).toVar();
      // a step to one side, as the blades do, so that its edge is as ragged as theirs
      const spot = ground.frayed(p.xz, n2.rg.sub(0.5)), A = row(spot, 0).toVar(), B = row(spot, 1).toVar(), C = row(spot, 2).toVar(), site = ground.siteNode(p.xz), kind = ground.classNode(spot).toVar();
      watered(kind, A, B, C, site.feed);
      const low = step(A.x, 0.13).mul(step(0.4, A.y)), lush = max(smoothstep(14, 1.5, site.water).mul(step(kind.toFloat().sub(GRAVEL).abs(), 0.5).oneMinus()), smoothstep(0.2, 0.9, site.feed).mul(0.8)).toVar();
      const lie = this.S.sky.wind.mul(0.0006).add(vec2(0.006, 0.004)).mul(vK);
      const s = texture(this.picture, p.xz.sub(lie).div(TILE)).toVar(), big = texture(this.picture, p.xz.div(TILE * 4.3)).toVar();
      const dens = A.y.mul(mix(mix(float(0.35), float(1.25), n1.g), float(1), low)).add(lush.mul(0.25)).mul(smoothstep(0.4, 0.66, normalize(vUp).y)).mul(step(0.05, site.water)).mul(step(0.5, site.free));
      const leave = mix(smoothstep(3, 14, dist), smoothstep(FAR * 0.45, FAR * 0.97, dist), low).max(step(0.3, vK).mul(smoothstep(NEAR * 0.5, NEAR * 0.97, dist)));
      // a lawn is closed; a meadow's floor is a loose litter with the soil between
      const lies = mix(s.r.mul(0.62).add(big.r.mul(0.38)).sub(0.12), s.r.max(0.002).pow(0.35).mul(mix(float(0.75), float(1.2), big.r.pow(0.35))), low);
      // only a sward that is full where it stands closes over; on a steep bank none does
      const most = mix(mix(float(0.55), float(1), smoothstep(0.62, 0.92, A.y)).mul(smoothstep(0.70, 0.88, normalize(vUp).y)), float(1), low);
      const stands = lies.sub(oneMinus(dens.min(most)).mul(mix(float(0.95), float(0.75), low))).sub(leave.mul(0.8)).sub(oneMinus(low).mul(mix(float(0.16), float(-0.10), smoothstep(0.6, 0.9, A.y)))).toVar();
      const under = ground.colourNode(p.xz).toVar(), lum = dot(under, vec3(0.3, 0.6, 0.1)).toVar();
      const green = vec3(0.64, 1.02, 0.26).mul(min(lum, 0.12)), leaf = mix(under, green, max(C.x, lush.mul(0.55))).toVar();
      const litter = mix(vec3(1.36, 1.10, 0.70).mul(lum), vec3(1.42, 1.10, 0.66).mul(min(lum, 0.085)), low), dead = smoothstep(0.02, -0.02, big.g.sub(0.42).sub(B.z.mul(0.55))).mul(0.8).mul(oneMinus(lush.mul(0.7)));
      leaf.mulAssign(mix(vec3(1), patches(n1, n2), low));
      const col = mix(max(mix(vec3(lum), leaf, 1.25), vec3(0.004)), litter, max(dead.mul(mix(float(1), float(0.45), low)), oneMinus(low).mul(mix(float(0.12), float(0.75), smoothstep(0.12, 0.45, B.z)))));
      // light gives out toward the soil; from afar only the mean of it is seen
      const depth = mix(mix(mix(float(0.92), float(0.42), low), float(1.25), vK), float(0.95), smoothstep(5, 16, dist));
      own.assign(normalize(normalize(vUp).add(vec3(s.b.sub(0.5), 0, s.a.sub(0.5)).mul(smoothstep(14, 3, dist).mul(0.9)))));
      return vec4(col.mul(depth).mul(oneMinus(oneMinus(low).mul(smoothstep(0.5, 0.95, A.y)).mul(0.42))).mul(mix(mix(float(0.45), float(0.10), low.mul(smoothstep(9, 3, dist))), mix(float(1.15), float(1.45), low.mul(smoothstep(9, 3, dist))), s.g)), stands.sub(vK.mul(0.92)).mul(8).add(0.5));
    })();
    m.alphaTest = 0.5;
    m.normalNode = transformNormalToView(own);
    m.roughnessNode = float(0.95);
    m.metalnessNode = float(0);
    m.aoNode = clamp(vK.mul(0.6).add(0.55).add(smoothstep(5, 16, length(eye.sub(positionWorld))).mul(0.4)), 0, 1);
    return m;
  }

  update(eye: THREE.Vector3): void { this.at.value.set(Math.round(eye.x - this.S.ground.x0) + this.S.ground.x0, Math.round(eye.z - this.S.ground.z0) + this.S.ground.z0); }
}
