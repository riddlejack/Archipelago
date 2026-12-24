// Wyoming island, the river's surface as a STILL-WATER STAND-IN with moving ripples (round three, builder W): the
// Snake past his bluff at his minute's flow, 63.3 m3/s at about 1.2 m/s (bend.json `water`), drawn as a material on
// the stand-in's surface so its look can carry over onto the core's flowing river when that lands (CORE-REQUESTS,
// d752083). The surface does not move; its ripples do.
//
// What his frame shows (wyoming-20250808-001, 16:08 on 8 August 2025): a quick, wide river, its surface broken into
// small ripples, darker blue-grey with the sky's light in it, scattered sharp glints of the sun near, a bright field of
// glitter on the far reach toward the sun, no reflection of the clouds as shapes; the water clearer and brownish over
// the bar's shelving edge.
//
// THE RIPPLES. One normal map (512 x 512 over 4 m, baked here at load from a spectrum of integer wave vectors, so it
// tiles; wavelengths 3 cm to 1.3 m; RMS slope 0.10) sampled at three scales and turns (4, 1.53 and 10.7 m), each
// carried down the river by the bake's flow direction (flow.png) at a speed from Manning's depth law (1.2 m/s at the
// mean depth, as d^(2/3)), two half-period phases cross-faded per layer (the flow-map method; Vlachos 2010), the
// layers' phases staggered so the cross-fade never pulses; a 23 m and 61 m noise patching rough and calmer water.
// THE LIGHT. The slope at a pixel is the mipmapped map's mean, and its spread (Toksvig: 1 - the averaged normal's
// length) the slopes the pixel holds: the sun's glitter is the Cox-Munk glint, the share of the pixel's facets that
// tilt the sun into the eye (a Gaussian in slope space round the mean, its width the spread plus the sun's disc), so
// near a ripple face flashes as a point and far the facets average into a band of glitter, with nothing that flickers
// between frames a fraction of a degree apart (no sub-pixel facet is ever drawn alone). The sky by Fresnel (Schlick,
// n 1.33) along the rippled reflection: the clear sky measured on his frame and the clouds' twin layer at half weight,
// so no cloud mirrors as a shape. The body's colour by depth over the modelled bed, the bed (wet cobble) seen through
// the shallows; the sun through the cumulus' shadow map.
// THE EDGE. The water's opacity fades over its last 10 cm of depth, the depth taken per pixel from the 0.5 m bed sheet
// (bilinear), so the waterline is the bed's own smooth contour, not the 1 m mesh's stairs; the surface is laid a hair
// over the ground mesh (never under it) where it runs past the water onto the bank, and is invisible there.
import { BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshBasicNodeMaterial, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Light, Place, PlaceTextures, Lattice } from './creek';
import { TONE, c3, latUv, lightOn, stones } from './creek';
import type { Rect } from './remap';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { abs, attribute, cameraPosition, clamp, dFdx, dFdy, dot, exp, float, fract, length, max, min, mix, normalize, positionLocal, positionWorld, pow, reflect, smoothstep, texture, uniform, vec2, vec3 } = TSL as any;
type N = any;

