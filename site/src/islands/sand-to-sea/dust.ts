// Sand to sea island: sand leaving the crests. In Jack's dune photographs (DSC_5104, DSC_5106) one tan sheet comes
// off a crest along its whole length and lies down the lee under it, mottled, a metre or two thick, with a little
// fuzz standing over the crest line; this is that sheet. Two things draw it:
//
//  - The sheet. The crest points are ordered into lines (brinkLines), and along each line run fifteen soft tubes of
//    dust that follow the ground down the lee: the first at the crest and under a metre thick, the last some 40 m
//    on. A tube is one ribbon that turns to face the camera, with a bell across it and nothing at its edges: a round
//    soft tube looks the same from every side, so a ribbon that faces the lens is all of it. Fifteen of them,
//    overlapping, are a layer of dust over the lee: thin looked at from above, thick looked at along the slope, as a
//    layer is. Being ribbons they are continuous along the crest: no dots from across the slab, no puffs.
//    A ribbon has no width where the eye looks along it, so a crest seen end on is drawn by ribbons laid down the
//    wind through the same section, one from every crossing of the brink, and only there.
//    The dust in them is streaked along the wind and falls as it goes (two reads of the noise tile, slid down the
//    wind at the ground's speed), and the whole sheet breathes with the gusts.
//  - The drift. A few thousand large faint sprites launched from the brinks and carried on, for what blows beyond
//    the sheet. Each one's whole flight is a function of the clock and its own seed.
//
// Nothing here keeps state (the same on WebGPU and the WebGL2 fallback; the stage can hold or step the clock).
// Lit by the one sun, as grains of sand are and not as fine dust is: a grain is a small opaque ball, bright on the
// side the sun is on. Looked at with the sun behind the lens the sheet is the lit sand's tone; looked at towards the
// sun (his frame: the sun 48 degrees off the lens' axis) the grains show their shaded sides and the sheet is a darker,
// redder tan than the sand it lies on (163 108 52 in DSC_5106 against a lit back at 205 150 80).
// The gusts are the sand's own (sand.ts, gustNoise), so a brink streams while the streamers under it run.
import * as THREE from 'three/webgpu';
import {
  acos, atan, attribute, cameraPosition, cross, dot, float, fract, instancedBufferAttribute, max, min, mix, mx_noise_float,
  normalize, positionGeometry, positionWorld, pow, sin, smoothstep, texture, uniform, uv, varying, vec2, vec3,
} from 'three/tsl';
import { gustNoise, noiseTaps, turning } from './sand';

export interface PlumeOptions {
  /** brink points: x, y, z in world metres and a strength 0..1, four numbers each */
  emitters: Float32Array;
  /** the veil's budget, as the sprites it was once made of: the drift now takes a twentieth of it, the sheet none */
  count: number;
  /** unit vector on the ground (x, z) the wind blows towards */
  windTo: [number, number];
  /** the modelled wind at 10 m, metres a second */
  windMs: number;
  /** unit vector to the sun */
  sunDir: [number, number, number];
  /** the ground's height as a texture (metres in .r) over a rectangle, so the veil never sinks into the slope */
  ground?: { tex: THREE.Texture; min: [number, number]; size: [number, number] };
  /** noise.png, the tile the sand reads its gusts from (sand.ts): the veil reads the same gusts */
  noise: THREE.Texture;
  seed?: number;
}

/** A small deterministic generator, so every load draws the same veil. */
function mulberry(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The veil's tone, scene-linear: what the lit sand comes out as (about 205 146 72 on the lab's curve). */
const DUST: [number, number, number] = [0.37, 0.15, 0.05];
/** The same grains seen from their shaded side, as a share of that, channel by channel: lit by the sky and by the
 * sand round them, and through one another (so redder). */
const SHADED: [number, number, number] = [0.72, 0.65, 0.51];
/** What stands over a crest line against the sky is the fine dust the sand carries, and the sun comes through it:
 * pale and a little warm (the sky just over his far crest is 235 238 232 against 245 248 250 higher up). */
