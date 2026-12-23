// Where a river has cut its bank, or a slope has broken away, the turf holds on longest: a mat of roots sticks out over the drop with its
// grass hanging, and now and then a sod of it lies below. Found in the shape of the ground, so any bank a survey knows gets its own.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, cameraViewMatrix, clamp, dot, float, floor, fract, int, length, max, mix, mod, normalize, oneMinus, property, sin, smoothstep, step, texture, time, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { LeafLight, through } from './leaf-light';
import { mulberry, noiseTexture } from './noise';
import { FOREST, GRASS, MOWN, SCRUB, SOIL } from './plant-ground';
import type { PlantGround } from './plant-ground';
import { ROWS, thin, type Shared } from './plant-sward';
import { GREEN, STRAW, withered, type TuftSheet } from './plant-tuft';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const PLOT = 8, APART = 0.40; // metres along a square searched once; between one piece of the mat and the next
const FACTS = 12; // numbers a piece: where, how broad, which way is along it and which is out, a number of its own, and twice its picture, one more if it has come down
const DROP = 0.46, FLAT = 0.2, DEEP = 1.0; // metres: it falls at least this far within 60 cm, the 60 cm behind rise no more than this, and two metres out it lies this much lower
const SOD = 0.6; // how well a kind of ground must hold together to hang over an edge at all (`turf`)
const EARTH = 0, ROOT = 1, BLADE = 2, TUFT = 3;

/** One length of mat, 60 cm along x: y up, z out over the drop. */
function mat(tufts: number, blades: number, roots: number, along: number, broad: number): THREE.BufferGeometry {
  const r = mulberry(4111 + tufts), p: number[] = [], n: number[] = [], w: number[] = [], foot: number[] = [], idx: number[] = [];
  // the mat itself: from the turf behind, over the edge, and back under
  const side: [number, number][] = [[-0.30, -0.05], [-0.12, -0.015], [-0.01, 0.002], [0.07, -0.006], [0.105, -0.028], [0.075, -0.055], [-0.02, -0.08], [-0.3, -0.13]];
  const wave = Array.from({ length: along + 1 }, () => [r(), r()]);
  for (let i = 0; i <= along; i++) for (const [k, [z, y]] of side.entries()) {
    const x = (i / along - 0.5) * 0.66, out = k > 1 && k < 6 ? wave[i][0] * 0.07 - 0.045 : 0, deep = k > 3 ? 0.7 + wave[i][1] * 0.7 : 1;
    p.push(x, y * deep, z + out);
    foot.push(x, z, -1, 0);
    const [a, b] = [side[Math.max(0, k - 1)], side[Math.min(side.length - 1, k + 1)]], q = Math.hypot(b[0] - a[0], b[1] - a[1]);
    n.push(0, (b[0] - a[0]) / q, -(b[1] - a[1]) / q);
    w.push(EARTH, k / (side.length - 1), wave[i][1]);
    if (i && k) { const t = side.length, o = i * t + k; idx.push(o, o - 1, o - t, o - 1, o - t - 1, o - t); }
  }
  const ribbon = (at: number[], go: number[], pull: number, tall: number, wide: number, steps: number, what: number, own: number, kink: number) => {
    const across = new THREE.Vector3(-go[2], 0, go[0]).normalize(), v = new THREE.Vector3(...go).normalize(), c = new THREE.Vector3(...at), o = p.length / 3, f = new THREE.Vector3(), flat = what === TUFT ? 0.15 : 0.5;
    if (across.lengthSq() < 0.1) across.set(1, 0, 0);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, half = wide * (what === TUFT ? 1 : what === BLADE ? (1 - t) ** 0.6 : 1 - 0.7 * t) + 0.0004;
      f.crossVectors(across, v).normalize();
      for (const s of [-1, 1]) {
        p.push(c.x + across.x * half * s, c.y, c.z + across.z * half * s);
        n.push(f.x + across.x * s * flat, f.y, f.z + across.z * s * flat);
        w.push(what, t, own);
        foot.push(at[0], at[2], what === TUFT ? 0.5 + s * 0.5 : -1, t);
      }
      c.addScaledVector(v, tall / steps);
      v.y -= pull / steps;
      v.x += (r() - 0.5) * kink; v.z += (r() - 0.5) * kink;
      v.normalize();
      if (k) idx.push(o + k * 2 - 2, o + k * 2 - 1, o + k * 2, o + k * 2 - 1, o + k * 2 + 1, o + k * 2);
    }
  };
  // the grass, as pictures of tufts and single blades among them: upright behind, and over the edge it hangs
  for (let i = 0; i < tufts; i++) {
    const over = ((i + r()) / tufts) ** 0.6, z = -0.12 + 0.22 * over, turn = (r() - 0.5) * 1.3;
    ribbon([(((i * 0.618) % 1) - 0.5) * 0.6, -0.01 - Math.max(0, z - 0.06) * 0.25, z], [Math.sin(turn) * (0.25 + over), 1.1 - over * 0.75, Math.cos(turn) * (0.15 + over * 0.95)], 1.2 + over * 2.1 + r() * 0.6,
      0.20 + 0.15 * r() + 0.09 * over, 0.125 * (0.8 + 0.5 * r()) * (broad > 1 ? 1.4 : 1), broad > 1 ? 3 : 5, TUFT, r(), 0);
  }
  for (let i = 0; i < blades; i++) {
    const over = r() ** 0.55, z = -0.22 + 0.32 * over;
    ribbon([(r() - 0.5) * 0.66, 0.008 - Math.max(0, z - 0.06) * 0.25, z], [(r() - 0.5) * 0.9, 1.15 - over * 0.75, over * 0.9 + (r() - 0.3) * 0.3], 1.1 + over * 1.7 + r() * 0.8, 0.10 + 0.24 * r() ** 1.5 + 0.06 * over, 0.0013 * broad * (0.7 + 0.7 * r()), broad > 1 ? 2 : 5, BLADE, r(), 0.1);
  }
  // roots: out of the broken underside, down along the bank
  for (let i = 0; i < roots; i++) {
    const z = -0.04 + 0.13 * r();
    ribbon([(r() - 0.5) * 0.62, -0.035 - (0.1 - z) * 0.3, z], [(r() - 0.5) * 0.8, -1, (r() - 0.6) * 0.5], 0.5, 0.05 + 0.33 * r() ** 2.2, 0.0011 * broad * (0.6 + r()), 4, ROOT, r(), 0.55);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('what', new THREE.Float32BufferAttribute(w, 3));
  g.setAttribute('foot', new THREE.Float32BufferAttribute(foot, 4));
  g.setIndex(idx);
  return g;
}

