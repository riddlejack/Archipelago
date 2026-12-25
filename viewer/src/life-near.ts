// Animals for when one stands right beside them. A herd's bodies (life-shape.ts) are a few hundred points pulled into every
// species, and at two metres that shows: legs that are stuck on, a head like a bag. These were modelled one by one as a single
// skin with bone and muscle under it (viewer/tools/life), some ten thousand points each, and come only when somebody walks up to
// one. They stand, graze and walk by the very same numbers, so one takes the other's place without a step out of time.
// The file holds the skin, how far each point goes with its leg, and what is where on it; hair is grown here.
import { ask } from './ask';
import { packed } from './load';
import { arc, EAR, ease, EYE, HEAD, LEG, mix, TAIL, tone, TORSO, type C3, type Dress } from './life-shape';

const { sin, cos, min, max, hypot, PI, abs, sign, sqrt, atan2 } = Math;
export const NEARBY = ['horse', 'sheep'];

interface Skin {
  n: number; at: Float32Array; nor: Float32Array; idx: Uint16Array;
  /** 0 to 1 at each point: how open to the sky, how far it goes with its leg, and then what is painted there */
  is: (channel: number, i: number) => number;
  /** the line behind the jaw where the head begins and how softly, the middle of an eye and its size, the root of an ear and its length; all from the end of the neck */
  cut: number[]; soft: number; eye: number[]; ear: number[];
}
const OPEN = 0, LIMB = 1, FIRST = 2, MUZZLE = 3, HOOF = 4, LEAF = 5, INNER = 6, DARK = 7; // FIRST: a horse's dark points, a sheep's wool

const coming = new Map<string, Promise<Skin>>();
export const loadSkin = (form: string): Promise<Skin> => {
  let p = coming.get(form);
  if (!p) coming.set(form, (p = (async () => {
    const name = `life/${form}.bin`, r = await ask(packed[name] ?? name, (q) => q.blob()), raw = await new Response(r.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), from = 4 + new DataView(raw).getUint32(0, true);
    const d = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, from - 4))) as { n: number; t: number; ch: number; lo: number[]; hi: number[]; cut: number[]; soft: number; eye: number[]; ear: number[] };
    const { n } = d, P = new Uint16Array(raw, from, n * 3), idx = new Uint16Array(raw, from + n * 6, d.t * 3), N = new Int8Array(raw, from + n * 6 + d.t * 6, n * 3), C = new Uint8Array(raw, from + n * 9 + d.t * 6, n * d.ch), at = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { at[i * 3 + k] = d.lo[k] + (P[k * n + i] / 65535) * (d.hi[k] - d.lo[k]); nor[i * 3 + k] = N[k * n + i] / 127; }
    return { n, at, nor, idx, is: (c: number, i: number) => C[c * n + i] / 255, cut: d.cut, soft: d.soft, eye: d.eye, ear: d.ear };
  })()));
  return p;
};

/** what the card is told of a point: where it rests and how open it is; how it faces and how long its hair; which piece carries it, on which side, how much of it, and how far along that; along and above the neck or tail, its mark; its colour and which it counts as for the pattern */
export const POINT = 20;
export interface Close { points: Float32Array; idx: Uint32Array }

