// Posts, poles, rails and braces that a photo shows (photocopy/sticks.py): real logs, round all the way and standing on the ground, with
// the wood the photo has of them. What it shows of the front goes round to the back, which nobody photographed.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cross, dFdx, dFdy, exp, float, floor, fract, hash, length, max, min, mix, normalize, property, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from './nodes';
import type { PhotoDoc, Source, Stick } from './load';
import { mulberry, noiseTexture } from './noise';
import { solid } from './casters';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const ROUND = 18, WIDE = 2048, WHORL = 0.23;

// The knots as the shader below strews them, so that the log swells where it draws one (three's `hash`, in whole numbers).
export function hashed(seed: number): number {
  const state = (Math.imul(Math.trunc(seed), 747796405) + 2891336453) >>> 0;
  const word = Math.imul((state >>> ((state >>> 28) + 4)) ^ state, 277803737) >>> 0;
  return (((word >>> 22) ^ word) >>> 0) / 2 ** 32;
}

/** How much thicker than its mean a log is `along` it, in metres, and round it at `turn`, 0 to 1. */
function swell(along: number, turn: number, wide: number, rough: number): number {
  let out = 0;
  const cell = Math.floor(along / WHORL);
  for (let c = cell - 1; c <= cell + 1; c++) {
    if (hashed(c * 5.77 + 8.2) < 0.3) continue;
    const size = (0.009 + 0.023 * hashed(c * 1.73 + 5.1) ** 2) * Math.min(Math.max(wide * 9, 0.35), 1);
    const x = along - (c + (hashed(c * 3.17 + 11.3) - 0.5) * 0.7) * WHORL, y = (((turn - hashed(c * 7.31 + 2.9)) % 1 + 1.5) % 1 - 0.5) * wide * Math.PI * 2;
    out += size * (0.7 * Math.exp(-((x / 0.075) ** 2) - (y / 0.06) ** 2) + 0.12 * Math.exp(-((x / 0.12) ** 2)));
  }
  return out * rough;
}