const FINE_DUST: [number, number, number] = [0.86, 0.76, 0.6];
/** How much paler thin dust is than thick, channel by channel. */
const THIN: [number, number, number] = [1.4, 1.7, 2.3];
/** The air near the ground moves at about half the record's 10 m speed (the sand's streamers use the same). */
const NEAR_GROUND = 0.5;
/**
 * The sheet's section: fifteen tubes, each [metres downwind of the crest, metres its middle rides over the ground
 * beyond 0.6 of its radius, radius, weight]. Sand leaves a crest low and thin, and the layer builds over the first
 * few metres of the lee (what stands over the crest line itself is a little pale fuzz, as in his frame, and no
 * more: against the sky a little dust shows as a great deal); it runs on a couple of metres thick and thins over
 * some forty metres. The tubes stand closer than they are thick, so together they are one layer and no band shows.
 */
const TUBES: [number, number, number, number][] = [
  [0.3, 0.05, 0.45, 0.08],
  [1.5, 0.1, 1.15, 0.6],
  [3.2, 0.15, 1.4, 0.9],
  [5.4, 0.2, 1.4, 0.95],
  [8, 0.2, 1.9, 0.88],
  [11, 0.15, 2.1, 0.8],
  [14, 0.1, 2.3, 0.72],
  [17, 0, 2.4, 0.64],
  [20.5, 0, 2.5, 0.56],
  [24, 0, 2.5, 0.47],
  [27.5, 0, 2.5, 0.38],
  [31, 0, 2.5, 0.3],
  [35, 0, 2.5, 0.22],
  [39, 0, 2.5, 0.14],
  [43, 0, 2.5, 0.07],
];
/** A ribbon is this many radii wide each side; the bell is nothing there. */
const REACH = 2.2;

/** The ground's height in JS from the height texture (bilinear), or null without one. */
function heightReader(g: PlumeOptions['ground']) {
  const img: any = g?.tex.image;
  if (!g || !img?.data) return null;
  const { data, width: nx, height: nz } = img;
  return (x: number, z: number) => {
    const fx = Math.min(nx - 1.001, Math.max(0, ((x - g.min[0]) / g.size[0]) * (nx - 1)));
    const fz = Math.min(nz - 1.001, Math.max(0, ((z - g.min[1]) / g.size[1]) * (nz - 1)));
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j;
    const r0 = j * nx + i, r1 = r0 + nx;
    return (data[r0] * (1 - a) + data[r0 + 1] * a) * (1 - b) + (data[r1] * (1 - a) + data[r1 + 1] * a) * b;
  };
}

/**
 * The brink points put in order: lines of x, y, z, strength (four numbers a point), each running across the wind.
 * The points come from a grid, a few deep across each brink. They are gathered in lanes 4 m wide along the wind; in a
 * lane, points within 7 m of one another are one crossing of a brink; crossings in neighbouring lanes within 10 m
 * along the wind are joined. With the ground's height `h`, each crossing is moved to the crest itself (the highest
 * ground of the crossing) and on to where the ground first falls away from it. Lines shorter than five crossings
 * are left to the drift. A line's strength runs out over its last 12 m.
 */