function skin(S: Shared, sheet: TuftSheet): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), { ground, sky } = S;
  m.userData.snow = 'twigs';
  const vCol = varyingProperty('vec4', 'vMatCol') as N, vNor = varyingProperty('vec3', 'vMatNor') as N, vAO = varyingProperty('float', 'vMatAO') as N;
  const vUV = varyingProperty('vec4', 'vMatUV') as N, vDry = varyingProperty('vec4', 'vMatDry') as N;
  m.positionNode = Fn(() => {
    const at = attribute('at', 'vec4') as N, way = attribute('way', 'vec4') as N, up = attribute('rise', 'vec4') as N, what = attribute('what', 'vec3') as N, f = attribute('foot', 'vec4') as N, own = way.w;
    const X = vec3(way.xyz).toVar(), Y = vec3(up.xyz).toVar(), Z = X.cross(Y).toVar(), down = mod(up.w, 2).toVar();
    const p = vec3(attribute('position', 'vec3') as N).toVar(), n = attribute('normal', 'vec3') as N;
    const card = step(2.5, what.x), blade = step(1.5, what.x), root = step(0.5, what.x).mul(oneMinus(blade)), earth = step(what.x, 0.5);
    // no two pieces are alike: the edge follows a noise that runs on through all of them
    const run = texture(noiseTexture(), at.xz.add(X.xz.mul(f.x)).div(1.7)).level(0).toVar(), fine = texture(noiseTexture(), at.xz.add(X.xz.mul(f.x)).mul(2.3)).level(0).toVar();
    p.z.addAssign(run.r.sub(0.55).mul(0.20).add(fine.g.sub(0.5).mul(0.10)).mul(smoothstep(-0.3, 0.05, f.y)));
    p.y.mulAssign(mix(float(1), mix(float(0.6), float(1.35), run.g), step(p.y, 0).mul(oneMinus(blade))));
    const gust = S.gust(at.xz), sway = blade.mul(what.y.pow(2)).mul(sin(time.mul(what.z.mul(3).add(3)).add(what.z.mul(40))).mul(0.25).add(gust)).mul(length(sky.wind).min(10).mul(0.004));
    const P = X.mul(p.x).add(Y.mul(p.y)).add(Z.mul(p.z)).mul(at.w).add(vec3(sky.wind.x, 0, sky.wind.y).mul(sway).div(length(sky.wind).add(0.01))).toVar();
    // behind the edge it lies on the ground as that is
    const F = X.mul(f.x).add(Z.mul(f.y)).mul(at.w).toVar();
    P.y.addAssign(ground.groundNode(at.xz.add(F.xz)).y.sub(at.y.add(F.y)).clamp(-0.4, 0.4).mul(smoothstep(0.07, -0.1, f.y)).mul(oneMinus(down)));
    vNor.assign(normalize(X.mul(n.x).add(Y.mul(n.y)).add(Z.mul(n.z))));
    // green and withered leaves in such shares that together they are the colour that was seen here (as in plant-tuft.ts)
    const seen = max(ground.colourNode(at.xz.sub(Z.xz.mul(1.6))), vec3(0.004)).toVar(), alive = vec3(...(GREEN as [number, number, number])), straw = vec3(...(STRAW as [number, number, number])).mul(0.85);
    const dry = withered(seen, alive).mul(0.75).add(0.16).toVar(), dead = smoothstep(-0.05, 0.05, dry.sub(fract(what.z.mul(7.3).add(own)))), tone = mix(float(0.75), float(1.2), fract(what.z.mul(13.7).add(own))).toVar();
    const green = alive.mul(clamp(dot(seen, vec3(0.3, 0.6, 0.1)).div(0.11), 0.7, 1.35)).mul(tone).toVar();
    const leaf = mix(green, straw.mul(tone), dead).mul(mix(float(0.55), float(1.05), smoothstep(0, 0.5, what.y)));
    const soil = mix(seen.mul(0.72), mix(vec3(0.052, 0.036, 0.024), vec3(0.105, 0.075, 0.050), run.b.mul(0.6).add(what.z.mul(0.4))), smoothstep(0.42, 0.7, what.y));
    const thing = mix(soil.mul(earth).add(leaf.mul(blade)).add(mix(vec3(0.10, 0.066, 0.042), vec3(0.24, 0.175, 0.115), what.z).mul(root)), green, card);
    vCol.assign(vec4(thing, mix(blade.mul(oneMinus(dead.mul(0.85))), float(1), card)));
    vDry.assign(vec4(straw.mul(tone), dry));
    // which picture: two of leaves; the mat has none
    const none = step(f.z, -0.5);
    vUV.assign(vec4(mix(f.z, f.x.add(own.mul(7)), none), mix(f.w, what.y, none), mix(floor(up.w.div(2)).sub(1).add(floor(fract(what.z.mul(3.3).add(own)).mul(2))), float(-1), none), earth));
    vAO.assign(mix(mix(float(1), float(0.32), smoothstep(0.5, 0.95, what.y)), float(0.85), oneMinus(earth)).mul(mix(float(1), mix(float(0.45), float(0.9), what.y), root)));
    return at.xyz.add(P);
  })();
  const col = property('vec3', 'matCol'), nor = property('vec3', 'matNor'), alive = property('float', 'matAlive');
  m.colorNode = Fn(() => {
    const uv = vUV.xy.toVar(), layer = int(max(vUV.z, 0).add(0.5)).toVar(), card = step(-0.5, vUV.z).toVar();
    const a = texture(sheet.colour, uv).depth(layer).toVar(), f = texture(sheet.facts, uv).depth(layer).toVar();
    // (blades wither one by one in the pictures too)
    const dead = max(smoothstep(-0.03, 0.03, vDry.w.sub(oneMinus(clamp(f.b.sub(0.3).div(0.7), 0, 1)))), smoothstep(0.26, 0.14, f.b)).toVar(), own = dot(a.rgb.mul(a.rgb).mul(4), vec3(0.3, 0.6, 0.1));
    const base = mix(vCol.rgb, mix(vCol.rgb, vDry.rgb, dead).mul(own).mul(smoothstep(0, 0.5, uv.y).mul(0.6).add(0.45)), card).toVar();
    alive.assign(mix(vCol.a, oneMinus(dead.mul(0.85)), card));
    // the broken edge: dark crumbs held in a net of fine roots
    const net = (k: number, turn: number) => oneMinus(smoothstep(0, 0.05, texture(noiseTexture(), vec2(uv.x.mul(k), uv.y.mul(k * 0.32)).add(uv.yx.mul(turn))).r.sub(0.5).abs()));
    const crumbs = texture(noiseTexture(), uv.mul(vec2(5.1, 2.3))).g.mul(texture(noiseTexture(), uv.mul(vec2(13, 6))).b).mul(2.6).add(0.2);
    const torn = vUV.w.mul(smoothstep(0.42, 0.6, uv.y)).toVar(); // (its top is ground like that behind it)
    base.mulAssign(mix(float(1), crumbs, torn));
    base.assign(mix(base, vec3(0.20, 0.145, 0.095), max(max(net(1.7, 0.5), net(3.1, -0.9)), net(5.3, 1.4)).mul(torn).mul(0.5)));
    const lit = thin(sky, S.eye, vNor, vec3(0, 1, 0), base, alive, step(0.05, alive).mul(0.45), float(1));
    col.assign(lit.col);
    nor.assign(lit.normal);
    return vec4(col, mix(float(1), a.a, card));
  })();
  m.alphaTest = 0.4;
  m.normalNode = normalize(cameraViewMatrix.transformDirection(nor));
  m.roughnessNode = float(0.92);
  m.metalnessNode = float(0);
  m.setupLightingModel = () => new LeafLight(sky, through(col).mul(alive).mul(0.6)) as never;
  m.aoNode = vAO;
  return m;
}