function bark(sheet: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), own = property('vec3', 'stickN');
  const at = varying(attribute('at', 'vec4')) as N, bare = varying(attribute('open', 'vec2')) as N, axis = varying(attribute('axis', 'vec3')) as N, facing = varying(attribute('normal', 'vec3')) as N, uv0 = varying(attribute('uv', 'vec2')) as N;
  m.colorNode = Fn(() => {
    const n = normalize(facing).toVar(), t = normalize(axis).toVar(), wood = texture(sheet, uv0).rgb.toVar();
    const p = at.xy.toVar(), px = max(max(length(dFdx(p)), length(dFdy(p))), 1e-5).toVar(), rough = at.z.toVar(), cap = step(at.w, 0).toVar(), wide = abs(at.w).toVar(), once = wide.mul(Math.PI * 2).toVar(), tip = bare.y;
    // Where a branch grew there is a knot, a hand's breadth to an arm's length from the next: dark, a little proud, and the grain runs round it.
    const cell = floor(p.x.div(WHORL)).toVar(), knot = vec3(0).toVar();
    for (const k of [0, 1]) {
      const c = cell.add(k), r1 = hash(c.mul(3.17).add(11.3)), r2 = hash(c.mul(7.31).add(2.9)), r3 = hash(c.mul(1.73).add(5.1));
      const size = mix(float(0.009), float(0.032), r3.mul(r3)).mul(wide.mul(9).clamp(0.35, 1)).toVar();
      const away = vec2(p.x.sub(c.add(r1.sub(0.5).mul(0.7)).mul(WHORL)), fract(p.y.div(once).sub(r2).add(0.5)).sub(0.5).mul(once)).toVar(), far = length(away.mul(vec2(0.75, 1))).div(size).toVar();
      const there = step(0.3, hash(c.mul(5.77).add(8.2))).mul(rough).toVar();
      const heart = smoothstep(1.15, 0.7, far).mul(there), rim = smoothstep(2.3, 1.1, far).mul(there);
      p.y.addAssign(away.y.sign().mul(size).mul(exp(far.mul(far).mul(-0.35))).mul(there).mul(-0.8));
      knot.x.assign(max(knot.x, heart)); knot.y.assign(max(knot.y, rim)); knot.z.addAssign(away.y.div(size).mul(exp(far.mul(far).mul(-0.9))).mul(there));
    }
    knot.mulAssign(smoothstep(0.03, 0.006, px).mul(float(1).sub(cap)));
    // It has dried and split: long checks, open to a finger's width in the middle and closed at their ends, more of them the thicker it is.
    const check = vec2(0).toVar(), whose = fract(wide.mul(613)).toVar(); // (no two logs split alike)
    for (const k of [0, 1, 2, 3, 4]) {
      const run = texture(noiseTexture(), vec2(p.x.mul(0.05).add(k * 0.37), whose.add(k * 0.23))).level(0), open = smoothstep(0.5, 0.74, run.g).mul(k > 1 ? smoothstep(0.05, 0.12, wide) : 1).mul(k % 2 ? 0.0035 : 0.007).mul(wide.mul(8).clamp(0.2, 1)).toVar();
      const d = fract(p.y.div(once).sub(run.r.mul(0.16)).add(k * 0.23).add(whose.mul(7))).sub(0.5).mul(once).add(texture(noiseTexture(), vec2(p.x.mul(0.22), k * 0.3)).level(0).b.sub(0.5).mul(0.013)).toVar();
      check.x.assign(max(check.x, smoothstep(open.add(px.mul(0.7)), open.mul(0.4), abs(d)).mul(min(open.mul(2).div(px), 1)).mul(step(0.0004, open))));
      check.y.addAssign(d.div(0.012).mul(exp(d.div(0.012).pow(2).negate())).mul(open.div(0.007)));
    }
    check.mulAssign(rough.mul(float(1).sub(cap)));
    // weathered wood splits along its grain: long cracks a few millimetres wide, and finer fibres between them
    const grain = (q: N) => { const a = texture(noiseTexture(), vec2(q.y.mul(9), q.x.mul(0.55))).level(0), b = texture(noiseTexture(), vec2(q.y.mul(41).add(a.g.mul(0.2)), q.x.mul(2.3))).level(0); return vec2(smoothstep(0.62, 0.78, a.r), b.b); };
    const g0 = grain(p).toVar(), g1 = grain(p.add(vec2(0, 0.0016))).toVar();
    const coarse = smoothstep(0.012, 0.003, px).mul(rough).toVar(), fine = smoothstep(0.003, 0.0007, px).mul(rough).toVar();
    const tilt = g0.x.sub(g1.x).mul(coarse).mul(0.9).add(g0.y.sub(g1.y).mul(fine).mul(1.6)).add(knot.z.mul(0.45)).sub(check.y.mul(0.7)).mul(float(1).sub(cap)).toVar();
    own.assign(normalize(n.add(cross(t, n).mul(tilt))));
    // the sawn end shows its rings
    const ring = texture(noiseTexture(), vec2(length(p).mul(7), 0.37)).level(0).r.toVar();
    // Rain runs down it and sun bakes it: gray where the outer fibres have lifted, redder where they have worn off, in streaks along the grain.
    const worn = texture(noiseTexture(), vec2(p.y.mul(1.9), p.x.mul(0.11))).level(0).toVar(), gray = (q: N) => vec3(q.dot(vec3(0.2126, 0.7152, 0.0722)));
    const old = smoothstep(0.48, 0.76, worn.r.mul(0.6).add(worn.b.mul(0.4))).max(smoothstep(0.35, 0.02, tip.add(worn.g.sub(0.5).mul(0.3))).mul(0.85)).mul(rough).toVar();
    wood.assign(mix(wood.mul(vec3(0.94, 0.84, 0.72)), gray(wood).mul(vec3(1.1, 1.07, 1.02)), old.mul(0.65)).mul(worn.g.sub(0.5).mul(rough).mul(0.7).add(1)));
    // (and an end splits from its heart outward)
    const turn = p.x.atan(p.y).div(Math.PI * 2), out = length(p).div(wide), star = turn.mul(6).add(texture(noiseTexture(), vec2(out.mul(0.12), whose)).level(0).b.mul(0.22)), reach = hash(floor(star).add(40)), split = smoothstep(0.045, 0.01, abs(fract(star).sub(0.5)).mul(out)).mul(smoothstep(reach.mul(0.5), reach.mul(0.5).add(0.2), out));
    const lay = mix(wood.mul(g0.x.mul(coarse).mul(-0.6).add(1)).mul(g0.y.sub(0.5).mul(fine).mul(0.6).add(1)), gray(wood).mul(vec3(1.1, 1.04, 0.95)).mul(ring.mul(0.5).add(0.75)).mul(split.mul(-0.7).add(1)), cap);
    return lay.mul(mix(vec3(1), vec3(0.36, 0.3, 0.26), knot.x)).mul(mix(vec3(1), vec3(0.8, 0.74, 0.68), knot.y.sub(knot.x).max(0))).mul(check.x.mul(-0.8).add(1));
  })();
  m.normalNode = transformNormalToView(own);
  m.roughnessNode = mix(float(0.5), float(0.92), at.z);
  m.metalnessNode = float(0);
  m.aoNode = bare.x;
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
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], at: number[] = [], axis: number[] = [], open: number[] = [], index: number[] = [];
  const rnd = mulberry(77), v = new THREE.Vector3(), n = new THREE.Vector3();
  // Where two logs touch neither sees much of the sky: a round one hides as much of it as it is wide for how far off it is.
  const logs = each.map((s) => { const a = new THREE.Vector3(...s.a), b = new THREE.Vector3(...s.b); a.addScaledVector(b.clone().sub(a).normalize(), -s.past); return { a, d: b.sub(a), r: s.r.reduce((x, y) => x + y, 0) / s.r.length }; });
  const to0 = new THREE.Vector3();
  const free = (own: number, p: THREE.Vector3, out: THREE.Vector3) => logs.reduce((left, o, i) => {
    if (i === own) return left;
    const t = THREE.MathUtils.clamp(to0.copy(p).sub(o.a).dot(o.d) / o.d.lengthSq(), 0, 1), far = to0.copy(o.a).addScaledVector(o.d, t).sub(p).length();
    return far > 12 * o.r ? left : left * (1 - Math.min(o.r / Math.max(far, 1e-4), 1) * THREE.MathUtils.clamp(0.3 + 0.7 * to0.dot(out) / Math.max(far, 1e-4), 0, 1) * 0.9);
  }, 1);
  for (const [own, s] of each.entries()) {
    const a = new THREE.Vector3(...s.a), b = new THREE.Vector3(...s.b), d = b.clone().sub(a), long = d.length();
    d.normalize();
    const to = eye.clone().sub(a.clone().add(b).multiplyScalar(0.5)); // the side the photo saw
    to.addScaledVector(d, -to.dot(d)).normalize();
    const side = new THREE.Vector3().crossVectors(d, to), total = long + s.past;
    const mean = s.r.reduce((x, y) => x + y, 0) / s.r.length, rings = Math.max(3, Math.min(160, Math.ceil(total / Math.max(mean * 0.5, 0.05)))) + 8;
    const wob = [rnd() * 6, rnd() * 6, rnd() * 6], first = pos.length / 3, seed = 20 + rnd() * 9;
    const thick = (t: number) => { const k = THREE.MathUtils.clamp(t, 0, 1) * (s.r.length - 1), i = Math.min(Math.floor(k), s.r.length - 2); return s.r[i] + (s.r[i + 1] - s.r[i]) * (k - i); };
    // no log is straight: how far its middle lies beside the line from end to end, as the photo shows it
    const beside = (t: number) => { const q = s.bend; if (!q) return 0; const k = THREE.MathUtils.clamp(t, 0, 1) * (q.length - 1), i = Math.min(Math.floor(k), q.length - 2); return q[i] + (q[i + 1] - q[i]) * (k - i); };
    // no saw was held square to it, and what stands in the weather has lost the edge of its end
    const cut = [0, 1].map(() => [(0.1 + 0.25 * rnd()) * s.rough * mean, rnd() * Math.PI * 2]), brow = 0.45 * mean, away = (l: number) => Math.min(l + s.past, long - l);
    const put = (l: number, j: number, r: number, cap: number, out: THREE.Vector3) => {
      const f = (j / ROUND) * Math.PI * 2, x = Math.sin(f), z = Math.cos(f), top = l > long / 2 ? 1 : 0, tip = away(l), [by, way] = cut[top];
      v.copy(a).addScaledVector(d, l + by * Math.cos(f - way) * (r / mean) * Math.max(0, 1 - tip / (3 * mean))).addScaledVector(side, x * r + beside(l / long)).addScaledVector(to, z * r);
      pos.push(v.x, v.y, v.z); nor.push(out.x, out.y, out.z); axis.push(d.x, d.y, d.z); open.push(free(own, v, out), tip);
      // (below the end of what it shows, the photo's wood runs back again)
      const c = Math.abs(l / long) * (s.long - 1);
      uv.push((Math.min(c, s.long - 1) + 0.5) / WIDE, (s.row + 2 + 24 + x * 22) / tall);
      if (cap) at.push(x * r, z * r, s.rough, -mean); else at.push(l + seed, f * mean, s.rough, mean);
    };
    // (turned on no lathe: it thickens and thins, is never quite round, and swells where branches grew)
    const radius = (l: number, f: number) => thick(l / long) * (1 - 0.2 * s.rough * Math.max(0, 1 - away(l) / brow) ** 2 * (1 + 0.5 * Math.sin(3 * f + wob[2]))) * (1 + s.rough * (0.035 * Math.sin(2 * f + wob[0] + l * 0.9) + 0.022 * Math.sin(3 * f + wob[1] - l * 1.7) + 0.018 * Math.sin(l * 5 + wob[2]) + 0.014 * Math.sin(l * 13.7 + wob[0] + f)))
      + swell(l + seed, f / (2 * Math.PI), mean, s.rough);
    const near = [0, 0.15, 0.4, 0.8].map((q) => q * brow), body = rings - 2 * near.length, ls = [...near.map((q) => q - s.past), ...Array.from({ length: body + 1 }, (_, i) => -s.past + brow + ((total - 2 * brow) * i) / body), ...near.map((q) => long - q).reverse()];
    for (const l of ls) {
      for (let j = 0; j <= ROUND; j++) {
        const f = ((j % ROUND) / ROUND) * Math.PI * 2, r = radius(l, f), along = (radius(l + 0.02, f) - radius(l - 0.02, f)) / 0.04, round = (radius(l, f + 0.1) - radius(l, f - 0.1)) / 0.2 / r;
        n.copy(side).multiplyScalar(Math.sin(f) - round * Math.cos(f)).addScaledVector(to, Math.cos(f) + round * Math.sin(f)).addScaledVector(d, -along).normalize();
        put(l, j, r, 0, n.clone());
      }
    }
    const w = ROUND + 1;
    for (let i = 0; i < rings; i++) for (let j = 0; j < ROUND; j++) { const p = first + i * w + j; index.push(p, p + 1, p + w, p + 1, p + w + 1, p + w); }
    for (const [i, way] of [[0, -1], [rings, 1]] as const) { // both ends, sawn flat
      const c = pos.length / 3, l = i ? long : -s.past, out = d.clone().multiplyScalar(way), from = first + i * w;
      put(l, 0, 0, 1, out);
      for (let j = 0; j <= ROUND; j++) {
        const q = (from + j) * 3, f = (j / ROUND) * Math.PI * 2;
        pos.push(pos[q], pos[q + 1], pos[q + 2]); nor.push(out.x, out.y, out.z); axis.push(d.x, d.y, d.z); open.push(open[(from + j) * 2], 0);
        uv.push(uv[(from + j) * 2], uv[(from + j) * 2 + 1]); at.push(Math.sin(f) * mean, Math.cos(f) * mean, s.rough, -mean);
        if (j) index.push(...(way > 0 ? [c, c + j, c + j + 1] : [c, c + j + 1, c + j]));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, q, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['at', at, 4], ['axis', axis, 3], ['open', open, 2]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(q as number[], size));
  g.setIndex(index);
  return g;
}