/** The river's numbers (bend.json water.manning; his frame). */
export const RIVER = {
  /** mean velocity at the mean depth, m/s, and that depth, m (Manning through the modelled sections) */
  speed: 1.2,
  meanDepth: 1.0,
  /** the cross-fade's period, s */
  period: 2.2,
  /** the ripple layers: tile (m), turn (rad), weight on the slope, speed factor on the flow */
  layers: [
    [4.0, 0.0, 1.25, 1.0],
    [1.53, 2.1, 0.8, 1.12],
    [10.7, 4.0, 0.6, 0.92],
  ] as [number, number, number, number][],
  /**
   * The facets finer than the map, as two lobes round the pixel's mean slope (sigma of slope, share): the sun's
   * half-width with the ripples' own sharp faces (the near sparkles), and the capillary roughness a quick river carries
   * (the sheen of glitter toward the sun; a 3 m/s wind's Cox-Munk variance is about 0.018, the river's turbulence adds)
   */
  lobes: [
    [0.018, 0.6],
    [0.15, 0.4],
  ] as [number, number][],
  /** the water body's colour (single-scattering albedo of what comes back up; a clear, faintly silty river) */
  body: [0.056, 0.066, 0.074] as [number, number, number],
  /** attenuation per metre of path (red goes first) */
  kappa: [0.55, 0.32, 0.3] as [number, number, number],
  /** the bed seen through the shallows: wet cobble (creek.ts TONE.wetBed lifted toward the bar's greys) */
  bed: [0.13, 0.12, 0.1] as [number, number, number],
  /** the depth over which the water's opacity fades at its edge, m */
  edge: 0.1,
  /** the clouds' share in the reflection (their twin layer is soft ovals; the clear sky is his frame's) */
  cloudShare: 0.5,
  /** the far bank and its trees as the rippled reflection sees them under `bankRise` (sin of elevation): olive in shade */
  bank: [0.045, 0.05, 0.032] as [number, number, number],
  bankRise: [0.02, 0.12] as [number, number],
};

let rippleCache: DataTexture | null = null;
/**
 * The ripple normal map, 512 x 512 over one 4 m tile: the sum of waves with integer wave vectors on the tile (so it
 * tiles exactly), wavelengths from 3.1 cm (four texels) to 1.33 m, slope per wave falling as k^-0.3, directions all
 * round with a little more along the map's x, random phases; scaled to an RMS slope of 0.10. RGBA8: the unit normal
 * (x, y, z) * 0.5 + 0.5, mipmapped (the averaged normals' length is the spread the shader reads).
 */
export function rippleMap(): DataTexture {
  if (rippleCache) return rippleCache;
  const Nn = 512;
  let seed = 977;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const cosT = new Float32Array(Nn);
  const sinT = new Float32Array(Nn);
  for (let i = 0; i < Nn; i++) {
    cosT[i] = Math.cos((2 * Math.PI * i) / Nn);
    sinT[i] = Math.sin((2 * Math.PI * i) / Nn);
  }
  const sx = new Float32Array(Nn * Nn);
  const sy = new Float32Array(Nn * Nn);
  const waves: [number, number, number, number][] = [];
  const used = new Set<string>();
  while (waves.length < 140) {
    const m = 3 * Math.pow(128 / 3, rnd());
    const th = rnd() * Math.PI * 2;
    const mx = Math.round(m * Math.cos(th));
    const my = Math.round(m * Math.sin(th));
    const key = `${mx},${my}`;
    if ((mx === 0 && my === 0) || used.has(key) || Math.hypot(mx, my) > 128) continue;
    used.add(key);
    const k = Math.hypot(mx, my);
    const along = 0.85 + 0.15 * (mx / k) ** 2;
    // slope amplitude of this wave (before the overall scale), and its phase
    waves.push([mx, my, along * Math.pow(k, -0.3) * (0.6 + 0.8 * rnd()), rnd() * Nn]);
  }
  const ca = new Float32Array(Nn);
  const sa = new Float32Array(Nn);
  for (const [mx, my, a, ph] of waves) {
    const k = Math.hypot(mx, my);
    const ax = (a * mx) / k;
    const ay = (a * my) / k;
    // h = sin(2 pi (mx i + my j + ph) / N); its slope along x is cos(...) * mx-share (amplitudes are slopes already)
    for (let i = 0; i < Nn; i++) {
      const q = (((mx * i) % Nn) + Nn) % Nn;
      ca[i] = cosT[q];
      sa[i] = sinT[q];
    }
    for (let j = 0; j < Nn; j++) {
      const q = ((((my * j + Math.round(ph)) % Nn) + Nn) % Nn) | 0;
      const cb = cosT[q];
      const sb = sinT[q];
      const row = j * Nn;
      for (let i = 0; i < Nn; i++) {
        const c = ca[i] * cb - sa[i] * sb;
        sx[row + i] += ax * c;
        sy[row + i] += ay * c;
      }
    }
  }
  let ss = 0;
  for (let k = 0; k < Nn * Nn; k++) ss += sx[k] * sx[k] + sy[k] * sy[k];
  const scale = 0.1 / Math.sqrt(ss / (Nn * Nn));
  const px = new Uint8Array(Nn * Nn * 4);
  for (let k = 0; k < Nn * Nn; k++) {
    const x = -sx[k] * scale;
    const y = -sy[k] * scale;
    const l = 1 / Math.sqrt(x * x + y * y + 1);
    px[k * 4] = Math.round((x * l * 0.5 + 0.5) * 255);
    px[k * 4 + 1] = Math.round((y * l * 0.5 + 0.5) * 255);
    px[k * 4 + 2] = Math.round((l * 0.5 + 0.5) * 255);
    px[k * 4 + 3] = 255;
  }
  const t = new DataTexture(px, Nn, Nn, RGBAFormat, UnsignedByteType);
  t.name = 'wyoming river ripples';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 16;
  t.needsUpdate = true;
  rippleCache = t;
  return t;
}

