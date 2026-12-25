// Fallen leaves: one by one near the eye, under the trees that dropped them and in their colours (`fallen` in photocopy/plants.py says where
// and how thick). Farther off the ground's own picture has their colour.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, atan, attribute, clamp, cos, cross, float, fract, int, ivec2, length, max, mix, normalize, oneMinus, property, select, sin, smoothstep, step, texture, textureLoad,
  transformNormalToView, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { LeafLight, through } from './leaf-light';
import { mulberry, noiseTexture } from './noise';
import { pack, placed, scatter, share, thin, type Ring, type Shared } from './plant-sward';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** `file`: n by n squares over the near ring, the leaves' colour there (sRGB) and how much of the ground they hide */
export interface FallenDoc { file: string; n: number; /** the share of it that lies in the month the world was made for */ much?: number;
  /** the shares of them that have points, like a maple's, and bays, like an oak's; the rest are plain */ lobed?: readonly [number, number] }

export const FALLEN: Ring = { size: 2, per: 360, rows: [], band: [-2, -1, 4.5, 7], face: 0 };
/** a few steps off none can be seen to curl, and each is one flat piece */
export const LYING: Ring = { size: 4, per: 230, rows: [], band: [4.5, 7, 13, 19], face: 0 };
/** further off, where a leaf is a dot or two: fewer, larger and flat */
export const STREWN: Ring = { size: 8, per: 24, rows: [], band: [13, 19, 48, 75], face: 0 };

export function fallenMap(d: FallenDoc, bytes: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(bytes as Uint8Array<ArrayBuffer>, d.n, d.n);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** A leaf is a square of nine points, for it curls; a far one has four. */
export function leaves(ring: Ring): THREE.BufferGeometry {
  if (ring !== FALLEN) {
    const n = Math.round(ring.per * ring.size ** 2), r = mulberry(ring === STREWN ? 43 : 47), at = scatter(n, r), p = new Float32Array(n * 12), b = new Float32Array(n * 12), q = new Float32Array(n * 16), idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const h = [r(), r(), r(), r()], o = i * 4;
      for (let v = 0; v < 4; v++) { p.set(at.subarray(i * 3, i * 3 + 3), (o + v) * 3); q.set(h, (o + v) * 4); b.set([(v % 2) * 2 - 1, (v >> 1) * 2 - 1, 0], (o + v) * 3); }
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
    return pack({ position: [p, 3], blade: [b, 3], rnd: [q, 4] }, idx);
  }
  const n = Math.round(ring.per * ring.size ** 2), r = mulberry(41), at = scatter(n, r), p = new Float32Array(n * 27), b = new Float32Array(n * 27), q = new Float32Array(n * 36), idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = [r(), r(), r(), r()], o = i * 9;
    for (let v = 0; v < 9; v++) { p.set(at.subarray(i * 3, i * 3 + 3), (o + v) * 3); q.set(h, (o + v) * 4); b.set([(v % 3) - 1, Math.floor(v / 3) - 1, 0], (o + v) * 3); }
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const a = o + y * 3 + x; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  }
  return pack({ position: [p, 3], blade: [b, 3], rnd: [q, 4] }, idx);
}