export function brinkLines(emitters: Float32Array, windTo: [number, number], h?: ((x: number, z: number) => number) | null) {
  const [wx, wz] = windTo;
  const LANE = 4, GAP = 10, JOIN = 14;
  type Node = { al: number; ac: number; y: number; k: number; next: Node | null; taken: boolean };
  const lanes = new Map<number, number[]>();
  for (let i = 0; i < emitters.length; i += 4) {
    const lane = Math.floor((emitters[i + 2] * wx - emitters[i] * wz) / LANE);
    if (!lanes.has(lane)) lanes.set(lane, []);
    lanes.get(lane)!.push(i);
  }
  const al = (i: number) => emitters[i] * wx + emitters[i + 2] * wz;
  const nodes = new Map<number, Node[]>();
  for (const [lane, pts] of lanes) {
    pts.sort((p, q) => al(p) - al(q));
    const list: Node[] = [];
    for (let j = 1, start = 0; j <= pts.length; j++) {
      if (j < pts.length && al(pts[j]) - al(pts[j - 1]) <= GAP) continue;
      let sw = 0, sal = 0, sy = 0, k = 0;
      for (let c = start; c < j; c++) {
        const e = pts[c], w = emitters[e + 3] + 0.05;
        sw += w; sal += al(e) * w; sy += emitters[e + 1] * w; k = Math.max(k, emitters[e + 3]);
      }
      const node: Node = { al: sal / sw, ac: (lane + 0.5) * LANE, y: sy / sw, k, next: null, taken: false };
      if (h) {
        // the crossing's highest ground, then the first two metres after it that drop at more than three degrees
        const at = (a: number) => h(a * wx - node.ac * wz, a * wz + node.ac * wx);
        let top = al(pts[start]) - 6, best = -1e9;
        for (let a = top; a < al(pts[j - 1]) + 2; a += 0.5) {
          const y = at(a);
          if (y >= best) { best = y; top = a; }
        }
        node.al = top;
        for (let a = top; a < top + 8; a += 0.5) {
          if (at(a) - at(a + 2) > 0.11) { node.al = a; break; }
        }
        node.y = at(node.al);
      }
      list.push(node);
      start = j;
    }
    nodes.set(lane, list);
  }
  const order = [...nodes.keys()].sort((a, b) => a - b);
  for (const lane of order) for (const node of nodes.get(lane)!) {
    for (const step of [1, 2]) {
      let best: Node | null = null, d = JOIN * step;
      for (const c of nodes.get(lane + step) ?? []) {
        if (!c.taken && Math.abs(c.al - node.al) < d) { d = Math.abs(c.al - node.al); best = c; }
      }
      if (best) { node.next = best; best.taken = true; break; }
    }
  }
  const lines: Float32Array[] = [];
  for (const lane of order) for (const first of nodes.get(lane)!) {
    if (first.taken) continue;
    const run: Node[] = [];
    for (let c: Node | null = first; c; c = c.next) run.push(c);
    if (run.length < 5) continue;
    // the grid's steps taken out of the line (twice a quarter, a half, a quarter along it)
    for (let pass = 0; pass < 2; pass++) {
      let before = run[0];
      for (let i = 1; i < run.length - 1; i++) {
        const now = { ...run[i] }, after = run[i + 1];
        run[i].al = before.al * 0.25 + now.al * 0.5 + after.al * 0.25;
        run[i].y = before.y * 0.25 + now.y * 0.5 + after.y * 0.25;
        run[i].k = before.k * 0.25 + now.k * 0.5 + after.k * 0.25;
        before = now;
      }
    }
    const line = new Float32Array(run.length * 4);
    run.forEach((c, i) => {
      const end = Math.min(1, i / 3, (run.length - 1 - i) / 3);
      line.set([c.al * wx - c.ac * wz, c.y, c.al * wz + c.ac * wx, c.k * end * end * (3 - 2 * end)], i * 4);
    });
    lines.push(line);
  }
  return lines;
}