class Lot {
  readonly mesh: THREE.Mesh;
  readonly geo = new THREE.InstancedBufferGeometry();
  private readonly facts: THREE.InstancedBufferAttribute[];
  n = 0;
  constructor(shape: THREE.BufferGeometry, private readonly cap: number, skin: THREE.Material, shades: boolean) {
    for (const k of ['position', 'normal', 'what', 'foot']) this.geo.setAttribute(k, shape.getAttribute(k));
    this.geo.setIndex(shape.getIndex());
    this.facts = ['at', 'way', 'rise'].map((k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, a); return a; });
    this.mesh = new THREE.Mesh(this.geo, skin);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shades;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }
  add(p: Float32Array, o: number): void {
    if (this.n >= this.cap) return;
    this.facts.forEach((f, k) => (f.array as Float32Array).set(p.subarray(o + k * 4, o + k * 4 + 4), this.n * 4));
    this.n++;
  }
  show(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    for (const f of this.facts) { f.clearUpdateRanges(); f.addUpdateRange(0, this.n * 4); if (this.n) f.needsUpdate = true; }
  }
}

export class Brink {
  readonly group = new THREE.Group();
  private readonly near: Lot;
  private readonly far: Lot;
  private readonly plots = new Map<string, Float32Array>();
  private readonly ball = new THREE.Sphere();
  /** where another draws the edge, turf and all (scar.ts) */
  taken: ((x: number, z: number) => boolean) | null = null;