/** Dress one species' skin and grow its hair. `f`: the numbers its herd moves by (growBeast). */
export function dressClose(skin: Skin, form: string, f: readonly number[], c: Dress): Close {
  const horse = form === 'horse', [nx, ny, nl] = [f[12], f[13], f[14]], [a0, a1, ha] = [f[16], f[17], f[18]], [tx, ty, tl, ta] = [f[24], f[25], f[26], f[27]], tb = f[28];
  const out: number[] = [], idx: number[] = Array.from(skin.idx), [ex, ey] = arc(nl, a0, a1, 1), px = nx + ex, py = ny + ey, ch = cos(ha), sh = sin(ha), R = nl / (a1 - a0), ox = nx - R * sin(a0), oy = ny + R * cos(a0);
  const seeded = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, r = seeded(horse ? 7 : 5);
  const has = (k: string, d: C3): C3 => c[k] ?? d, coat = has('coat', [.3, .2, .1]), belly = has('belly', coat), neck = has('neck', coat), face = has('face', coat), leg = has('leg', coat), muz = has('muzzle', [.02, .015, .012]), glossy = (k: C3): C3 => (horse ? [k[0] * 1.1 + .002, k[1] * 1.05 + .001, k[2] + .0005] : k), mane = glossy(has('mane', neck)), tail = glossy(has('tail', has('mane', neck))), hoof = tone([.075, .062, .05], leg, .2), dark: C3 = [.007, .005, .005];
  /** along the neck and above its line; and in the head's own frame, from the end of the neck */
  const along = (x: number, y: number): [number, number] => { let q = atan2(x - ox, oy - y) - a0; q = ((q + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; const t = min(1.35, max(0, q * R / nl)), [bx, by, a] = arc(nl, a0, a1, t); return [t, -sin(a) * (x - nx - bx) + cos(a) * (y - ny - by)]; };
  const inHead = (x: number, y: number): [number, number] => [ch * (x - px) + sh * (y - py), -sh * (x - px) + ch * (y - py)], ofHead = (u: number, v: number): [number, number] => [px + ch * u - sh * v, py + sh * u + ch * v];
  const [cx, cy, dx, dy] = skin.cut, cl = hypot(dx - cx, dy - cy), headed = (x: number, y: number) => ease(-skin.soft, skin.soft, ((x - px - cx) * (cy - dy) + (y - py - cy) * (dx - cx)) / cl) * ease(.02, .10, (x - px) * cos(a1) + (y - py) * sin(a1) + nl * .5);
  const put = (x: number, y: number, z: number, n: readonly number[], o: { occ: number; hair: number; colour: C3; mark?: number; limb?: number; leaf?: boolean; tail?: [number, number]; as?: number; root?: number }): number => {
    const h = headed(x, y), hind = x < 0, side = (hind ? 2 : 0) + (z > 0 ? 1 : 0), [kx, , fx] = hind ? [f[7], 0, f[11]] : [f[3], 0, f[9]];
    let part = TORSO, share = 0, far = 0, [t, up] = along(x, y);
    if (o.root !== undefined && t > .02) t = o.root + (t - o.root) * .3; // (a lock keeps its length when the neck goes down and the skin under it stretches)
    if (o.tail) { part = TAIL; share = 1; [t, up] = o.tail; }
    else if (h > 0) { part = o.leaf ? EAR : HEAD; share = h; if (o.leaf) { const [u, v] = inHead(x, y); far = sign(z) * min(1, hypot(u - skin.ear[0], v - skin.ear[1], abs(z) - skin.ear[2]) / skin.ear[3]); } }
    else if (o.limb) { part = LEG; share = o.limb; far = ease(kx + .04, kx - .04, y) + ease(fx + .03, fx - .03, y); }
    out.push(x, y, z, o.occ, n[0], n[1], n[2], o.hair, part, part === EAR ? sign(z) : side, share, far, t, up, o.mark ?? 0, 0, o.colour[0], o.colour[1], o.colour[2], o.as ?? TORSO);
    return out.length / POINT - 1;
  };

  // the skin
  const { at, nor } = skin, wool = (i: number) => (horse ? 0 : skin.is(FIRST, i));
  for (let i = 0; i < skin.n; i++) {
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]], n = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]], h = headed(x, y), limb = skin.is(LIMB, i), [t] = along(x, y);
    let k = tone(tone(coat, neck, ease(0, .35, t)), face, h);
    if (horse) {
      k = tone(k, belly, ease(.72, .50, y) * ease(.2, -.8, n[1]) * (1 - h));
      k = tone(k, leg, skin.is(FIRST, i));
      k = tone(k, belly, .5 * ease(.3, .9, -sign(z) * n[2]) * limb * (1 - skin.is(FIRST, i)));
    } else {
      k = tone(k, leg, limb * (1 - h));
      if (h > 0) { const [u] = inHead(x, y); k = tone(k, muz, .30 * ease(.0, .22, u) * h); }
      k = tone(k, coat, wool(i));
    }
    k = tone(k, muz, skin.is(MUZZLE, i) * (horse ? 1 : .55));
    k = tone(k, hoof, skin.is(HOOF, i));
    k = tone(k, horse ? tone(face, dark, .55) : tone(face, [.42, .22, .17], .5), skin.is(INNER, i) * .8);
    k = tone(k, dark, skin.is(DARK, i) * .9);
    put(x, y, z, n, { occ: skin.is(OPEN, i), hair: horse ? .08 : mix(.12, .7, wool(i)), colour: k, limb, leaf: skin.is(LEAF, i) > .5, as: wool(i) > .5 ? TORSO : HEAD, mark: skin.is(HOOF, i) > .6 ? -3 : 0 });
  }

  // the eyes: a horse's brown and deep, a sheep's amber with a pupil that lies across
  for (const s of [-1, 1]) {
    const [u, v, w, e] = skin.eye, first = out.length / POINT, A = 14, B = 9;
    for (let b = 0; b <= B; b++) for (let a = 0; a <= A; a++) {
      const th = (b / B) * PI * .62, q = (a / A) * PI * 2, lx = sin(th) * cos(q), ly = sin(th) * sin(q), lz = cos(th), [x, y] = ofHead(u + e * lx, v + e * ly), n = [ch * lx - sh * ly, sh * lx + ch * ly, s * lz];
      const pupil = hypot(lx / (horse ? .46 : .44), ly / (horse ? .30 : .15)), rim = hypot(lx, ly);
      put(x, y, s * (w + e * lz), n, { occ: .9, hair: 0, mark: -2, as: EYE, colour: pupil < 1 ? [.003, .003, .004] : tone(horse ? [.045, .017, .007] : [.30, .17, .05], dark, ease(.62, .78, rim)) });
    }
    for (let b = 0; b < B; b++) for (let a = 0; a < A; a++) { const i = first + b * (A + 1) + a; idx.push(i, i + 1, i + A + 1, i + 1, i + A + 2, i + A + 1); }
  }

  /** A lock of hair laid along a line of places: so wide at its root, so much of that at its tip. */
  const strand = (line: [number, number, number][], out0: (i: number) => number[], wide: number, tint: C3, o: { occ: (q: number) => number; hair: number; tail?: [number, number][]; thin?: number }) => {
    const n = line.length, first = out.length / POINT;
    for (let i = 0; i < n; i++) {
      const p = line[i], a = line[max(0, i - 1)], b = line[min(n - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = out0(i), e = [d[1] * m[2] - d[2] * m[1], d[2] * m[0] - d[0] * m[2], d[0] * m[1] - d[1] * m[0]], l = hypot(e[0], e[1], e[2]) || 1, q = i / (n - 1), w = wide * .5 * (q < .3 ? mix(.7, 1, q / .3) : (1 - ease(.3, 1.02, q)) ** (o.thin ?? .7));
      for (const s of [-1, 1]) {
        const nn = [0, 1, 2].map((k) => m[k] + s * (e[k] / l) * .22), nl2 = hypot(nn[0], nn[1], nn[2]);
        put(p[0] + (e[0] / l) * w * s, p[1] + (e[1] / l) * w * s, p[2] + (e[2] / l) * w * s, nn.map((v) => v / nl2), { occ: o.occ(q), hair: o.hair, colour: tint, tail: o.tail?.[i], as: HEAD });
      }
      if (i) { const k = first + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  };
  const shaded = (k: C3, by: number): C3 => { const v = 1 + (r() - .5) * by, warm = 1 + (r() - .5) * by * .3; return [k[0] * v * warm, k[1] * v, k[2] * v / warm]; };

  if (horse) {
    // how thick the neck is at each place along it and up its side, and where its crest runs, measured on the skin itself
    const T = 24, U = 24, lo = -.30, hi = .26, thick = new Float32Array(T * U), crest = new Float32Array(T).fill(-1);
    for (let i = 0; i < skin.idx.length; i += 3) for (let m = 0; m < 10; m++) {
      const [e, g, h] = [skin.idx[i], skin.idx[i + 1], skin.idx[i + 2]], v = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [.5, .5, 0], [.5, 0, .5], [0, .5, .5], [.34, .33, .33], [.7, .15, .15], [.15, .7, .15], [.15, .15, .7]][m], mean = (j: number) => at[e * 3 + j] * v[0] + at[g * 3 + j] * v[1] + at[h * 3 + j] * v[2];
      const x = mean(0), y = mean(1), z = abs(mean(2)), [t, up] = along(x, y);
      if (t <= 0 || t > 1.12 || y < .6 || skin.is(LEAF, e) > .5) continue;
      const a = min(T - 1, (t / 1.12) * T | 0), b = min(U - 1, max(0, ((up - lo) / (hi - lo)) * U | 0));
      thick[a * U + b] = max(thick[a * U + b], z); if (z < .03) crest[a] = max(crest[a], up);
    }
    const near = (a: number, b: number) => { let v = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) v = max(v, thick[min(T - 1, max(0, a + i)) * U + min(U - 1, max(0, b + j))]); return v; };
    const wideAt = (t: number, up: number) => { const a = min(T - 1.001, max(0, (t / 1.12) * T - .5)), b = min(U - 1.001, max(0, ((up - lo) / (hi - lo)) * U - .5)), i = a | 0, j = b | 0; return mix(mix(near(i, j), near(i + 1, j), a - i), mix(near(i, j + 1), near(i + 1, j + 1), a - i), b - j); };
    const top = (t: number) => { const a = min(T - 1.001, max(0, (t / 1.12) * T - .5)), i = a | 0; return mix(crest[i], crest[i + 1], a - i); };
    // the mane: it stands up a finger's breadth and falls to one side, a few locks to the other
    for (let i = 0, N = 520; i < N; i++) {
      const t0 = mix(.10, 1.02, (i + r()) / N), s = r() < .16 ? -1 : 1, long = (s < 0 ? .4 : 1) * mix(.17, .27, r()) * mix(.62, 1, ease(.1, .35, t0)), lift = r() * .018, line: [number, number, number][] = [], ns: number[][] = [], bow = (r() - .5) * .09;
      const [x0, y0, a] = arc(nl, a0, a1, t0), u0 = top(t0), steps = 7;
      for (let k = 0; k < steps; k++) {
        const q = k / (steps - 1), down = q * long, slack = .45; // half straight down, half down the side of the neck
        let x = nx + x0 - sin(a) * u0, y = ny + y0 + cos(a) * u0, z = s * .004;
        const over = min(1, q / .18), fall = max(0, down - long * .10);
        x += sin(a) * fall * slack - q * q * .02 + bow * q * q; y += -fall * mix(cos(a), 1, 1 - slack) + sin(over * PI * .5) * .016 * (1 - q); 
        const [t, up] = along(x, y), w = up > u0 - .004 ? .008 : wideAt(t, up);
        z = s * mix(.004, max(.012, w + .005 + lift), ease(0, .14, q));
        line.push([x, y, z]); ns.push([-sin(a) * (1 - over) * .9 - .1, cos(a) * mix(1, .25, over), s * mix(.25, 1, over)]);
      }
      strand(line, (k) => ns[k], mix(.008, .020, r()), shaded(mane, .5), { occ: (q) => mix(.55, 1, q), hair: .1, thin: .5 });
    }
    // the forelock, down between the ears
    for (let i = 0; i < 60; i++) {
      const w = (r() - .5) * .044, long = mix(.10, .19, r()), line: [number, number, number][] = [], lift = .003 + r() * .010;
      for (let k = 0; k < 6; k++) {
        const q = k / 5, u = mix(-.050, -.050 + long, q), v = (.064 + .012 * sin(min(1, q * 2.5) * PI) - .10 * max(0, u - .02)) + lift, [x, y] = ofHead(u, v);
        line.push([x, y, w * mix(.8, 1.7, q)]);
      }
      strand(line, () => [-sh * .95 + ch * .1, ch * .95, w * 6], mix(.006, .014, r()), shaded(mane, .7), { occ: () => .9, hair: .1, thin: .5 });
    }
    // the tail: from the dock down, fullest at its middle
    for (let i = 0; i < 320; i++) {
      const from = r() ** 1.4 * .34, q0 = r() * PI * 2, rim = sqrt(r()), end = mix(.72, 1.06, r()), line: [number, number, number][] = [], ts: [number, number][] = [], ns: number[][] = [], steps = 8;
      for (let k = 0; k < steps; k++) {
        const q = k / (steps - 1), t = mix(from, end, q), w = mix(.020, .072, ease(.05, .55, t)) * mix(1, .45, ease(.6, 1.05, t)) * mix(.5, 1, rim) * (1 + .12 * sin(q * 5 + i)), up = cos(q0) * w, z = sin(q0) * w * .8, [x, y, a] = arc(tl, ta, tb, t);
        line.push([tx + x - sin(a) * up, ty + y + cos(a) * up, z]); ts.push([t, up]); ns.push([-sin(a) * cos(q0), cos(a) * cos(q0), sin(q0)]);
      }
      strand(line, (k) => ns[k], mix(.010, .022, r()), shaded(tail, .7), { occ: (q) => mix(.5, 1, rim) * mix(.8, 1, q), hair: .1, tail: ts, thin: .5 });
    }
  } else {
    // the fleece: overlapping locks, thick as two fingers, that hang from a parting along the back
    const tri: number[] = [], sum: number[] = [];
    let all = 0;
    for (let i = 0; i < skin.idx.length; i += 3) {
      const [a, b, d] = [skin.idx[i], skin.idx[i + 1], skin.idx[i + 2]];
      if (min(wool(a), wool(b), wool(d)) < .5) continue;
      const p = (k: number, j: number) => at[k * 3 + j], u = [0, 1, 2].map((j) => p(b, j) - p(a, j)), v = [0, 1, 2].map((j) => p(d, j) - p(a, j));
      all += hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; tri.push(i); sum.push(all);
    }
    const COUNT = 3000;
    for (let i = 0, j = 0; i < COUNT; i++) {
      const want = ((i + r()) / COUNT) * all;
      while (j < sum.length - 1 && sum[j] < want) j++;
      const k = tri[j], ids = [skin.idx[k], skin.idx[k + 1], skin.idx[k + 2]]; let q = r(), w = r(); if (q + w > 1) { q = 1 - q; w = 1 - w; }
      const share = [1 - q - w, q, w], P = [0, 1, 2].map((a) => ids.reduce((s, id, b) => s + at[id * 3 + a] * share[b], 0)), n = [0, 1, 2].map((a) => ids.reduce((s, id, b) => s + nor[id * 3 + a] * share[b], 0)), limb = ids.reduce((s, id, b) => s + skin.is(LIMB, id) * share[b], 0), open = ids.reduce((s, id, b) => s + skin.is(OPEN, id) * share[b], 0), h = headed(P[0], P[1]);
      // down and a little back, and off to its own side along the spine
      const g = [-.30 + (r() - .5) * .7, -1, sign(P[2]) * .9 * ease(.55, 1, n[1]) + (r() - .5) * .5], dot = g[0] * n[0] + g[1] * n[1] + g[2] * n[2], d = g.map((v, a) => v - dot * n[a]), dl = hypot(d[0], d[1], d[2]) || 1, e = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]].map((v) => v / dl);
      const size = mix(1, .55, h) * mix(1, .7, limb), L = mix(.050, .082, r()) * size, W = mix(.036, .058, r()) * size, high = mix(.012, .024, r()) * size, tint = shaded(tone([coat[0] * 1.22, coat[1] * 1.27, coat[2] * 1.40], [coat[0] * .88, coat[1] * .84, coat[2] * .76], r() ** 2 * .7), .22), first = out.length / POINT, [root] = along(P[0], P[1]);
      for (let a = 0; a < 4; a++) for (let b = -1; b <= 1; b++) {
        const s = a / 3, rise = high * (sin(min(1, s * 1.25 + .12) * PI * .62) * 1.0 - (s > .8 ? .75 : 0)) + (b ? -.35 * high : 0), across = b * W * .5 * [.62, 1, .92, .34][a], go = (s - .35) * L;
        const p = [0, 1, 2].map((v) => P[v] + (d[v] / dl) * go + e[v] * across + n[v] * rise), tilt = [-.35, .05, .45, .95][a], m = [0, 1, 2].map((v) => n[v] + (d[v] / dl) * tilt + e[v] * b * .75), ml = hypot(m[0], m[1], m[2]);
        put(p[0], p[1], p[2], m.map((v) => v / ml), { occ: open * [.55, .85, 1, .8][a] * (b ? .82 : 1), hair: .7, colour: tint, limb, as: HEAD, root });
      }
      for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) { const v = first + a * 3 + b; idx.push(v, v + 1, v + 3, v + 1, v + 4, v + 3); }
    }
  }
  return { points: Float32Array.from(out), idx: Uint32Array.from(idx) };
}
