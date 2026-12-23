// Posts, poles, rails and braces that a photo shows (photocopy/sticks.py): real logs, round all the way and standing on the ground, with
// the wood the photo has of them. What it shows of the front goes round to the back, which nobody photographed.
import * as THREE from 'three/webgpu';
import { Fn, attribute, cross, dFdx, dFdy, float, length, max, mix, normalize, property, smoothstep, texture, transformNormalToView, varying, vec2 } from './nodes';
import type { PhotoDoc, Source, Stick } from './load';
import { mulberry, noiseTexture } from './noise';
import { solid } from './casters';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const ROUND = 14, WIDE = 2048;

function bark(sheet: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), own = property('vec3', 'stickN');
  const at = varying(attribute('at', 'vec4')) as N, axis = varying(attribute('axis', 'vec3')) as N, facing = varying(attribute('normal', 'vec3')) as N, uv0 = varying(attribute('uv', 'vec2')) as N;
  m.colorNode = Fn(() => {
    const n = normalize(facing).toVar(), t = normalize(axis).toVar(), wood = texture(sheet, uv0).rgb.toVar();
    const p = at.xy.toVar(), px = max(max(length(dFdx(p)), length(dFdy(p))), 1e-5).toVar(), rough = at.z.toVar(), cap = at.w.toVar();
    // weathered wood splits along its grain: long cracks a few millimetres wide, and finer fibres between them
    const grain = (q: N) => { const a = texture(noiseTexture(), vec2(q.y.mul(9), q.x.mul(0.55))).level(0), b = texture(noiseTexture(), vec2(q.y.mul(41).add(a.g.mul(0.2)), q.x.mul(2.3))).level(0); return vec2(smoothstep(0.62, 0.78, a.r), b.b); };
    const g0 = grain(p).toVar(), g1 = grain(p.add(vec2(0, 0.0016))).toVar();
    const coarse = smoothstep(0.012, 0.003, px).mul(rough).toVar(), fine = smoothstep(0.003, 0.0007, px).mul(rough).toVar();
    const tilt = g0.x.sub(g1.x).mul(coarse).mul(0.9).add(g0.y.sub(g1.y).mul(fine).mul(1.6)).mul(float(1).sub(cap)).toVar();
    own.assign(normalize(n.add(cross(t, n).mul(tilt))));
    // the sawn end shows its rings
    const ring = texture(noiseTexture(), vec2(length(p).mul(7), 0.37)).level(0).r.toVar();
    const lay = mix(wood.mul(g0.x.mul(coarse).mul(-0.45).add(1)).mul(g0.y.sub(0.5).mul(fine).mul(0.5).add(1)), wood.mul(ring.mul(0.5).add(0.95)), cap);
    return lay;
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.5), float(0.92), at.z);
  m.metalnessNode = float(0);
  return m;
}

export class Sticks {
  readonly group = new THREE.Group();

  static async load(photos: PhotoDoc[], src: Source): Promise<Sticks> {
    const s = new Sticks(), had: { m: THREE.Vector3; d: THREE.Vector3; h: number }[] = [];
    for (const p of photos) {
      const own = p.unfold?.sticks;
      if (!own?.each.length) continue;
      const eye = new THREE.Vector3(...p.pose.position), other = had.slice();
      const each = own.each.filter((q) => { // two photos of one gate
        const a = new THREE.Vector3(...q.a), b = new THREE.Vector3(...q.b), d = b.clone().sub(a), h = d.length() / 2, m = a.add(b).multiplyScalar(0.5);
        d.normalize();
        had.push({ m, d, h });
        return !other.some((o) => { const v = m.clone().sub(o.m), along = v.dot(o.d); return Math.abs(o.d.dot(d)) > 0.9 && Math.abs(along) < o.h && v.addScaledVector(o.d, -along).length() < 0.7; });
      });
      if (!each.length) continue;
      const sheet = await src.texture(own.file, true);
      sheet.generateMipmaps = true;
      sheet.minFilter = THREE.LinearMipmapLinearFilter;
      sheet.anisotropy = 8;
      sheet.wrapS = THREE.MirroredRepeatWrapping;
      const mesh = new THREE.Mesh(shape(each, own.height, eye), solid(bark(sheet)));
      mesh.name = 'sticks';
      mesh.castShadow = mesh.receiveShadow = true;
      s.group.add(mesh);
    }
    return s;
  }
}