  constructor(private readonly S: Shared & { ground: PlantGround }, sheet: TuftSheet) {
    const m = skin(S, sheet);
    this.near = new Lot(mat(22, 60, 60, 14, 1), 260, m, true);
    this.far = new Lot(mat(9, 14, 9, 4, 2.4), 900, m, false);
    this.group.add(this.near.mesh, this.far.mesh);
  }

  /** How well the grass of this kind of ground holds together as turf, 0 to 1: a meadow's does, and bunches of dry grass with bare earth between them hardly. */
  private turf(c: number): number {
    const t = this.S.table.image.data as unknown as Float32Array, thick = t[c * 4 + 1];
    return Math.min(1, Math.max(thick * Math.max(0, 1 - 1.25 * t[c * 4 + 3]) * 1.7, thick > 0.5 ? 0.45 : 0));
  }

  /** The first picture of the tufts that grow on this kind of ground, or on grass. */
  private picture(c: number): number {
    const t = this.S.table.image.data as unknown as Float32Array, at = (row: number) => t[(ROWS * 3 + row) * 4];
    return at(c) >= 0 ? at(c) : Math.max(0, at(GRASS));
  }

  /** Look one square over for ground that breaks off, and lay the mat along it. */
  private find(i: number, j: number): Float32Array {
    const g = this.S.ground, x0 = i * PLOT, z0 = j * PLOT, H = (x: number, z: number) => g.terrain.height(x, z), out: number[] = [];
    let low = 1e9, high = -1e9;
    for (let b = -0.5; b <= PLOT + 0.5; b += 1) for (let a = -0.5; a <= PLOT + 0.5; a += 1) { const h = H(x0 + a, z0 + b); low = Math.min(low, h); high = Math.max(high, h); }
    if (high - low < DROP) return new Float32Array(0);
    const r = mulberry((i * 73856093) ^ (j * 19349663)), found: [number, number, number, number, number, number][] = [];
    const edge = (x: number, z: number, dx: number, dz: number) => { const h = H(x, z); return [h - H(x + dx * 0.6, z + dz * 0.6), H(x - dx * 0.6, z - dz * 0.6) - h]; };
    for (let b = 0; b < PLOT; b += 0.2) for (let a = 0; a < PLOT; a += 0.2) {
      const x = x0 + a + r() * 0.1, z = z0 + b + r() * 0.1, gx = H(x + 0.5, z) - H(x - 0.5, z), gz = H(x, z + 0.5) - H(x, z - 0.5), s = Math.hypot(gx, gz);
      if (s < 0.3) continue;
      const dx = -gx / s, dz = -gz / s, [drop, rise] = edge(x, z, dx, dz);
      if (drop < DROP || rise > FLAT || rise < -0.25 || H(x, z) - H(x + dx * 2, z + dz * 2) < DEEP) continue;
      const own = drop - rise, before = edge(x - dx * 0.25, z - dz * 0.25, dx, dz), after = edge(x + dx * 0.25, z + dz * 0.25, dx, dz);
      if (before[0] - before[1] > own || after[0] - after[1] > own) continue;
      const c = g.classAt(x - dx * 0.9, z - dz * 0.9);
      if (this.turf(c) < SOD) continue; // (bunches of grass in dry country hold no sod: there the edge is bare earth, and crumbles)
      // where the edge turns sharply a whole length of it would stick out into the air by a corner, at its rim or behind
      if ([-0.33, 0.33].some((e) => [0.12, 0.3].some((q) => Math.abs(H(x - dz * e - dx * q, z + dx * e - dz * q) - H(x, z)) > 0.24))) continue;
      if (c !== GRASS && c !== SCRUB && c !== FOREST && c !== SOIL && c !== MOWN) continue;
      if (g.built(x, z) || g.built(x + dx, z + dz) || g.nearWater(x, z) < 0 || this.taken?.(x, z)) continue;
      found.push([x, z, dx, dz, own, c]);
    }
    found.sort((a, b) => b[4] - a[4]);
    const kept: typeof found = [];
    const lay = (x: number, y: number, z: number, wide: number, X: THREE.Vector3, Y: THREE.Vector3, down: number, c: number) => out.push(x, y, z, wide, X.x, X.y, X.z, r(), Y.x, Y.y, Y.z, down + 2 * (this.picture(c) + 1));
    const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    for (const f of found) if (!kept.some((q) => Math.hypot(q[0] - f[0], q[1] - f[1]) < APART)) kept.push(f);
    // where little grows little holds the edge, and here and there it has come away, some metres at a time: one piece alone hangs on to nothing
    const holds = kept.filter(([x, z, , , , c]) => { const t = this.turf(c), run = 0.5 + 0.3 * Math.sin(x * 0.9 + 2 * Math.sin(z * 0.37)) + 0.2 * Math.sin(z * 1.3 + x * 0.5); return run < 0.15 + t; });
    for (const f of holds) {
      const [x, z, dx, dz] = f, rim = Math.min(x - x0, z - z0, x0 + PLOT - x, z0 + PLOT - z) < 0.6;
      if (!rim && !holds.some((q) => q !== f && Math.hypot(q[0] - x, q[1] - z) < APART * 1.9)) continue;
      const back = H(x - dx * 0.5, z - dz * 0.5), y = H(x, z), tilt = (r() - 0.5) * 0.24, flip = r() < 0.5 ? 1 : -1;
      // out: down the drop, a little; along: square to that, following the brink's own rise and fall
      Z.set(dx, Math.max(-0.35, (y - back) / 0.5) - r() * 0.12, dz).normalize();
      X.set(-dz, 0, dx).multiplyScalar(flip); X.y = tilt * 0.4; X.addScaledVector(Z, -X.dot(Z)).normalize();
      Y.crossVectors(Z, X); if (Y.y < 0) { X.negate(); Y.negate(); }
      lay(x + dx * 0.02, y + 0.012, z + dz * 0.02, 0.8 + r() * 0.4, X, Y, 0, f[5]);
      if (r() > 0.16) continue;
      // a sod that has let go lies where the bank grows less steep
      let d = 0.7, px = x + dx * d, pz = z + dz * d;
      while (d < 5 && H(px, pz) - H(px + dx * 0.5, pz + dz * 0.5) > 0.22) { d += 0.25; px = x + dx * d; pz = z + dz * d; }
      d -= r() * 0.7;
      px = x + dx * d + (r() - 0.5) * 0.5; pz = z + dz * d + (r() - 0.5) * 0.5;
      if (g.nearWater(px, pz) < 0.1) continue;
      const gx = H(px + 0.3, pz) - H(px - 0.3, pz), gz = H(px, pz + 0.3) - H(px, pz - 0.3), turn = (r() - 0.5) * 2.2;
      Y.set(-gx / 0.6 + (r() - 0.5) * 0.7, 1, -gz / 0.6 + (r() - 0.5) * 0.7).normalize();
      X.set(-dz * Math.cos(turn) + dx * Math.sin(turn), 0, dx * Math.cos(turn) + dz * Math.sin(turn)); X.addScaledVector(Y, -X.dot(Y)).normalize();
      lay(px, H(px, pz) + 0.03, pz, 0.5 + r() * 0.5, X, Y, 1, f[5]);
    }
    return Float32Array.from(out);
  }