export function leafMaterial(ring: Ring, S: Shared, map: THREE.DataTexture, x0: number, z0: number, side: number): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), { ground, sky } = S;
  m.userData.snow = 'twigs';
  const vCol = varyingProperty('vec3', 'vLeafCol') as N, vAt = varyingProperty('vec4', 'vLeafAt') as N, vNor = varyingProperty('vec3', 'vLeafNor') as N;
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), here = texture(map, xz.sub(vec2(x0, z0)).div(side)).level(0).toVar(), g = ground.groundNode(xz), row = int(ground.classNode(xz)).toVar();
    const root = vec3(xz.x, g.y, xz.y).toVar(), dist = length(S.eye.sub(root)), site = ground.siteNode(xz);
    // the wind has swept them together
    const n = texture(noiseTexture(), xz.div(5.3)).level(0), heaps = mix(mix(float(0.22), float(2.3), smoothstep(0.38, 0.66, n.r.mul(0.6).add(n.g.mul(0.4)))), float(1.15), here.a.mul(S.lying).mul(1.2).min(0.8));
    const shown = clamp(here.a.mul(S.lying).mul(heaps).mul(1.15).mul(share(ring, dist)).mul(step(0, site.water)).sub(rank).div(0.05), 0, 1).toVar();
    const size = mix(float(0.020), float(0.054), r.x.mul(r.x).mul(0.7).add(r.w.mul(r.w).mul(0.3))).mul(shown).mul(ring === STREWN ? mix(float(1.35), float(2), smoothstep(18, 60, dist)) : 1).toVar(), b = attribute('blade', 'vec3') as N;
    const a = r.w.mul(6.2832), c = cos(a), s = sin(a), up = g.up, across = normalize(cross(up, vec3(s, 0, c))).toVar(), along = normalize(cross(across, up)).toVar();
    // curled along the midrib and at the tip, and none lies quite flat
    const old = smoothstep(0.42, 0.70, fract(r.z.mul(5.3).add(r.y)).add(S.stale.mul(0.62))).toVar(), curl = r.z.mul(0.75).add(0.14).mul(old.mul(0.7).add(0.8)).toVar(), // (a brown one is dry, and rolled up)
      tip = r.y.sub(0.35).mul(0.5), lift = abs(b.x).mul(curl).mul(0.8).add(b.y.mul(b.y).mul(tip)).add(b.x.mul(r.x.sub(0.5)).mul(0.8)).add(b.y.mul(r.z.sub(0.5)).mul(0.7));
    // in grass they hang where the blades hold them
    const deep = textureLoad(S.table, ivec2(row, 0), int(0)).toVar(), high = deep.x.min(0.11).mul(step(0.4, deep.y)).mul(r.x.mul(0.85).add(0.05)).toVar(); // some lie on top, and some have gone down among them
    const tilt = vec2(b.x.sign().mul(curl).mul(0.8).add(r.x.sub(0.5).mul(0.8)), b.y.mul(2).mul(tip).add(r.z.sub(0.5).mul(0.7)));
    vNor.assign(normalize(up.sub(across.mul(tilt.x)).sub(along.mul(tilt.y))));
    vAt.assign(vec4(b.xy, r.y, r.z));
    const h = fract(r.x.mul(13.7).add(r.w.mul(3.1)));
    // some fell today and are yellow or as their tree is, some lie with their pale backs up, some fell last week and are brown
    const fresh = mix(here.rgb.mul(vec3(0.95, 0.92, 0.9)), here.rgb.mul(0.55).add(vec3(0.20, 0.145, 0.012)), smoothstep(0.12, 0.5, h)), back = mix(here.rgb, vec3(0.30, 0.215, 0.115), 0.72);
    vCol.assign(mix(mix(fresh, back, step(0.55, fract(h.mul(7.3)))), vec3(0.150, 0.088, 0.044).mul(mix(float(0.6), float(1.5), h)), old).mul(mix(float(0.62), float(1.08), smoothstep(0, 0.05, high))));
    const at = across.mul(b.x).add(along.mul(b.y)).add(up.mul(lift)).mul(size);
    return select(shown.lessThan(0.01), vec3(root.x, root.y.sub(3), root.z), root.add(at).add(up.mul(high.add(size.mul(0.12)).add(0.003))));
  })();
  const pCol = property('vec3', 'leafCol'), pNor = property('vec3', 'leafNor');
  m.colorNode = Fn(() => {
    const p = vAt.xy.toVar(), kind = vAt.z, q = vec2(p.x, p.y.add(0.42)).toVar(), a = atan(q.x, q.y).toVar(), far = length(q).toVar();
    // maple: five points; oak: a paddle with rounded bays; the rest plain ovals
    const lobes = abs(cos(a.mul(2.5))).pow(1.25), maple = lobes.mul(0.76).add(0.52).add(abs(fract(a.mul(5.6)).sub(0.5)).mul(0.13).mul(lobes)).mul(cos(a.mul(0.5)).mul(0.62).add(0.38)).mul(0.92);
    const oval = (w: N) => oneMinus(p.y.mul(p.y)).max(0).sqrt().mul(w).sub(abs(p.x));
    const oak = oval(sin(p.y.mul(13)).mul(0.13).add(0.52).add(p.y.mul(0.14))), plain = oval(float(0.56).sub(p.y.mul(0.12)).add(sin(p.y.mul(60)).mul(0.012)));
    const stalk = float(0.035).sub(abs(p.x)).sub(step(-0.5, p.y)), inside = max(select(kind.lessThan(S.lobed.x), maple.sub(far), select(kind.lessThan(S.lobed.x.add(S.lobed.y)), oak, plain)), stalk).toVar();
    inside.subAssign(smoothstep(0.56, 0.70, texture(noiseTexture(), p.mul(0.16).add(vAt.zw.mul(3.7))).g).mul(0.30).mul(step(0.45, fract(vAt.w.mul(9.1))))); // torn, one in two
    // the midrib and what leaves it
    const rib = smoothstep(0.045, 0.012, abs(p.x)), side = smoothstep(0.75, 1, cos(p.y.sub(abs(p.x).mul(0.8)).mul(26))).mul(0.5), blot = texture(noiseTexture(), p.mul(0.21).add(vAt.zw)).r;
    pCol.assign(vCol.mul(blot.mul(0.9).add(0.55)).mul(mix(float(1), float(1.35), max(rib, side.mul(0.6)))).mul(mix(float(0.75), float(1), smoothstep(0, 0.12, inside))));
    const lit = thin(sky, S.eye, normalize(vNor.add(vec3(side.sub(0.2).mul(0.25), 0, rib.mul(0.2)))), vec3(0, 1, 0), pCol, float(0.6), float(0.25), float(1));
    pCol.assign(lit.col);
    pNor.assign(lit.normal);
    return vec4(pCol, step(0, inside));
  })();
  m.alphaTest = 0.5;
  m.normalNode = transformNormalToView(pNor);
  m.roughnessNode = float(0.72);
  m.metalnessNode = float(0);
  m.setupLightingModel = () => new LeafLight(sky, through(pCol).mul(0.4)) as never;
  return m;
}