export function createCrestPlumes(o: PlumeOptions) {
  const u = {
    time: uniform(0),
    amount: uniform(1.0), // 0 a still day, 1 the modelled afternoon
    wind: uniform(new THREE.Vector2(o.windTo[0], o.windTo[1])),
    windMs: uniform(o.windMs),
    sun: uniform(new THREE.Vector3(...o.sunDir)),
    sunColor: uniform(new THREE.Color().setRGB(1.0, 0.9, 0.74)),
  };
  const noise = noiseTaps(o.noise);
  const wind3 = vec3(u.wind.x, 0, u.wind.y);
  const side3 = cross(wind3, vec3(0, 1, 0));
  // Grains of sand in the air, each a small matt ball: how much of its lit side the lens sees is the phase of a
  // Lambert sphere, 1 with the sun behind the lens and nothing looking into the sun. What is left then is the
  // grains' shaded sides, lit by the sky and the sand round them (SHADED).
  const lit = (pos: any) => {
    const c = dot(normalize(cameraPosition.sub(pos)), u.sun).clamp(-1, 1); // cosine of the phase angle
    const a = acos(c);
    const phase = sin(a).add(float(Math.PI).sub(a).mul(c)).div(Math.PI);
    return vec3(...DUST).mul(mix(vec3(...SHADED), vec3(1.05), pow(phase, 0.8)));
  };
  // the wind comes in gusts that travel down the slab; a brink only streams hard while one is passing
  const gustAt = (x: any, z: any) =>
    smoothstep(-0.3, 0.5, gustNoise(noise, x.mul(u.wind.x).add(z.mul(u.wind.y)), z.mul(u.wind.x).sub(x.mul(u.wind.y)), u.time, u.windMs));

  const veil = new THREE.Group();
  veil.name = 'sand to sea veil';
  const h = heightReader(o.ground);

  // ---- the sheet ----
  const lines = brinkLines(o.emitters, o.windTo, h);
  if (lines.length) {
    const centre: number[] = [], tan: number[] = [], crest: number[] = [], par: number[] = [], from: number[] = [], index: number[] = [];
    // one ribbon: its points (x, y, z), the crest's direction at each, each point's strength and radius, and the
    // crest point each belongs to
    // (`far`: 1 for a ribbon that is kept from across the slab, 2 for one that is let go there)
    const ribbon = (pts: number[][], crestAt: number[][], k: number[], r: number[], rib: number, of: number[][], far = 1) => {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const tl = Math.hypot(t[0], t[1], t[2]) || 1;
        for (const side of [-1, 1]) {
          centre.push(...pts[i]);
          tan.push(t[0] / tl, t[1] / tl, t[2] / tl);
          crest.push(...crestAt[i]);
          from.push(...of[i]);
          par.push(side * far, k[i], r[i], rib);
        }
        const v = centre.length / 3;
        if (i > 0) index.push(v - 4, v - 3, v - 2, v - 2, v - 3, v - 1);
      }
    };
    // a tube rides the ground of the lee (without the ground's height, a lee of twelve degrees is taken)
    const groundAt = (line: Float32Array, i: number, s: number): [number, number, number] => {
      const x = line[i * 4] + o.windTo[0] * s, z = line[i * 4 + 2] + o.windTo[1] * s;
      return [x, h ? h(x, z) : line[i * 4 + 1] - Math.max(0, s) * 0.21, z];
    };
    const place = (line: Float32Array, i: number, s: number, lift: number, r: number) => {
      const [x, g, z] = groundAt(line, i, s);
      return [x, g + r * 0.6 + lift, z];
    };
    // and only a lee carries it: where the ground beyond the crest has not come down from it (a flat, the next
    // dune's back), the layer is gone
    const onLee = (line: Float32Array, i: number, s: number) =>
      s < 4 ? 1 : Math.min(1, Math.max(0, (line[i * 4 + 1] - groundAt(line, i, s)[1]) / (0.11 * s)));
    for (const line of lines) {
      const n = line.length / 4;
      const along: number[][] = [];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1) * 4, b = Math.min(n - 1, i + 1) * 4;
        const t = [line[b] - line[a], line[b + 1] - line[a + 1], line[b + 2] - line[a + 2]];
        const tl = Math.hypot(t[0], t[1], t[2]) || 1;
        along.push([t[0] / tl, t[1] / tl, t[2] / tl]);
      }
      const ks = Array.from({ length: n }, (_, i) => line[i * 4 + 3]);
      const crestPts = ks.map((_, i) => [line[i * 4], line[i * 4 + 1], line[i * 4 + 2]]);
      // the tubes along the crest
      for (const [t, [s, lift, r, w]] of TUBES.entries()) {
        ribbon(ks.map((_, i) => place(line, i, s, lift, r)), along, ks.map((k, i) => k * w * onLee(line, i, s)), ks.map(() => r), 0, crestPts, t % 3 === 1 ? 1 : 2);
      }
      // and across it, for a crest seen end on: from every crossing one ribbon down the wind through the same
      // section, coming from nothing a metre before the brink and going to nothing 48 m after. Side by side (4 m
      // apart, each wider than that) they are the same sheet; each is given the share that makes them sum to it.
      const section: [number, number, number, number][] = [[-1, 0.3, 0.6, 0], ...TUBES, [48, 0, 2.5, 0]];
      for (let i = 0; i < n; i++) {
        if (ks[i] < 0.02) continue;
        ribbon(
          section.map(([s, lift, r]) => place(line, i, s, lift, r)), section.map(() => along[i]),
          section.map(([s, , r, w]) => ks[i] * w * onLee(line, i, s) * Math.min(1, 4 / (1.77 * r)) * 0.6), section.map(([, , r]) => r), 1,
          section.map(() => crestPts[i]),
        );
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(centre, 3));
    geo.setAttribute('veilTan', new THREE.Float32BufferAttribute(tan, 3));
    geo.setAttribute('veilCrest', new THREE.Float32BufferAttribute(crest, 3));
    geo.setAttribute('veilPar', new THREE.Float32BufferAttribute(par, 4));
    geo.setAttribute('veilFrom', new THREE.Float32BufferAttribute(from, 3));
    geo.setIndex(index);

    const aTan = attribute('veilTan', 'vec3'), aCrest = attribute('veilCrest', 'vec3'), aPar = attribute('veilPar', 'vec4');
    const c0 = positionGeometry;
    // From across the slab a tube a metre thick is a pixel or two: a hard pale line along the brink. So a tube is
    // never drawn thinner than about a dozen pixels, is made that much fainter, and is moved downwind by what it
    // gained, so it does not spread back over the crest.
    // And from across the slab fifteen ribbons, each drawn a dozen pixels wide, lie six deep over every lee and are
    // most of the veil's cost for nothing seen: there every third one is kept, wider, and carries the other two's
    // dust (the sheet is the same sheet; the frame is two milliseconds shorter).
    const side = aPar.x.sign();
    const kept = aPar.x.abs().lessThan(1.5);
    const away = cameraPosition.sub(c0).length();
    const across3 = smoothstep(450, 1100, away);
    const rEff = max(kept.select(aPar.z.mul(across3.mul(0.9).add(1)), aPar.z), away.mul(0.0017));
    const thin = aPar.z.div(rEff).mul(kept.select(across3.mul(2).add(1), float(1).sub(across3)));
    const c = c0.add(wind3.mul(rEff.sub(aPar.z).mul(0.9)));
    // the ribbon faces the camera: across the tube and across the line of sight. Seen nearly along its length a
    // tube is deeper (to twice) and then, where a ribbon would have no width, is let go. Where the crest's tubes
    // are let go the ribbons down the wind take over, and nowhere else: from the side and from above they are shut
    // (no width at all, so they cost nothing there).
    const toEye = normalize(cameraPosition.sub(c));
    const acrossView = cross(aTan, toEye);
    const sinT = acrossView.length();
    const crestSeen = smoothstep(0.1, 0.32, cross(aCrest, toEye).length());
    const deep = min(float(1).div(max(sinT, 0.5)), 2).mul(smoothstep(0.1, 0.32, sinT)).mul(mix(float(1), float(1).sub(crestSeen), aPar.w));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.positionNode = c.add(acrossView.div(max(sinT, 1e-3)).mul(side).mul(rEff).mul(REACH).mul(deep.mul(aPar.y).mul(thin).greaterThan(0.002).select(1, 0)));
    // (one sheet, as his is: a crest that sheds at all sheds along its whole length, and a gust thickens it by half)
    const strength = varying(aPar.y.sqrt().mul(thin).mul(deep).mul(gustAt(c0.x, c0.z).mul(0.36).add(0.64)));
    const tubeR = varying(aPar.z);
    const body = smoothstep(0.5, 1.0, tubeR); // 0 for the tube at the crest itself (the fine dust), 1 for the sheet
    const crestY = varying(attribute('veilFrom', 'vec3').y);
    const across = varying(side);
    const bell = across.mul(across).mul(-REACH * REACH).exp().sub(Math.exp(-REACH * REACH)).max(0);

    // The dust in the sheet, at the pixel's own place: billows and the wisps in them. Their pattern lies across the
    // wind and up, and only slowly changes down the wind: a lens looking along a lee looks through a dozen ribbons,
    // and a pattern that changed from one to the next would average away to a plain wash (it did). So the ribbons
    // of one line of sight carry nearly one pattern, and the lens sees billows; looked at from above the same
    // pattern is long streaks down the wind. It falls (a lee's dust comes down the slope) and is carried on.
    const p = positionWorld;
    const al = p.x.mul(u.wind.x).add(p.z.mul(u.wind.y)), ac = p.z.mul(u.wind.x).sub(p.x.mul(u.wind.y));
    // (billows four or five metres across and wisps a metre across in them, which is what mottles his sheet)
    // The wisps are finer than any pattern fixed to the ground can be and still be the same from ribbon to ribbon,
    // so theirs is fixed to the line of sight: where the lens' ray stands on a wall round the lens at the crest's
    // own distance (so the wisps are a metre wide at the crest, near or far). Every ribbon on a ray then carries
    // the same wisp. It drifts over the ground as the lens moves, which blowing sand may; from across the slab the
    // wisps are finer than a pixel and are left out.
    const run = al.sub(u.time.mul(u.windMs).mul(NEAR_GROUND));
    const fall = p.y.add(u.time.mul(1.2));
    const billow = turning(noise.at(ac.div(4.6), fall.div(2.2).add(run.div(34)), 0.83, 0.29), u.time.mul(0.06));
    const ray = p.sub(cameraPosition);
    const reach = varying(cameraPosition.sub(attribute('veilFrom', 'vec3')).length());
    const flat = vec2(ray.x, ray.z).length().max(0.5);
    const round = atan(ray.x.mul(u.wind.y).sub(ray.z.mul(u.wind.x)), ray.x.mul(u.wind.x).add(ray.z.mul(u.wind.y)).negate()).mul(reach); // metres round the wall, nothing looking up the wind
    const up = ray.y.div(flat).mul(reach).add(u.time.mul(0.9)); // metres up it; the dust comes down
    // (a little taller than they are wide, and leaning: curtains coming down the lee)
    const lean = up.add(round.mul(0.35));
    const wispA = turning(noise.at(round.div(1.0), lean.div(1.25), 0.21, 0.67), u.time.mul(0.13).add(2));
    const wispB = turning(noise.at(round.div(0.33), lean.div(0.5), 0.57, 0.11), u.time.mul(0.21).add(1));
    const fine = float(1).sub(smoothstep(160, 520, reach));
    const finest = float(1).sub(smoothstep(110, 260, reach));
    // (a wide step: his sheet is cloud, dense and less dense, with no edge anywhere in it)
    const streaked = smoothstep(-0.4, 0.46, billow.mul(0.62).add(wispA.mul(0.5).mul(fine)).add(wispB.mul(0.34).mul(finest))).mul(0.58).add(0.42);
    // nothing where the ribbon meets the ground (so the ground never cuts it on a line), nothing within a few metres
    // of the lens
    let lifted: any = float(1);
    if (o.ground) {
      const img: any = o.ground.tex.image;
      const smooth = new THREE.DataTexture(
        Uint16Array.from(img.data as Float32Array, (y) => THREE.DataUtils.toHalfFloat(y)), img.width, img.height,
        THREE.RedFormat, THREE.HalfFloatType,
      );
      smooth.minFilter = smooth.magFilter = THREE.LinearFilter;
      smooth.needsUpdate = true;
      geo.addEventListener('dispose', () => smooth.dispose());
      const at = vec2(p.x, p.z).sub(vec2(...o.ground.min)).div(vec2(...o.ground.size))
        .mul(vec2((img.width - 1) / img.width, (img.height - 1) / img.height)).add(vec2(0.5 / img.width, 0.5 / img.height));
      // ... and nothing far over it either. A ribbon that faces a lens low in the lee stands up past the crest
      // behind it, and what it draws there is dust metres over the ground it is above: dark cloud in the sky over
      // every crest. The layer is what lies next to the ground: half a metre deep at the crest, where the sand has
      // only just left, two metres down the lee (a tube's own radius says which), deeper where a billow is.
      const over = p.y.sub(texture(smooth, at).r);
      const deepHere = tubeR.mul(0.7).add(0.25).mul(billow.mul(0.9).add(1).max(0.55));
      lifted = smoothstep(0.02, 0.5, over).mul(float(1).sub(smoothstep(0.45, 1.0, over.div(deepHere))));
      // (and the body of the sheet, the tubes past the first few metres, is under the crest's own height: from low
      // in the lee their tops would stand over the crest line as dark tufts)
      lifted = lifted.mul(mix(float(1), float(1).sub(smoothstep(-0.7, -0.15, p.y.sub(crestY))), body));
    }
    const clear = smoothstep(8, 40, cameraPosition.sub(p).length());
    // (one ribbon's share: a lens looking along a lee looks through half a dozen of them, one looking down on it
    // through one or two)
    // (the fine dust at the crest is a plain soft glow: wisps drawn in it stand against the sky as bristles)
    const alpha = bell.mul(strength).mul(mix(float(0.55), streaked, body)).mul(lifted).mul(clear).mul(u.amount).mul(1.15).min(0.9);
    m.opacityNode = alpha;
    // (thin dust is a little paler than thick, and where a billow is thick its grains shade one another. No paler
    // than this: a pale veil lies over the whole dune field as a wash, which is the sand gone pale.)
    // The first tubes, at the crest, are the fine dust (FINE_DUST), not the sand.
    m.colorNode = mix(
      vec3(...FINE_DUST),
      varying(lit(c)).mul(mix(vec3(...THIN), vec3(1), smoothstep(0.0, 0.25, alpha))).mul(mix(float(1.12), float(0.84), streaked)),
      body,
    );
    const sheet = new THREE.Mesh(geo, m);
    sheet.name = 'veil sheet';
    sheet.frustumCulled = false;
    veil.add(sheet);
  }

  // ---- the drift ----
  const n = o.emitters.length / 4;
  const count = n ? Math.round(o.count * 0.05) : 0;
  if (count > 0) {
    const rnd = mulberry(o.seed ?? 20250403);
    // each sprite belongs to one brink point for good; stronger brinks get more of them
    const cum = new Float32Array(n);
    let total = 0;
    for (let i = 0; i < n; i++) { total += o.emitters[i * 4 + 3]; cum[i] = total; }
    const emit = new Float32Array(count * 4);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const r = rnd() * total;
      let lo = 0, hi = n - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
      emit.set(o.emitters.subarray(lo * 4, lo * 4 + 4), i * 4);
      seed.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    }
    const aEmit = instancedBufferAttribute(new THREE.InstancedBufferAttribute(emit, 4), 'vec4');
    const aSeed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seed, 4), 'vec4');

    const life = aSeed.x.mul(4).add(5.5); // seconds in the air
    const age = fract(u.time.div(life).add(aSeed.y)); // 0 at the brink, 1 gone
    const tau = age.mul(life);
    // launched at about half the 10 m wind and slowing as it drops out of the stream behind the crest
    const speed = u.windMs.mul(NEAR_GROUND).mul(aSeed.z.mul(0.5).add(0.75));
    const run = speed.mul(tau).mul(float(1).sub(age.mul(0.35)));
    const loft = aSeed.w.mul(1.0).add(0.5).mul(tau).sub(tau.mul(tau).mul(0.2)); // up a metre or three, then down
    const wander = mx_noise_float(vec3(aSeed.x.mul(40), aSeed.y.mul(40), tau.mul(0.6))).mul(tau).mul(0.55);
    const start = aEmit.xyz.add(side3.mul(aSeed.w.sub(0.5).mul(8.0))).add(wind3.mul(aSeed.z.mul(4.0)));
    const flight = start.add(wind3.mul(run)).add(side3.mul(wander)).add(vec3(0, 1, 0).mul(loft.add(0.6)));
    const sizeNear = mix(4.0, 13.0, pow(age, 0.7)).mul(aSeed.z.mul(0.6).add(0.7));
    // (never smaller than about a dozen pixels, and that much fainter: from across the slab the sprites are one
    // soft band, not a row of dots along each brink)
    const far = cameraPosition.sub(aEmit.xyz).length().mul(0.0052).mul(age.mul(0.9).add(0.55));
    const size = max(sizeNear, far);
    const thin = sizeNear.div(size).pow(1.5);
    let pos: any = flight;
    if (o.ground) {
      const g = texture(o.ground.tex, vec2(flight.x, flight.z).sub(vec2(...o.ground.min)).div(vec2(...o.ground.size))).r;
      pos = vec3(flight.x, max(flight.y, g.add(size.mul(0.3))), flight.z);
    }
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = pos;
    m.scaleNode = size;
    const d = uv().sub(0.5).length().mul(2);
    const soft = pow(smoothstep(1.0, 0.0, d), 1.6);
    const fade = smoothstep(0.0, 0.25, age).mul(pow(float(1).sub(age), 1.4));
    // a sprite within a few metres of the lens would show as a soft disc: it thins out before it gets there
    const clear = smoothstep(14, 60, cameraPosition.sub(pos).length());
    // what is one value for a whole sprite (its fade, its gust, the light it scatters) is worked out once at its
    // corners and carried to its pixels; only the soft disc is drawn per pixel
    const strength = varying(fade.mul(gustAt(aEmit.x, aEmit.z).mul(0.6).add(0.4)).mul(aEmit.w.mul(0.6).add(0.4)).mul(clear).mul(thin));
    m.opacityNode = soft.mul(strength).mul(u.amount).mul(0.08);
    m.colorNode = varying(lit(pos));
    const sprites = new THREE.Sprite(m);
    sprites.name = 'veil drift';
    sprites.count = count;
    sprites.frustumCulled = false;
    veil.add(sprites);
  }

  // (a group's own order is its children's: def.ts sets it to draw after the ground and the water)
  veil.renderOrder = 200;
  return Object.assign(veil, { plumeUniforms: u });
}