/** flow.png (bend.json sheets.flow) as a texture: rg the downstream direction (east, north), b the depth over 4 m. */
export async function loadFlow(url: string): Promise<{ tex: DataTexture; width: number; height: number }> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  g.drawImage(bmp, 0, 0);
  const px = new Uint8Array(g.getImageData(0, 0, bmp.width, bmp.height).data);
  const t = new DataTexture(px, bmp.width, bmp.height, RGBAFormat, UnsignedByteType);
  t.name = 'wyoming river flow';
  t.colorSpace = NoColorSpace;
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  const out = { tex: t, width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

/**
 * The river's surface over the water's domain inside the cut (surface0.bin over channel-bed.bin at 1 m). Each wet node
 * at the water's level; past the water the level is carried on (up to 12 nodes, from nodes whose water stands over
 * their ground) until the bank stands over it, and there the surface is laid 3 cm over the ground mesh (`ground`, the
 * slab's own 1 m mesh) so the bank never cuts it: the edge is the opacity's, from `wlevel` (the level carried) against
 * the 0.5 m bed per pixel.
 */
export function riverMesh(p: Place, rect: Rect, e0: number, n0: number, ground: (e: number, n: number) => number): BufferGeometry | null {
  const s = p.surface;
  const W = s.width;
  const H = s.height;
  const lvl = new Float32Array(W * H).fill(NaN);
  for (let k = 0; k < W * H; k++) if (s.data[k] - p.channel.data[k] > 0.015) lvl[k] = s.data[k];
  for (let pass = 0; pass < 12; pass++) {
    const next = lvl.slice();
    let grew = 0;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (!Number.isNaN(lvl[k])) continue;
        let best = NaN;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const jj = j + dj;
            const ii = i + di;
            if (jj < 0 || jj >= H || ii < 0 || ii >= W) continue;
            const kk = jj * W + ii;
            const v = lvl[kk];
            if (!Number.isNaN(v) && v > p.channel.data[kk] + 0.002 && !(v <= best)) best = v;
          }
        if (!Number.isNaN(best)) {
          next[k] = best;
          grew++;
        }
      }
    lvl.set(next);
    if (!grew) break;
  }
  // one more ring past the last grown node, carrying its level, so every edge triangle reaches onto the bank
  {
    const next = lvl.slice();
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (!Number.isNaN(lvl[k])) continue;
        let best = NaN;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const jj = j + dj;
            const ii = i + di;
            if (jj < 0 || jj >= H || ii < 0 || ii >= W) continue;
            const v = lvl[jj * W + ii];
            if (!Number.isNaN(v) && !(v <= best)) best = v;
          }
        if (!Number.isNaN(best)) next[k] = best;
      }
    lvl.set(next);
  }
  const pos: number[] = [];
  const level: number[] = [];
  const map = new Int32Array(W * H).fill(-1);
  const inside = (e: number, n: number): boolean => e >= rect.west && e <= rect.east && n >= rect.south && n <= rect.north;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const e = s.rect.west + j * s.cell;
      const n = s.rect.south + i * s.cell;
      if (Number.isNaN(lvl[k]) || !inside(e, n)) continue;
      map[k] = pos.length / 3;
      pos.push(n - n0, Math.max(lvl[k], ground(e, n) + 0.03), e - e0);
      level.push(lvl[k]);
    }
  const ix: number[] = [];
  for (let j = 0; j < H - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const a = map[j * W + i];
      const b = map[j * W + i + 1];
      const c = map[(j + 1) * W + i];
      const d = map[(j + 1) * W + i + 1];
      if (a >= 0 && c >= 0 && b >= 0) ix.push(a, c, b);
      if (b >= 0 && c >= 0 && d >= 0) ix.push(b, c, d);
    }
  if (!ix.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('wlevel', new BufferAttribute(new Float32Array(level), 1));
  g.setIndex(new BufferAttribute(new Uint32Array(ix), 1));
  return g;
}