  /** What of it stands in view. Whether all squares near are known by now. */
  select(e: THREE.Vector3, view: THREE.Frustum, zoom: number, all: boolean): boolean {
    const reach = Math.min(110, 46 / zoom), R = Math.ceil(reach / PLOT), ci = Math.floor(e.x / PLOT), cj = Math.floor(e.z / PLOT), g = this.S.ground;
    let looked = 0, done = true;
    this.near.n = this.far.n = 0;
    for (let ring = 0; ring <= R; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i += Math.abs(j) === ring || ring === 0 ? 1 : ring * 2) {
      const a = ci + i, b = cj + j, x = (a + 0.5) * PLOT, z = (b + 0.5) * PLOT;
      if (!g.holds(x, z) || Math.hypot(x - e.x, z - e.z) > reach + PLOT * 0.7) continue;
      this.ball.center.set(x, g.terrain.height(x, z), z);
      this.ball.radius = PLOT;
      if (!view.intersectsSphere(this.ball)) continue;
      const key = `${a},${b}`;
      let p = this.plots.get(key);
      if (!p) {
        if (!all && looked >= 3) { done = false; continue; }
        looked++;
        this.plots.set(key, (p = this.find(a, b)));
      }
      for (let o = 0; o < p.length; o += FACTS) {
        const d = Math.hypot(p[o] - e.x, p[o + 1] - e.y, p[o + 2] - e.z);
        if (d < reach) (d * zoom < 13 ? this.near : this.far).add(p, o);
      }
    }
    this.near.show();
    this.far.show();
    return done;
  }
}