/**
 * Crest points of a heightfield of low, rounded dunes: where the ground has not been falling along the wind and then
 * falls away into a lee of more than about six degrees. `h(x, z)` is the ground in metres; the rectangle is scanned
 * every `step` metres. A point's strength is its lee's steepness and how far the crest stands over the ground up and
 * down the wind from it: a low roll in a hollow sheds next to nothing, a dune's top streams.
 */
export function findBrinks(
  h: (x: number, z: number) => number, min: [number, number], max_: [number, number], windTo: [number, number],
  step = 3, keep?: (x: number, z: number) => boolean,
) {
  const out: number[] = [];
  const [wx, wz] = windTo;
  // (measured over eight metres a step: the backs carry rolls a few metres long that are not crests)
  const d = 8;
  for (let z = min[1]; z <= max_[1]; z += step) {
    for (let x = min[0]; x <= max_[0]; x += step) {
      if (keep && !keep(x, z)) continue;
      const y = h(x, z);
      const up = h(x - wx * d, z - wz * d), down = h(x + wx * d, z + wz * d), down2 = h(x + wx * d * 2, z + wz * d * 2);
      const fall = (y - down) / d, fall2 = (down - down2) / d, rise = (y - up) / d;
      if (!(rise > -0.035 && fall > 0.02 && fall2 > 0.09)) continue;
      const round = (h(x - wx * 45, z - wz * 45) + h(x - wx * 90, z - wz * 90) + h(x + wx * 45, z + wz * 45) + h(x + wx * 90, z + wz * 90)) / 4;
      const stands = Math.min(1, Math.max(0, (y - round - 0.5) / 3));
      const k = Math.min(1, (fall2 - 0.07) * 6) * stands;
      if (k > 0.12) out.push(x, y, z, k);
    }
  }
  return new Float32Array(out);
}