export interface RiverOpts {
  L: Light;
  /** the clear sky (real-space unit direction) and the clouds' layer over it (premultiplied rgb, cover) */
  clear: (dir: N) => N;
  layer: ((dir: N) => N) | null;
  noise: Texture;
  T: PlaceTextures;
  lat: Lattice;
  flow: { tex: Texture; width: number; height: number; west: number; south: number; cell: number };
  e0: number;
  n0: number;
}

/** The river's material (see the head of this file). `time` is set each frame (seconds). */
export function riverMaterial(o: RiverOpts): { material: MeshBasicNodeMaterial; time: { value: number } } {
  const { L, T, lat, e0, n0 } = o;
  const U = L.U;
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming bend water (still stand-in, moving ripples)';
  const time = uniform(0);
  // real space: east, north, up; the slab's local (x north - n0, z east - e0) for the ripples' coordinates
  const P = vec3(positionWorld.z.add(e0), positionWorld.x.add(n0), positionWorld.y);
  const loc = vec2(positionWorld.z, positionWorld.x);
  const wl = attribute('wlevel', 'float');
  const bedH = texture(T.bed, latUv(P.xy, lat)).r.add(T.bedMin);
  const d = wl.sub(bedH).toVar('wyRiverDepth');
  // the flow: downstream direction (east, north) and speed by depth (Manning: v ~ d^(2/3))
  const f = o.flow;
  const fuv = vec2(P.y.sub(f.south).div(f.cell).add(0.5).div(f.width), P.x.sub(f.west).div(f.cell).add(0.5).div(f.height));
  const fl = texture(f.tex, fuv);
  const dirRaw = fl.rg.mul(2).sub(1);
  const dir = dirRaw.div(max(length(dirRaw), 0.2));
  const speed = float(RIVER.speed).mul(pow(clamp(d.div(RIVER.meanDepth), 0.05, 2.5), 2 / 3)).toVar('wyRiverSpeed');
  const vel = dir.mul(speed);
  // rough and calmer patches (cat's paws), carried with the flow
  const n1 = texture(o.noise, loc.sub(vel.mul(time.mul(0.35))).div(23).add(vec2(0.31, 0.77))).r;
  const n2 = texture(o.noise, loc.div(61).add(vec2(0.63, 0.19))).g;
  const rough = float(0.55).add(n1.mul(0.6)).add(n2.mul(0.35)).toVar('wyRiverRough');
  const rip = rippleMap();
  let slope: N = vec2(0, 0);
  let spread: N = float(0);
  RIVER.layers.forEach(([tile, turn, w, sf], li) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const stag = li / RIVER.layers.length;
    const ph1 = fract(time.div(RIVER.period).add(stag));
    const ph2 = fract(ph1.add(0.5));
    const wt = abs(ph1.mul(2).sub(1));
    const one = (ph: N): N => {
      const q = loc.sub(vel.mul(sf).mul(ph.sub(0.5).mul(RIVER.period)));
      const uv = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).div(tile);
      return texture(rip, uv).rgb.mul(2).sub(1);
    };
    const a = one(ph1);
    const b = one(ph2);
    const nrm = mix(a, b, wt);
    const len = max(length(nrm), 0.3);
    const sl0 = nrm.xy.div(max(nrm.z, 0.3));
    // back to the world's frame (the layer's turn undone)
    const sl = vec2(sl0.x.mul(c).add(sl0.y.mul(s)), sl0.y.mul(c).sub(sl0.x.mul(s)));
    const v = max(float(1).sub(len).div(len).sub(0.002), 0);
    slope = slope.add(sl.mul(w));
    spread = spread.add(v.mul(w * w));
  });
  // shallower water over the bar's edge ripples less (its waves break into the cobbles' own riffle, finer than the map)
  const calm = smoothstep(0.02, 0.35, d);
  slope = slope.mul(rough).mul(calm.mul(0.7).add(0.3)).toVar('wyRiverSlope');
  const sig2 = spread.mul(rough.mul(rough)).toVar('wyRiverSig2');
  // (slope here is the normal's gradient, n.xy / n.z: the facet's normal is (slope, 1))
  const nR = normalize(vec3(slope.x, slope.y, 1));
  const camReal = vec3(cameraPosition.z.add(e0), cameraPosition.x.add(n0), cameraPosition.y);
  const V = normalize(camReal.sub(P));
  const nv = max(dot(nR, V), 0.03);
  const fres = float(0.02).add(pow(float(1).sub(nv), 5).mul(0.98));
  // the sky along the rippled reflection (never under the horizon: a ray turned down meets the water's own far side)
  const r0 = reflect(V.negate(), nR);
  const r = normalize(vec3(r0.x, r0.y, max(r0.z, 0.03)));
  let refl: N = o.clear(r);
  if (o.layer) {
    const l = o.layer(r);
    refl = refl.mul(float(1).sub(l.a.mul(RIVER.cloudShare))).add(l.rgb.mul(RIVER.cloudShare));
  }
  // the light on and in the water: the hemisphere and the sun (through the clouds' shadow), as the ground takes it
  const deck = L.air.deck(P);
  const sunA = deck.a;
  const lit = U.sunE.mul(max(U.sun.z, 0).mul(sunA)).add(U.skyE.mul(L.air.fill)).add(deck.rgb).mul(1 / Math.PI);
  // a ray turned low meets the banks and their trees before the sky
  refl = mix(vec3(RIVER.bank[0], RIVER.bank[1], RIVER.bank[2]).mul(lit), refl, smoothstep(RIVER.bankRise[0], RIVER.bankRise[1], r.z));
  const pathK = float(1).add(float(1).div(max(V.z, 0.08)).mul(0.75));
  const kap = vec3(RIVER.kappa[0], RIVER.kappa[1], RIVER.kappa[2]);
  const trans = exp(kap.mul(d.mul(pathK)).negate());
  const body = vec3(RIVER.body[0], RIVER.body[1], RIVER.body[2]);
  const bedC = vec3(RIVER.bed[0], RIVER.bed[1], RIVER.bed[2]).mul(float(0.85).add(texture(o.noise, loc.div(1.9)).r.mul(0.3)));
  const under = mix(body, bedC, trans).mul(lit);
  // the sun's glint: the share of the pixel's facets that tilt the sun into the eye (Cox-Munk), round its mean slope
  const Ls = normalize(U.sun);
  const Hh = normalize(V.add(Ls));
  const sReq = Hh.xy.div(max(Hh.z, 0.05));
  const ds = sReq.sub(slope);
  const dd = dot(ds, ds);
  let pdf: N = float(0);
  for (const [sg, share] of RIVER.lobes) {
    const v2 = sig2.add(sg * sg);
    pdf = pdf.add(exp(dd.div(v2.mul(2)).negate()).div(v2.mul(2 * Math.PI)).mul(share));
  }
  const hz = max(Hh.z, 0.05);
  const fh = float(0.02).add(pow(float(1).sub(max(dot(V, Hh), 0)), 5).mul(0.98));
  const glint = min(pdf.mul(fh).div(max(V.z, 0.03).mul(4).mul(hz.mul(hz).mul(hz).mul(hz))), 40).mul(sunA).mul(step01(Ls.z));
  const col = under.mul(float(1).sub(fres)).add(refl.mul(fres)).add(U.sunE.mul(glint));
  m.colorNode = col;
  // the edge: the opacity's, over the last RIVER.edge of depth
  m.opacityNode = smoothstep(0, RIVER.edge, d);
  m.transparent = true;
  m.depthWrite = true;
  return { material: m, time };
}

