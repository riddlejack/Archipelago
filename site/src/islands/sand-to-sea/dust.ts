// Sand to sea island: the spice, sand leaving the crests and lying in the air over the erg. In Jack's dune
// photographs (DSC_5106, DSC_5107) and the room's scene made from them, the blown sand is three things, and this draws
// each, at the record's speeds (from 219 degrees, 18.6 mph, gusting 31, at 16:43 on 3 April 2025):
//
//  - The sheet: one dark, streaky tan sheet coming off a crest along its whole length and lying down the lee under it,
//    a metre or two thick. The crest points are ordered into lines (brinkLines), and along each line run fifteen soft
//    tubes of dust that follow the ground down the lee. A tube is one ribbon that turns to face the camera, with a bell
//    across it; fifteen of them, overlapping, are a layer: thin looked at from above, thick looked at along the slope.
//    A crest seen end on is drawn by ribbons laid down the wind through the same section.
//  - The wisps: brighter dust standing over each brink and streaming off it, rising a little as it goes, lit forward
//    toward the low sun (fine dust scatters forward: looked at toward the sun it glows, as the room's veil over the
//    far crest does and as Jack asked, spice-like dust blown over the crests). Ribbons of
//    their own family in the same draw, up to six metres over the crest and fifty down the wind, so they read as
//    plumes from the orbit too. Gusts run along the crests (the room: "the gust reaches each part of the crest in
//    turn"): a brink streams hard where a gust is passing and the pulse travels along it.
//  - The air over the erg: dust thick and warm low over the dunes and thinning upward (a scale height of seven
//    metres), in billows a hundred metres long that are carried down the wind at its speed, clear beyond the erg.
//    Two translucent sheets draped over the ground at two and eight metres, each faded where the ground comes up to
//    it and near the lens, and not drawn at all for a lens down among the dunes (seen edge on they are faded out
//    there anyway, and they were three milliseconds of its frame). From the orbit they are the moving plumes over the sand; from a dune they take the
//    far crests toward warm haze, as his frame's far dune is taken.
//  - And the drift: a few thousand large faint sprites launched from the brinks, for what blows beyond the sheet.
//
// Nothing here keeps state (the same on WebGPU and the WebGL2 fallback; the stage can hold or step the clock).
// The sheet is lit as grains of sand are: a grain is a small opaque ball, bright on the side the sun is on, so looked
// at toward the sun the sheet is a darker, redder tan than the sand it lies on (163 108 52 in DSC_5106 against a lit
// back at 205 150 80). The wisps and the air are fine dust and are lit the other way (Henyey-Greenstein, g 0.5).
// The streamers over the near ripples are in the sand itself (sand.ts). The gusts are the sand's (gustNoise), so a
// brink streams while the streamers under it run.
import * as THREE from 'three/webgpu';
import {
  abs, acos, atan, attribute, cameraPosition, cross, dot, float, fract, instancedBufferAttribute, max, min, mix,
  mx_noise_float, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, step, texture, uniform, uv, varying,
  vec2, vec3,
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
/**
 * The wisps' section: [metres downwind of the brink, metres over the crest's height, radius, weight]. Sand lifted off
 * the crest rises a little as it is carried (the room: about ten degrees) while the lee falls away under it.
 */
const WISPS: [number, number, number, number][] = [
  [0.5, 0.35, 0.55, 0.45],
  [3, 0.6, 0.9, 0.85],
  [7, 1.0, 1.3, 0.9],
  [13, 1.5, 1.8, 0.8],
  [21, 2.1, 2.4, 0.6],
  [31, 2.8, 3.0, 0.4],
  [44, 3.5, 3.6, 0.22],
];
// (B6: half as high and two thirds as thick as they were. In DSC_5106 the sand off the far crest hugs it, a metre or
// two deep down the lee; standing six metres over the crest they were a smoke in the sky over every crest.)
/** The wisps' fine dust (scene-linear): the room's veil over the lit sand, 226 184 126 against 209 155 82, on the
 * sheet's lit tone. A third of the wisps' colour; the rest is the grains' (B6). */
const WISP: [number, number, number] = [0.48, 0.28, 0.15];
/** Forward scattering of fine dust (Henyey-Greenstein). */
const HG_G = 0.5;
/** The air over the erg: the draped sheets' heights over the ground (metres), the dust's scale height, and the
 * vertical optical depth of the whole layer where a billow is thickest. */
const AIR_SHEETS = [2, 8];
const AIR_SCALE = 7;
const AIR_DEPTH = 0.32;
const _q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
const PLUME_K = Number(_q.get('plumek') ?? 2.6), STREAM_K = Number(_q.get('streamk') ?? 0.4);
/** The air's tone (fine dust, scene-linear): paler and less red than the wisps, toward the photographs' low white. */
const AIR: [number, number, number] = [0.62, 0.43, 0.26];
/** Gust pulses run along the crests at this speed (metres a second), as well as down the wind with it. */
const ALONG_CREST = 6;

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
  // (lab switches, for measuring: `?air=0` leaves the air over the erg out, `?wisps=0` the wisps)
  const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
  const withAir = q.get('air') !== '0', withWisps = q.get('wisps') !== '0';
  // The lee sheet is off (round three, B3): over the erg's broad aprons it lay as a brown smear across his 1:1 middle
  // and read as fixed streaks from above (he likened them to wood grain). The blown sand is the wisps off the
  // crests, carried down the wind. `?leesheet=1` puts the sheet back.
  const withSheet = q.get('leesheet') === '1';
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
  // ... and the pulse runs along a crest as it passes (the across-wind axis is about the crests' own)
  const gustAlong = (x: any, z: any) =>
    smoothstep(-0.35, 0.45, gustNoise(noise, x.mul(u.wind.x).add(z.mul(u.wind.y)), z.mul(u.wind.x).sub(x.mul(u.wind.y)).sub(u.time.mul(ALONG_CREST)), u.time, u.windMs));
  // Fine dust scatters forward: how much of the sun it sends to the lens at a point, against an even scatter
  // (Henyey-Greenstein; about 6 looking into the sun, a quarter with it behind the lens), eased so it glows and
  // never blows out.
  const forward = (pos: any) => {
    const c = dot(normalize(pos.sub(cameraPosition)), u.sun);
    const hg = float(1 - HG_G * HG_G).div(pow(float(1 + HG_G * HG_G).sub(c.mul(2 * HG_G)), 1.5));
    // (a floor of three quarters: a plume over sun-lit sand is lit by the sand and the sky as well, and by its own
    // dust many times over; with the sun behind the lens it is pale, never a grey smoke)
    return hg.mul(0.25).add(0.75).min(2.1);
  };
  // the ground's height, smooth (half floats filter on every backend), for what must never be cut by the ground
  let smooth: THREE.DataTexture | null = null;
  let groundUv: ((x: any, z: any) => any) | null = null;
  if (o.ground) {
    const img: any = o.ground.tex.image;
    smooth = new THREE.DataTexture(
      Uint16Array.from(img.data as Float32Array, (y) => THREE.DataUtils.toHalfFloat(y)), img.width, img.height,
      THREE.RedFormat, THREE.HalfFloatType,
    );
    smooth.minFilter = smooth.magFilter = THREE.LinearFilter;
    smooth.needsUpdate = true;
    const g = o.ground;
    groundUv = (x: any, z: any) => vec2(x, z).sub(vec2(...g.min)).div(vec2(...g.size))
      .mul(vec2((img.width - 1) / img.width, (img.height - 1) / img.height)).add(vec2(0.5 / img.width, 0.5 / img.height));
  }
  const groundAtNode = (x: any, z: any) => texture(smooth!, groundUv!(x, z)).r;

  const veil = new THREE.Group();
  veil.name = 'sand to sea veil';
  const h = heightReader(o.ground);

  // ---- the sheet ----
  const lines = brinkLines(o.emitters, o.windTo, h);
  if (lines.length) {
    // two meshes: the sheet's ribbons and the wisps' (each material then reads only its own pattern's taps)
    type Ribbons = { centre: number[]; tan: number[]; crest: number[]; par: number[]; from: number[]; index: number[] };
    const ribbons = (): Ribbons => ({ centre: [], tan: [], crest: [], par: [], from: [], index: [] });
    const sheetR = ribbons(), wispR = ribbons();
    // one ribbon: its points (x, y, z), the crest's direction at each, each point's strength and radius, and the
    // crest point each belongs to
    // (`far`: 1 for a ribbon that is kept from across the slab, 2 for one that is let go there)
    const ribbon = (R: Ribbons, pts: number[][], crestAt: number[][], k: number[], r: number[], rib: number, of: number[][], far = 1) => {
      const { centre, tan, crest, par, from, index } = R;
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
    const wispAt = (line: Float32Array, i: number, s: number, lift: number, r: number) => {
      const [x, g, z] = groundAt(line, i, s);
      return [x, Math.max(line[i * 4 + 1] + lift, g + r * 0.7), z];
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
        ribbon(sheetR, ks.map((_, i) => place(line, i, s, lift, r)), along, ks.map((k, i) => k * w * onLee(line, i, s)), ks.map(() => r), 0, crestPts, t % 3 === 1 ? 1 : 2);
      }
      // the wisps over the brink, on the crest's own height (they stand over the lee as it falls away)
      for (const [t, [s, lift, r, w]] of (withWisps ? WISPS : []).entries()) {
        ribbon(wispR, ks.map((_, i) => wispAt(line, i, s, lift, r)), along, ks.map((k) => k * w), ks.map(() => r), 2, crestPts, t % 2 === 1 ? 1 : 2);
      }
      // and across it, for a crest seen end on: from every crossing one ribbon down the wind through the same
      // section, coming from nothing a metre before the brink and going to nothing 48 m after. Side by side (4 m
      // apart, each wider than that) they are the same sheet; each is given the share that makes them sum to it.
      const section: [number, number, number, number][] = [[-1, 0.3, 0.6, 0], ...TUBES, [48, 0, 2.5, 0]];
      for (let i = 0; i < n; i++) {
        if (ks[i] < 0.02) continue;
        ribbon(
          sheetR, section.map(([s, lift, r]) => place(line, i, s, lift, r)), section.map(() => along[i]),
          section.map(([s, , r, w]) => ks[i] * w * onLee(line, i, s) * Math.min(1, 4 / (1.77 * r)) * 0.6), section.map(([, , r]) => r), 1,
          section.map(() => crestPts[i]),
        );
        const wsec: [number, number, number, number][] = [[-0.6, 0.25, 0.4, 0], ...WISPS, [58, 4.2, 4.2, 0]];
        // (each at least 2.5 m in radius, wider than the 4 m between them, so side by side they are one sheet: at
        // under a metre near the crest, a lens low on the erg saw them one by one as straight pale strokes crossing
        // the lees, B5's "straight diagonal lines")
        if (withWisps) ribbon(
          wispR, wsec.map(([s, lift, r]) => wispAt(line, i, s, lift, r)), wsec.map(() => along[i]),
          wsec.map(([, , r, w]) => ks[i] * w * Math.min(1, 4 / (1.77 * Math.max(r, 2.5))) * 0.6), wsec.map(([, , r]) => Math.max(r, 2.5)), 3,
          wsec.map(() => crestPts[i]),
        );
      }
    }
    const veilMesh = (R: Ribbons, wisp: boolean) => {
    const { centre, tan, crest, par, from, index } = R;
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
    // (the families: 0 the sheet along the crest, 1 across it, 2 the wisps along it, 3 across it)
    const acrossFam = fract(aPar.w.mul(0.5)).mul(2);
    const deep = min(float(1).div(max(sinT, 0.5)), 2).mul(smoothstep(0.1, 0.32, sinT)).mul(mix(float(1), float(1).sub(crestSeen), acrossFam));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    m.positionNode = c.add(acrossView.div(max(sinT, 1e-3)).mul(side).mul(rEff).mul(REACH).mul(deep.mul(aPar.y).mul(thin).greaterThan(0.002).select(1, 0)));
    // (one sheet, as his is: a crest that sheds at all sheds along its whole length, and a gust thickens it by half)
    // (the wisps come and go with the gusts far more than the sheet does: the room's veil is a third as thick at a lull)
    const gustK = wisp ? gustAlong(c0.x, c0.z).mul(0.65).add(0.35) : gustAt(c0.x, c0.z).mul(0.36).add(0.64);
    const strength = varying(aPar.y.sqrt().mul(thin).mul(deep).mul(gustK));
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
    let liftedWisp: any = float(1);
    if (smooth) {
      geo.addEventListener('dispose', () => smooth!.dispose());
      // ... and nothing far over it either. A ribbon that faces a lens low in the lee stands up past the crest
      // behind it, and what it draws there is dust metres over the ground it is above: dark cloud in the sky over
      // every crest. The layer is what lies next to the ground: half a metre deep at the crest, where the sand has
      // only just left, two metres down the lee (a tube's own radius says which), deeper where a billow is.
      const over = p.y.sub(groundAtNode(p.x, p.z));
      // (the sand is thickest at the ground: let go over a third of a metre, not nearly one, which left a line of sky
      // between each crest and its dust, B6)
      liftedWisp = smoothstep(0.0, 0.35, over);
      const deepHere = tubeR.mul(0.7).add(0.25).mul(billow.mul(0.9).add(1).max(0.55));
      lifted = smoothstep(0.02, 0.5, over).mul(float(1).sub(smoothstep(0.45, 1.0, over.div(deepHere))));
      // (and the body of the sheet, the tubes past the first few metres, is under the crest's own height: from low
      // in the lee their tops would stand over the crest line as dark tufts)
      lifted = lifted.mul(mix(float(1), float(1).sub(smoothstep(-0.7, -0.15, p.y.sub(crestY))), body));
    }
    const clear = smoothstep(8, 40, cameraPosition.sub(p).length());
    // Looked at from above, a layer a metre or two thick is thin: the sheet is let go by half, and the fine dust at
    // the crest (a pale line from above, not a glow) nearly all.
    const fromAbove = smoothstep(0.4, 0.85, abs(normalize(cameraPosition.sub(p)).y));
    // The wisps' own pattern: billows streaming off the crest at the 10 m wind's speed (they are in the stream, not in
    // the layer by the ground), and streaks in them, fixed to the ground so the orbit sees them carried.
    // After the room's veilPattern: soft billows, and inside them fine streaks long along the flow and thin across it
    // (a third of a metre deep, a metre or so wide, ten long), riding a little up as they go; thinner with height over
    // the crest (the room: e-folding in a few metres, deeper in a gust). The streaks are left out from far off,
    // where they would be finer than a pixel.
    const runW = al.sub(u.time.mul(u.windMs).mul(0.85));
    const overCrest = p.y.sub(crestY).max(0);
    const billowW = turning(noise.at(ac.div(14), runW.div(24).add(overCrest.div(5.5)), 0.11, 0.53), u.time.mul(0.07));
    // (the streaks are long down the wind and thin across it, and carried with it; they once ran in layers a third of
    // a metre deep, which every ribbon printed alike: from the side those were straight diagonal lines, and from
    // above, with the ribbons side by side, bands like brickwork)
    const streakW = turning(noise.at(ac.div(1.3), runW.div(9), 0.66, 0.79), u.time.mul(0.15));
    const wispFine = float(1).sub(smoothstep(140, 560, reach));
    const puffW = smoothstep(-0.55, 0.45, billowW).mul(mix(float(1), smoothstep(-0.5, 0.5, streakW).mul(0.35).add(0.65), wispFine))
      // (thinning upward over a metre and a half, three in a gust: his sheet hugs the far crest, and with the old
      // three to six metres it stood in the sky over every crest as a tall smoke, B6)
      .mul(overCrest.div(gustAlong(p.x, p.z).mul(1.5).add(1.4)).negate().exp());
    // (one ribbon's share: a lens looking along a lee looks through half a dozen of them, one looking down on it
    // through one or two)
    // (the fine dust at the crest is a plain soft glow: wisps drawn in it stand against the sky as bristles)
    // (and from across the slab the sheet's ribbons, a dozen pixels wide at the least, print as short brown dashes on
    // the lees: most of it is let go there, and the air's plumes carry the dust)
    const sheetAlpha = bell.mul(strength).mul(mix(float(0.55), streaked, body)).mul(lifted)
      .mul(mix(float(1), mix(float(0.12), float(0.55), body), fromAbove)).mul(float(1).sub(smoothstep(500, 1600, reach).mul(0.85)));
    // (from across the slab a ribbon's edges show as angular pale shapes: the wisps give way to the air's plumes,
    // which carry the same dust from there)
    const wispNear = float(1).sub(smoothstep(350, 750, reach));
    // (and from above, where the wisps' ribbons lie side by side and print as stripes, they are mostly let go: the
    // air's plumes are the dust seen from overhead)
    // (and near the lens they thin out, from 70 m in to nothing at 15: up close a wisp's billow, a dozen metres
    // across, filled the lower frame as a brown cloud; and a wisp is a light veil at its thickest, never a body)
    const wispClear = smoothstep(15, 70, cameraPosition.sub(p).length());
    // (looked down on at more than about 20 degrees the ribbons, side by side and each a soft band, printed as a
    // comb of pale lines along every brink, "wood pattern" from above even at a fifth (B6): they are let go wholly
    // by 37 degrees down, and the air's plumes carry the dust seen from above)
    const wispAbove = smoothstep(0.34, 0.6, abs(normalize(cameraPosition.sub(p)).y));
    const wispAlpha = bell.mul(strength).mul(puffW).mul(liftedWisp).mul(wispNear).mul(wispClear).mul(float(1).sub(wispAbove)).mul(1.5).min(0.42);
    const alpha = (wisp ? wispAlpha : sheetAlpha.mul(clear)).mul(u.amount).mul(1.15).min(0.9);
    m.opacityNode = alpha;
    // (thin dust is a little paler than thick, and where a billow is thick its grains shade one another. No paler
    // than this: a pale veil lies over the whole dune field as a wash, which is the sand gone pale.)
    // The first tubes, at the crest, are the fine dust (FINE_DUST), not the sand.
    const sheetColour = mix(
      vec3(...FINE_DUST),
      varying(lit(c)).mul(mix(vec3(...THIN), vec3(1), smoothstep(0.0, 0.25, alpha))).mul(mix(float(1.12), float(0.84), streaked)),
      body,
    );
    // the wisps: fine dust lit forward, paler where thin, a little warmer where a billow is thick
    // (B6: the blown sand is grains first, lit as the sheet's are: with the sun behind the lens the lit sand's own
    // tone, so over lit sand it is barely there and over a lee a light veil; looking toward the sun their shaded
    // sides, the darker, redder tan of his sheet off the far crest (163 108 52). A third is the fine dust's forward
    // glow, paler where thin. As the fine dust alone it read as a grey-brown smoke, paler than nothing it lay on.)
    const wispColour = mix(
      varying(lit(c)).mul(mix(vec3(...THIN), vec3(1), smoothstep(0.0, 0.25, alpha))),
      vec3(...WISP).mul(varying(forward(c))).mul(mix(vec3(1.15, 1.2, 1.3), vec3(1), puffW)),
      0.35,
    );
    m.colorNode = wisp ? wispColour : sheetColour;
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = wisp ? 'veil wisps' : 'veil sheet';
    mesh.frustumCulled = false;
    veil.add(mesh);
    };
    if (withSheet) veilMesh(sheetR, false);
    if (wispR.centre.length) veilMesh(wispR, true);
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

  // ---- the air over the erg ----
  if (n > 0 && smooth && o.ground && withAir) {
    // where: the brinks' own rectangle, a little longer down the wind (the dust is carried past the last dune) and
    // faded to nothing over its last 90 m, with a ragged edge (wider, it lay over the foothills' ravines as smoke)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = o.emitters[i * 4], z = o.emitters[i * 4 + 2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const [wx, wz] = o.windTo;
    const pad = 40, downPad = 70;
    x0 -= pad + Math.max(0, -wx) * downPad; x1 += pad + Math.max(0, wx) * downPad;
    z0 -= pad + Math.max(0, -wz) * downPad; z1 += pad + Math.max(0, wz) * downPad;
    const gmin = o.ground.min, gsize = o.ground.size;
    x0 = Math.max(x0, gmin[0] + 2); z0 = Math.max(z0, gmin[1] + 2);
    x1 = Math.min(x1, gmin[0] + gsize[0] - 2); z1 = Math.min(z1, gmin[1] + gsize[1] - 2);
    const cell = 8;
    const nx = Math.max(2, Math.ceil((x1 - x0) / cell) + 1), nz = Math.max(2, Math.ceil((z1 - z0) / cell) + 1);
    const pos: number[] = [], lay: number[] = [], idx: number[] = [];
    // each sheet stands for the slab of air between its neighbours; its share of the column's dust is that slab's
    const edges = AIR_SHEETS.map((h, i) => (i === 0 ? 0 : (h + AIR_SHEETS[i - 1]) / 2)).concat([AIR_SHEETS[AIR_SHEETS.length - 1] * 1.6]);
    const share = AIR_SHEETS.map((_, i) => Math.exp(-edges[i] / AIR_SCALE) - Math.exp(-edges[i + 1] / AIR_SCALE));
    const shareSum = share.reduce((a, b) => a + b, 0);
    AIR_SHEETS.forEach((h, k) => {
      const base = pos.length / 3;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        pos.push(x0 + ((x1 - x0) * i) / (nx - 1), 0, z0 + ((z1 - z0) * j) / (nz - 1));
        lay.push(h, share[k] / shareSum, k);
      }
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = base + j * nx + i;
        idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
      }
    });
    // The plumes: every brink point sheds a plume down the wind, some 90 m long and widening as it goes, splatted into
    // a field over the rectangle (4 m a texel). Their sources stay where the crests are; the billows run through them.
    const PC = 4, pw = Math.ceil((x1 - x0) / PC) + 1, ph = Math.ceil((z1 - z0) / PC) + 1;
    const field = new Float32Array(pw * ph), cover = new Float32Array(pw * ph);
    for (let e = 0; e < n; e++) {
      const ex = o.emitters[e * 4], ez = o.emitters[e * 4 + 2], ek = o.emitters[e * 4 + 3];
      // (and where the dunes are at all: a wide soft disc round every brink point, for the even haze, which on the
      // foothills beside the erg lay over the ravines as grey sheets)
      const ci = Math.round((ex - x0) / PC), cj = Math.round((ez - z0) / PC), R = 18;
      for (let j = Math.max(0, cj - R); j <= Math.min(ph - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(pw - 1, ci + R); i++) {
        const d2 = ((i - ci) ** 2 + (j - cj) ** 2) / (R * R);
        if (d2 < 1) cover[j * pw + i] += (1 - d2) * (1 - d2);
      }
      for (let a = 0; a <= 90; a += PC) {
        const half = 5 + a * 0.22, fall = Math.exp(-a / 45) * (1 - Math.exp(-(a + 2) / 6));
        for (let c = -half * 1.6; c <= half * 1.6; c += PC) {
          const x = ex + wx * a - wz * c, z = ez + wz * a + wx * c;
          const i = Math.round((x - x0) / PC), j = Math.round((z - z0) / PC);
          if (i < 0 || j < 0 || i >= pw || j >= ph) continue;
          field[j * pw + i] += ek * fall * Math.exp(-((c / half) ** 2)) * (PC * PC) / (half * 6);
        }
      }
    }
    let fmax = 0;
    for (const v of field) fmax = Math.max(fmax, v);
    const plumeData = new Uint16Array(pw * ph * 2);
    // (a soft knee, so a dune field's overlapping plumes do not all sit at the top)
    for (let i = 0; i < field.length; i++) {
      plumeData[i * 2] = THREE.DataUtils.toHalfFloat(1 - Math.exp(-(field[i] / (fmax * 0.25 + 1e-6))));
      plumeData[i * 2 + 1] = THREE.DataUtils.toHalfFloat(Math.min(1, cover[i] / 3));
    }
    const plumeTex = new THREE.DataTexture(plumeData, pw, ph, THREE.RGFormat, THREE.HalfFloatType);
    plumeTex.minFilter = plumeTex.magFilter = THREE.LinearFilter;
    plumeTex.needsUpdate = true;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('airLayer', new THREE.Float32BufferAttribute(lay, 3));
    geo.addEventListener('dispose', () => plumeTex.dispose());
    geo.setIndex(idx);
    geo.addEventListener('dispose', () => smooth!.dispose());
    const aL = attribute('airLayer', 'vec3');
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // draped over the ground at the sheet's height (the ground read smooth in the vertex stage)
    const g0 = positionGeometry;
    // (a lens within 25 m of the ground is folded out in the vertex stage and costs no pixels; from 25 to 50 m the
    // air comes in by degrees, so a lens rising or sinking through that height sees no haze pop in or out)
    const lensH = cameraPosition.y.sub(texture(smooth, groundUv!(cameraPosition.x, cameraPosition.z)).level(0).r);
    const lensUp = step(25, lensH);
    const lensK = varying(smoothstep(25, 50, lensH));
    // Never under the sea: over the cove and the open water a sheet draped on the bed fell down the shore as a wall
    // and stood as a pale panel at the coast, seen from low over the dunes (B6). The floor is the sea's surface
    // there, and over water the air is let go (the dust is the erg's; the sea's haze is the scene's).
    const g0y = texture(smooth, groundUv!(g0.x, g0.z)).level(0).r;
    m.positionNode = mix(vec3(x0, -1e4, z0), vec3(g0.x, g0y.max(0).add(aL.x), g0.z), lensUp);
    const overLand = varying(smoothstep(-1.5, 1.0, g0y));
    const p = positionWorld;
    const al = p.x.mul(u.wind.x).add(p.z.mul(u.wind.y)), ac = p.z.mul(u.wind.x).sub(p.x.mul(u.wind.y));
    // carried at the wind of its height (a log profile over sand, roughness 1 mm: two thirds of the 10 m wind at a
    // metre, all of it at ten)
    const speed = u.windMs.mul(varying(aL.x.max(0.3).div(0.001).log().div(Math.log(10 / 0.001))));
    const run = al.sub(u.time.mul(speed));
    // billows a hundred metres and more down the wind, narrower across it, and streaks in them; each sheet its own
    // slice of the same air (so the layers do not print one pattern twice), all of it thicker in a gust
    const layerK = varying(aL.z);
    const big = turning(noise.at(run.div(110), ac.div(55), 0.29, 0.61), u.time.mul(0.012).add(layerK.mul(0.37)));
    // (streams about 16 m across: at 6 m, from the orbit two kilometres off, they were finer than three pixels and
    // printed as a comb of parallel lines down the wind)
    const streak = turning(noise.at(run.div(120), ac.div(16), 0.41, 0.93), u.time.mul(0.05).add(layerK.mul(0.5)));
    const gust = gustAt(p.x, p.z);
    const plumeTap = texture(plumeTex, vec2(p.x.sub(x0).div(x1 - x0), p.z.sub(z0).div(z1 - z0)));
    const plume = plumeTap.r, dunesHere = smoothstep(0.15, 0.8, plumeTap.g);
    // the plumes are the low air's (the top sheets carry a thinner, wider haze)
    const plumeShare = varying(float(1).sub(smoothstep(4, 16, aL.x)).mul(0.75).add(0.25));
    const billows = smoothstep(-0.45, 0.5, big.mul(1.15).add(streak.mul(STREAM_K)).add(gust.sub(0.5).mul(0.5)));
    const dens = billows.mul(gust.mul(0.5).add(0.5)).mul(mix(dunesHere.mul(0.35), plume.mul(PLUME_K), plumeShare));
    // faded where the ground comes up to the sheet, near the lens, and over the rectangle's last 90 m
    const over = p.y.sub(groundAtNode(p.x, p.z));
    // (the ragged edge never reaches the rectangle's own edge: with the noise at its top a sheet once ran nearly whole
    // to that edge and stopped on a straight line there)
    const edgeIn = min(min(p.x.sub(x0), float(x1).sub(p.x)), min(p.z.sub(z0), float(z1).sub(p.z)));
    const inside = smoothstep(0, 45, edgeIn.add(big.mul(20)).sub(20)).mul(smoothstep(0, 15, edgeIn));
    const nearGround = smoothstep(0.0, aL.x.mul(0.7).add(0.3), over);
    const toEye = cameraPosition.sub(p);
    // Distance haze, not a veil at the lens: the air between the lens and what it looks at builds with the way
    // through it (half by 150 m, nearly whole by 600), so the near sand is clear and the far erg goes to warm haze,
    // as his frame's far dune does. From the orbit everything is far and this is 1.
    const haze = float(1).sub(toEye.length().div(-220).exp());
    // A sheet stands for a slab of air: the way through it is longer the lower the lens looks, capped. Seen nearly
    // edge on it is let go (from the low lens of 25 to 50 m, only past a kilometre), and a sheet standing over the
    // lens' own height is never drawn: there it would be dust laid over the sky, as a band or a panel.
    const slant = abs(normalize(toEye).y);
    const path = float(1).div(max(slant, 0.3));
    const edgeOn = smoothstep(0.012, 0.045, slant);
    const below = smoothstep(0.0, 0.012, toEye.y.div(toEye.length()));
    const tau = dens.mul(varying(aL.y)).mul(AIR_DEPTH).mul(path);
    m.opacityNode = float(1).sub(tau.negate().exp()).mul(inside).mul(nearGround).mul(haze).mul(edgeOn).mul(below)
      .mul(overLand).mul(lensK).mul(u.amount).min(0.6);
    // warm dust lit forward, like the wisps but paler: the sky's own white low down is in it
    m.colorNode = vec3(...AIR).mul(forward(p));
    const air = new THREE.Mesh(geo, m);
    air.name = 'air over the erg';
    air.frustumCulled = false;
    air.renderOrder = 199; // under the veil: the wisps are nearer the eye than most of the air
    veil.add(air);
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