function shape(each: Stick[], tall: number, eye: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], at: number[] = [], axis: number[] = [], index: number[] = [];
  const rnd = mulberry(77), v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const s of each) {
    const a = new THREE.Vector3(...s.a), b = new THREE.Vector3(...s.b), d = b.clone().sub(a), long = d.length();
    d.normalize();
    const to = eye.clone().sub(a.clone().add(b).multiplyScalar(0.5)); // the side the photo saw
    to.addScaledVector(d, -to.dot(d)).normalize();
    const side = new THREE.Vector3().crossVectors(d, to), total = long + s.past;
    const mean = s.r.reduce((x, y) => x + y, 0) / s.r.length, rings = Math.max(3, Math.min(60, Math.ceil(total / Math.max(mean * 1.2, 0.12))));
    const wob = [rnd() * 6, rnd() * 6, rnd() * 6], first = pos.length / 3, seed = rnd() * 9;
    const thick = (t: number) => { const k = THREE.MathUtils.clamp(t, 0, 1) * (s.r.length - 1), i = Math.min(Math.floor(k), s.r.length - 2); return s.r[i] + (s.r[i + 1] - s.r[i]) * (k - i); };
    const put = (l: number, j: number, r: number, cap: number, out: THREE.Vector3) => {
      const f = (j / ROUND) * Math.PI * 2, x = Math.sin(f), z = Math.cos(f);
      v.copy(a).addScaledVector(d, l).addScaledVector(side, x * r).addScaledVector(to, z * r);
      pos.push(v.x, v.y, v.z); nor.push(out.x, out.y, out.z); axis.push(d.x, d.y, d.z);
      // (below the end of what it shows, the photo's wood runs back again)
      const c = Math.abs(l / long) * (s.long - 1);
      uv.push((Math.min(c, s.long - 1) + 0.5) / WIDE, (s.row + 2 + 24 + x * 22) / tall);
      if (cap) at.push(x * r, z * r, s.rough, 1); else at.push(l + seed, f * mean, s.rough, 0);
    };
    for (let i = 0; i <= rings; i++) {
      const l = -s.past + (total * i) / rings, r0 = thick(l / long);
      for (let j = 0; j <= ROUND; j++) {
        const f = (j / ROUND) * Math.PI * 2, r = r0 * (1 + 0.035 * s.rough * (Math.sin(2 * f + wob[0] + l * 0.9) + 0.6 * Math.sin(3 * f + wob[1] - l * 1.7) + 0.5 * Math.sin(l * 5 + wob[2])));
        put(l, j, r, 0, n.copy(side).multiplyScalar(Math.sin(f)).addScaledVector(to, Math.cos(f)).clone());
      }
    }
    const w = ROUND + 1;
    for (let i = 0; i < rings; i++) for (let j = 0; j < ROUND; j++) { const p = first + i * w + j; index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
    for (const [i, way] of [[0, -1], [rings, 1]] as const) { // both ends, sawn flat
      const c = pos.length / 3, l = -s.past + (total * i) / rings, out = d.clone().multiplyScalar(way), from = first + i * w;
      put(l, 0, 0, 1, out);
      for (let j = 0; j <= ROUND; j++) {
        const q = (from + j) * 3, f = (j / ROUND) * Math.PI * 2;
        pos.push(pos[q], pos[q + 1], pos[q + 2]); nor.push(out.x, out.y, out.z); axis.push(d.x, d.y, d.z);
        uv.push(uv[(from + j) * 2], uv[(from + j) * 2 + 1]); at.push(Math.sin(f) * mean, Math.cos(f) * mean, s.rough, 1);
        if (j) index.push(...(way > 0 ? [c, c + j, c + j + 1] : [c, c + j + 1, c + j]));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, q, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['at', at, 4], ['axis', axis, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(q as number[], size));
  g.setIndex(index);
  return g;
}