/** 1 where the sun is up, fading over its first degree. */
const step01 = (z: N): N => smoothstep(0, 0.017, z);

/**
 * THE BAR (round three, builder W): river cobble and gravel over the bake's gravel mask, laid over the ground's colour
 * (`base`, already lit). The ground material's bar was flat pale paint whose shading took the 0.5 m bed's slope: the
 * survey's small risers along the bar (the hydro-flattened water's old edges) lit as two hard brown stripes at his
 * pose. Here the bar is lit by the bed's slope over 3 m (the bar's own lie, no riser), its colour his bar's mixed greys
 * and tans mottled at 0.35, 0.9, 2.7 and 7 m (each scale fading as its texels pass under a pixel, from the noise's mips) with
 * the cobbles themselves (creek.ts stones: four sizes, lumpy, sheared lattices) wherever a pixel is under 12 cm.
 */
export function barOver(base: N, o: { L: Light; T: PlaceTextures; lat: Lattice; noise: Texture; e0: number; n0: number }): N {
  const { L, T, lat } = o;
  const P = vec3(positionLocal.z.add(o.e0), positionLocal.x.add(o.n0), positionLocal.y);
  const p = P.xy;
  const uv = latUv(p, lat);
  const gravel = texture(T.a, uv).b;
  const n0t = texture(o.noise, p.div(3.1).add(vec2(0.53, 0.29)));
  const bar = smoothstep(0.25, 0.75, gravel.add(n0t.r.sub(0.5).mul(0.25)));
  const du = 6 / lat.width;
  const dv = 6 / lat.height;
  const sx = texture(T.bed, uv.add(vec2(0, dv))).r.sub(texture(T.bed, uv.sub(vec2(0, dv))).r).div(6);
  const sy = texture(T.bed, uv.add(vec2(du, 0))).r.sub(texture(T.bed, uv.sub(vec2(du, 0))).r).div(6);
  const fw = max(length(dFdx(p)), length(dFdy(p)));
  const m1 = texture(o.noise, p.div(0.9).add(vec2(0.17, 0.41)));
  const m2 = texture(o.noise, p.div(2.7).add(vec2(0.71, 0.05)));
  const m3 = texture(o.noise, p.div(7.3).add(vec2(0.29, 0.83)));
  const grey = c3(TONE.cobble[0]);
  const tan = c3(TONE.cobble[1]).mul(1.08);
  const m0 = texture(o.noise, p.div(0.35).add(vec2(0.47, 0.23)));
  const mott = float(0.5).add(m0.r.mul(0.36)).add(m1.r.mul(0.4)).add(m2.g.mul(0.2)).add(m3.r.mul(0.1));
  const barBase = mix(grey, tan, smoothstep(0.3, 0.75, m2.r.mul(0.6).add(m3.g.mul(0.4)))).mul(mott);
  const stony = stones(o.noise, p, fw, mix(c3(TONE.sand), barBase, 0.6), [float(0.85), float(0.8), float(0.6), float(0.22)]);
  const col = mix(barBase, stony, float(1).sub(smoothstep(0.02, 0.12, fw)));
  const nReal = normalize(vec3(sx.negate(), sy.negate(), 1));
  return mix(base, col.mul(lightOn(L, P, nReal, float(1))), bar);
}
