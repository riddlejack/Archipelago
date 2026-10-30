// Wyoming island, the river bend's gravel bar (round three, builder W2): river cobble and gravel grown from the bar's
// lie and its height over the water, and the drift wood his frame shows on it.
//
// What his frame shows (wyoming-20250808-001, 16:08, the bar 60 to 150 m from his eye, a device pixel there 3 cm
// across and 20 to 25 cm along the sight line): rounded stones of mixed greys and tans with a few rust, near-black and
// white ones, each with its own small shadow (he faces a little toward the afternoon sun, so their shaded sides and
// shadows face him), packed close; a darker damp band a metre or two wide at the waterline; the stones finer and the
// bar paler and drier up its slope, a sandy strip along its top with sparse grass, bleached drift logs lying along it,
// then the meadow. Brightness over the near bar, p10 to p90 of luminance: 127 to 187 (median 160).
//
// THE STONES. No picture and no tile: each stone is a cell of a jittered lattice (creek.ts `hash`), an ellipse of its
// own size, axis and turn, a flattened dome (its height half its radius) whose slope is given to the light, with the
// shadow it casts toward the anti-sun laid on what lies under it (the sun is the engine's, by uniform). Five lattices
// at three sizes (pebbles 2 to 7 cm, cobbles 6 to 19 cm, large cobbles 15 to 35 cm), each turned and offset its own
// way, the larger drawn over the smaller, over a sand-and-granule matrix. Their shares by the height over the water
// (bar.png, pipeline/wyoming_bend.py `bar`: the rendered river's own level carried out over the bar) and two noises:
// coarse and large near the water, finer, sparser and paler up the bar, the sand at the top; wet and dark within
// about 15 cm of the water, damp to about 45 cm.
// THE PIXEL. A pixel on the bar seen low is a long thin footprint (3 x 25 cm at his pose). Four taps are taken along
// its long axis (dFdx and dFdy of the ground point, measured before the branch), each a footprint a quarter as long,
// and each lattice fades to its own mean as a tap's footprint passes about half its stones' size; so the stones
// across the sight line are seen one by one, those along it are averaged as a camera would, and nothing flickers
// between frames a fraction of a degree apart. Past the coarse cobbles' fade the whole is the zone's mean, lit flat.
// THE COST. Only where the bar is (its weight over 0.002) and near enough for a stone to show (a tap's footprint
// under 20 cm); elsewhere the ground's own colour passes through untouched. Inputs are set down before the branch
// (the black-pixel rule, ISLANDS 9, and sand-to-sea's tapWhere rule); no texture is read inside it.
// THE DRIFT WOOD (bend.json bar.drift): the pieces his frame shows, back-projected onto the bar through his pose, as
// tapered, slightly bent bleached logs with a few stubs, MODELLED; the drift pile at the bar's upstream tip as a few
// crossed pieces round its middle.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, LinearFilter, Mesh, MeshBasicNodeMaterial, NoColorSpace, RedFormat, UnsignedByteType, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { BAR, COBBLE, LARGE, PEBBLE, type Lat } from './bar-lattice';
import { c3, hash, latUv, lightOn, loadMask, type Lattice, type Light, type PlaceTextures } from './creek';

export { BAR, COBBLE, LARGE, PEBBLE, type Lat };

/* eslint-disable @typescript-eslint/no-explicit-any */
const { Fn, If, attribute, clamp, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, normalize, positionLocal, property, smoothstep, sqrt, step, texture, vec2, vec3, vec4 } = TSL as any;
type N = any;

/** bar.png (the height over the water on the bar, 1 cm a level, 255 off the bar) as a filtered texture. */
export async function loadBarSheet(url: string, lat: Lattice): Promise<DataTexture> {
  const d = await loadMask(url, lat.width * lat.height);
  const t = new DataTexture(d, lat.width, lat.height, RedFormat, UnsignedByteType);
  t.name = 'wyoming bend bar';
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/**
 * THE SHORE (Jack, October 29: the gravel had odd gaps). bar.png has the height over the water only round
 * the bar's mapped gravel (the mask grown by 6 m, pipeline/wyoming_bend.py `bar`), and the material lays its gravel to
 * the waterline only there: elsewhere the meadow ran into the river, and where a patch's grown zone ended the gravel
 * stopped on the straight edges of the growing. Here the same height, the rendered river's own level carried out
 * from its nearest wet node (the bake's rule), is worked out for every lattice cell within SHORE_REACH of the water,
 * so every bank has its stony margin, wide on a gentle bank and a hand's width under a cut bank.
 * `bed` the lattice's ground; `surface`, `channel` the river's 1 m sheets (wet where surface is 1.5 cm over channel).
 * Returns the height over the water (m) per lattice cell, NaN farther from the water than SHORE_REACH; under the
 * water, 0 within SHORE_UNDER of its edge.
 */
export const SHORE_REACH = 10, SHORE_UNDER = 2;
export function shoreHand(bed: { data: Float32Array }, surface: { data: Float32Array; width: number; height: number; rect: { west: number; south: number }; cell: number }, channel: { data: Float32Array }, lat: Lattice): Float32Array {
  const W = surface.width, Hh = surface.height, S = surface.data, C = channel.data, n = W * Hh;
  const wet = new Uint8Array(n);
  for (let k = 0; k < n; k++) wet[k] = S[k] - C[k] > 0.015 ? 1 : 0;
  // breadth first from the wet nodes on the shore, carrying each one's level out over the dry (8 neighbours), and
  // from the dry ones on the shore SHORE_UNDER steps in under the water
  const level = new Float32Array(n).fill(NaN), step = new Uint8Array(n).fill(255);
  let q: number[] = [];
  const nb = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
  for (let j = 1; j < Hh - 1; j++) for (let i = 1; i < W - 1; i++) {
    const k = j * W + i;
    let edge = false;
    for (const d of nb) if (wet[k + d] !== wet[k]) { edge = true; break; }
    if (!edge) continue;
    if (wet[k]) { level[k] = S[k]; step[k] = 0; q.push(k); }
  }
  const under = new Uint8Array(n);
  for (let s = 1; s <= SHORE_REACH && q.length; s++) {
    const next: number[] = [];
    for (const k of q) {
      const i = k % W, j = (k - i) / W;
      if (i < 1 || j < 1 || i > W - 2 || j > Hh - 2) continue;
      for (const d of nb) {
        const m = k + d;
        if (step[m] !== 255) continue;
        if (wet[m]) { if (s <= SHORE_UNDER) { under[m] = 1; step[m] = s; level[m] = level[k]; next.push(m); } continue; }
        step[m] = s; level[m] = level[k]; next.push(m);
      }
    }
    q = next;
  }
  const out = new Float32Array(lat.width * lat.height).fill(NaN);
  const r = surface.rect, c = surface.cell, cl = (lat.rect_en.north - lat.rect_en.south) / (lat.width - 1);
  for (let j = 0; j < lat.height; j++) {
    const fj = Math.round((lat.rect_en.west + j * cl - r.west) / c);
    if (fj < 0 || fj >= Hh) continue;
    for (let i = 0; i < lat.width; i++) {
      const fi = Math.round((lat.rect_en.south + i * cl - r.south) / c);
      if (fi < 0 || fi >= W) continue;
      const k = fj * W + fi;
      if (step[k] === 255) continue;
      if (wet[k] && !under[k] && step[k] !== 0) continue;
      out[j * lat.width + i] = wet[k] ? 0 : Math.max(0, bed.data[j * lat.width + i] - level[k]);
    }
  }
  return out;
}

/** Lambert as creek.ts lightOn, with the deck's light read once per pixel outside, and an occlusion on the sky's part. */
export const shade = (L: Light, deck: N, nReal: N, lit: N, ao: N): N => {
  const { U, air } = L;
  const nl = max(dot(nReal, U.sun), 0);
  const lean = normalize(vec3(U.sun.xy.mul(-0.45), 1));
  const hemi = mix(U.groundE, U.skyE, dot(nReal, lean).mul(0.5).add(0.5));
  return U.sunE
    .mul(nl.mul(lit).mul(deck.a))
    .add(hemi.mul(air.fill).add(deck.rgb.mul(nReal.z.mul(0.5).add(0.5))).mul(ao))
    .mul(1 / Math.PI);
};

/**
 * The stones of one lattice at q (metres east, north from the bar's middle), drawn over what lies under them (col,
 * slope, lit, ao), each stone where its cell's draw is under `share`; `fw` a tap's footprint (m), `sh` the shadow's
 * offset on the ground per metre of height (east, north), `dry` how far up the bar (0 at the water, 1 at its top).
 * `graze` (GRAZE below): the eye's way on the ground (unit, toward it), how much of a dome's far side it no longer sees,
 * and how much of a shadow cast away from it the stone hides.
 */
function layer(q: N, o: Lat, share: N, fw: N, sh: N, dry: N, under: { col: N; slope: N; lit: N; ao: N }, mark?: N, graze?: { v: N; k: N; hide: N; px: N; solid?: [number, number] }): { col: N; slope: N; lit: N; ao: N } {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const rot = (v: N): N => vec2(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)));
  const back = (v: N): N => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)));
  const g = rot(q).add(vec2(o.off[0], o.off[1])).div(o.cell);
  const id = floor(g);
  const h1 = hash(id, o.seed, o.seed * 1.7);
  const h2 = hash(id, o.seed + 37.2, o.seed + 91.7);
  const h3 = hash(id, o.seed + 11.3, o.seed + 5.9);
  // the stone: a radius (cell units) skewed toward the small, an axis ratio 0.6 to 1, a turn, its centre jittered so
  // it stays inside its cell
  const r = mix(float(o.r[0]), float(o.r[1]), h2.x.mul(h2.x));
  const asp = float(0.6).add(h2.y.mul(0.4));
  const centre = h1.sub(0.5).mul(float(1).sub(r.mul(2.05))).add(0.5);
  const ang = h3.x.mul(6.2832);
  const ax = vec2(ang.cos(), ang.sin());
  const ell = (d: N): N => vec2(dot(d, ax), d.x.mul(ax.y).sub(d.y.mul(ax.x)).div(asp));
  const d = fract(g).sub(centre);
  const e = ell(d);
  const t = length(e).div(r);
  const there = step(h1.y, share);
  // the edge no sharper than a tap's footprint
  const aa = clamp(fw.div(max(r.mul(o.cell), 1e-4)).mul(0.5), 0.04, 0.6);
  const mk = float(1).sub(smoothstep(float(1).sub(aa), float(1).add(aa), t)).mul(there);
  // the dome: height 0.5 of the radius, its slope by the cap's (t / sqrt(1 - t^2)), held under 1.4; falling away from
  // the middle (the height's slope points in: until October 29 it pointed out, and every stone was lit as a dimple,
  // bright on the side away from the sun, dark toward it, under its own shadow cast the right way: Jack found the shading did not always fit the light)
  const tt = min(t, 0.93);
  const k = tt.div(sqrt(float(1).sub(tt.mul(tt)))).mul(0.5);
  const grad = vec2(e.x, e.y.div(asp));
  const gw = vec2(grad.x.mul(ax.x).sub(grad.y.mul(ax.y)), grad.x.mul(ax.y).add(grad.y.mul(ax.x)));
  const dir = gw.div(max(length(gw), 1e-5));
  const slope0 = back(dir).mul(min(k, 1.4)).negate();
  // (GRAZE: seen low, a dome's far slope is behind its crown; what shows there is the crown, lit as the top. Not where
  // the stone stands up as itself, cobbles.ts: there its own shape hides what it hides, its shadow among it)
  const gz = graze ? (graze.solid ? float(1).sub(smoothstep(graze.solid[0], graze.solid[1], r.mul(o.cell * 1.05).mul(graze.px))) : float(1)) : float(0);
  const slope = graze ? slope0.sub(graze.v.mul(max(dot(slope0, graze.v), 0).mul(graze.k).mul(gz))) : slope0;
  // the shadow it casts: the stone's ellipse moved toward the anti-sun by its height (0.5 r) times the sun's run
  const hm = r.mul(o.cell).mul(0.5);
  const shL = rot(sh).mul(hm).div(o.cell);
  const ts = length(ell(d.sub(shL))).div(r.mul(0.92));
  // (the shadow and the foot reach past the stone and its cell holds only its own stone: both fade over the cell's
  // last tenth, so no shadow is cut on a straight line; the other lattices' stones fill the gap)
  const fc = fract(g);
  const inCell = smoothstep(0.0, 0.1, min(min(fc.x, fc.y), min(float(1).sub(fc.x), float(1).sub(fc.y))));
  const shadow = float(1).sub(smoothstep(float(0.9).sub(aa), float(1).add(aa), ts)).mul(there).mul(float(1).sub(mk)).mul(inCell).mul(graze ? float(1).sub(graze.hide.mul(gz)) : 1);
  // the contact: the ground darkens toward a stone's foot (the sky's light occluded)
  const foot = float(1).sub(smoothstep(1.0, 1.45, t)).mul(there).mul(float(1).sub(mk)).mul(inCell);
  // its kind and brightness; wetter and darker low on the bar is the caller's
  const u = h3.y;
  const K = BAR.kinds.map((k3) => c3(k3));
  let kind: N = K[0];
  for (let i = 0; i < BAR.steps.length; i++) kind = mix(kind, K[i + 1], step(BAR.steps[i], u));
  // (up the bar the stones bleach and pale: the dry tops)
  const tone = float(0.7).add(h2.y.mul(0.3)).add(h1.x.mul(0.3)).mul(float(1).add(dry.mul(0.12)));
  // the rim of each stone a little darker (its sides turn from the sky), its crown a little lighter
  const crown = float(1.05).sub(tt.mul(tt).mul(0.2));
  const stoneCol = mark ?? kind.mul(tone).mul(crown);
  return {
    col: mix(under.col, stoneCol, mk),
    slope: mix(under.slope, slope, mk),
    lit: mix(under.lit.mul(float(1).sub(shadow)), float(1), mk),
    ao: mix(under.ao.mul(float(1).sub(foot.mul(0.6))), float(0.9).add(float(1).sub(tt).mul(0.1)), mk),
  };
}

/** The expected albedo of a lattice's stones (their kinds' mean, times their tone's). */
const KIND_MEAN = ((): [number, number, number] => {
  const w = [BAR.steps[0], ...BAR.steps.slice(1).map((s, i) => s - BAR.steps[i]), 1 - BAR.steps[BAR.steps.length - 1]];
  const m: [number, number, number] = [0, 0, 0];
  BAR.kinds.forEach((k, i) => {
    for (let c = 0; c < 3; c++) m[c] += k[c] * w[i] * 1.0;
  });
  return m;
})();

/**
 * The zone's mean albedo at a height over the water (wobbled as the stones' own): the stones' kinds' mean over the
 * matrix by the share they cover, wet and damp low, times `BAR.flat` (the light the domes and their shadows take
 * from a level face, set so a dolly from 1 m to 500 m keeps the bar's median: see the log).
 */
function zoneMean(h: N): N {
  const dry = smoothstep(0.55, 1.2, h);
  const wet = float(1).sub(smoothstep(0.0, BAR.wetTo, h));
  const damp = float(1).sub(smoothstep(BAR.wetTo, BAR.dampTo, h));
  const cover = mix(float(BAR.cover[0]), float(BAR.cover[1]), dry);
  const stone = c3(KIND_MEAN).mul(float(1).add(dry.mul(0.12)));
  const matrix = mix(c3(BAR.matrix), c3(BAR.matrixDry), dry);
  return mix(matrix, stone, cover).mul(BAR.gain * BAR.flat).mul(mix(float(1), mix(float(BAR.damp), float(BAR.wet), wet), damp));
}

export interface BarOpts {
  L: Light;
  T: PlaceTextures;
  lat: Lattice;
  noise: Texture;
  /** bar.png as a texture (loadBarSheet) */
  hand: Texture;
  e0: number;
  n0: number;
  /** the bar's middle (east, north), the stones' origin (keeps the lattices' numbers small) */
  centre: [number, number];
  /** for the checks: the far mean everywhere (no stone drawn), to set `BAR.flat` against the stones' own average */
  flatOnly?: boolean;
  /** for the checks (?stones3d=check): the cobbles and large cobbles painted green, under cobbles.ts's stones */
  mark?: boolean;
  /** false: the stones painted as seen from overhead whatever the eye's height (GRAZE; before October 30) */
  graze?: boolean;
  /** the stones cobbles.ts stands up: their relief's sizes on screen (device px of radius, none and whole), the
   *  pebbles' at `peb` times those; GRAZE leaves those stones to their own shape */
  solid?: { px: [number, number]; peb: number };
}

/**
 * The bar laid over the ground's colour (`base`, already lit): the gravel mask's weight decides where; elsewhere and
 * past the stones' reach `base` passes through. Lit by the bed's slope over 3 m (the bar's own lie, as river.ts
 * barOver: the survey's small risers along the bar lit as stripes at 0.5 m) with each stone's slope over it.
 */
export function barCobbles(base: N, o: BarOpts): N {
  const { L, T, lat } = o;
  const P = vec3(positionLocal.z.add(o.e0), positionLocal.x.add(o.n0), positionLocal.y);
  const p = P.xy;
  const uv = latUv(p, lat);
  // ---- set down before the branch: the weights, the reach, the noises, the deck's light
  const gravel = texture(T.a, uv).b;
  const n0t = texture(o.noise, p.div(3.1).add(vec2(0.53, 0.29)));
  const bar = smoothstep(0.25, 0.75, gravel.add(n0t.r.sub(0.5).mul(0.25)));
  const handRaw = texture(o.hand, uv).r.mul(2.55);
  // the shore's own cells (bend.ts marks them 0 in the second sheet's alpha): drawn with two taps, not four
  const shoreW = float(1).sub(texture(T.b, uv).a);
  const m2 = texture(o.noise, p.div(2.7).add(vec2(0.71, 0.05)));
  const m3 = texture(o.noise, p.div(7.3).add(vec2(0.29, 0.83)));
  const m4 = texture(o.noise, p.div(19).add(vec2(0.61, 0.17)));
  const grain = texture(o.noise, p.div(0.031).add(vec2(0.13, 0.77)));
  const du = 6 / lat.width;
  const dv = 6 / lat.height;
  const sx = texture(T.bed, uv.add(vec2(0, dv))).r.sub(texture(T.bed, uv.sub(vec2(0, dv))).r).div(6);
  const sy = texture(T.bed, uv.add(vec2(du, 0))).r.sub(texture(T.bed, uv.sub(vec2(du, 0))).r).div(6);
  const deck = L.air.deck(P);
  const gx = dFdx(p);
  const gy = dFdy(p);

  // the bar's weight carried down to the water's edge (the gravel mask fades under the river's own edge; there the
  // ground's colour showed as a yellow seam at the waterline): within the bar's zone (bar.png under 2.54 m) and
  // under 30 cm over the water, all bar; its upper edge wandering a hand's height either way (never off the water's
  // edge itself), so on a bank's even slope it is not drawn as a contour line (the shore, shoreHand)
  const edge = handRaw.add(m2.b.sub(0.5).mul(0.12)).add(m3.a.sub(0.5).mul(0.16));
  const barW = max(bar, float(1).sub(smoothstep(0.15, 0.4, edge)).mul(step(handRaw, 2.5)));
  // the zone's mean (what the stones average to past their reach), lit by the bar's own lie: drawn outside the
  // branch, so the stones fade into exactly what is drawn beyond them
  const hz = handRaw.add(m2.r.sub(0.5).mul(0.22)).add(m3.g.sub(0.5).mul(0.3));
  const zone = zoneMean(hz);
  const nFlat = normalize(vec3(sx.negate(), sy.negate(), 1));
  const flat = zone.mul(shade(L, deck, nFlat, float(1), float(1)));
  const inP = property('vec2'), inX = property('vec2'), inY = property('vec2'), inBar = property('float'), inH = property('float'), inFlat = property('vec3');
  const inN = property('vec4'), inS = property('vec2'), inDeck = property('vec4'), inGrain = property('float'), inShore = property('float');
  // GRAZE (October 30; Jack, October 29: the shading did not always fit the light). Painted as from overhead, a dome seen low showed its far slope (dark with the sun behind the eye, lit
  // with it ahead) and the shadow it casts away from the eye, which the stone itself hides: each stone read as a dish,
  // its far rim dark. Seen within 45 degrees of the ground, the far slope is taken out by degrees (all of it under about
  // 18 degrees), and the shadow cast away from the eye with it, as far as the stone stands taller in the sight line
  // (its height over the eye's grade) than its shadow runs (its height over the sun's). ?barGraze=0 as before.
  const toEye = L.U.camReal.sub(P);
  const run2 = max(length(toEye.xy), 1e-3);
  const cotE = run2.div(max(toEye.z, 1e-3));
  const inV = property('vec2'), inGk = property('float'), inCot = property('float'), inPx = property('float');
  const out = property('vec3');
  return Fn(() => {
    inP.assign(p.sub(vec2(o.centre[0], o.centre[1])));
    inX.assign(gx);
    inY.assign(gy);
    inBar.assign(barW);
    inFlat.assign(flat);
    // the height over the water, wobbled by a 2.7 m and a 7 m noise so the zones' edges wander as his do
    inH.assign(handRaw.add(m2.r.sub(0.5).mul(0.22)).add(m3.g.sub(0.5).mul(0.3)));
    inN.assign(vec4(m2.g, m3.r, m4.r, m4.g));
    inS.assign(vec2(sx, sy));
    inDeck.assign(deck);
    inGrain.assign(grain.r);
    inShore.assign(shoreW);
    inV.assign(toEye.xy.div(run2));
    inGk.assign(smoothstep(1.0, 3.0, cotE));
    inCot.assign(cotE);
    inPx.assign(L.U.pxPerRad.div(max(length(toEye), 0.05)));
    out.assign(mix(base, inFlat, inBar));
    // the long and the short axis of the pixel's footprint on the ground
    const la = length(inX);
    const lb = length(inY);
    const major = mix(inX, inY, step(la, lb));
    const minor = min(la, lb);
    const longL = max(la, lb);
    const fwTap = max(minor, longL.div(4));
    // THE SHORE'S TAPS (shoreHand): its band is long and runs across the view at the middle distance, where the four
    // taps of the bar's stones cost 2.7 ms at his first gravel view (10.03,-17.71,104.48); two taps, each a footprint
    // half as long (the lattices fade sooner along the sight line), take about half that
    const fw2 = max(minor, longL.div(2));
    If(inBar.greaterThan(0.002).and(fwTap.lessThan(o.flatOnly ? -1 : 0.2)), () => {
      const h = inH;
      // up the bar: 0 at the water, 1 on the sandy top (about 1.5 m over the water)
      const dry = smoothstep(0.55, 1.2, h);
      const wet = float(1).sub(smoothstep(0.0, BAR.wetTo, h));
      const damp = float(1).sub(smoothstep(BAR.wetTo, BAR.dampTo, h));
      // the shares: coarse and large near the water, the pebbles everywhere but thinning on the sand
      const patch = inN.x.mul(0.6).add(inN.z.mul(0.4));
      const sPeb = float(1).sub(dry.mul(0.7)).sub(smoothstep(0.55, 0.85, patch).mul(0.15));
      const sCob = float(1.05).sub(smoothstep(0.3, 1.0, h).mul(0.9)).add(inN.y.sub(0.5).mul(0.3));
      const sLarge = float(0.55).sub(smoothstep(0.15, 0.8, h).mul(0.5)).add(inN.w.sub(0.5).mul(0.3));
      const matrixCol = mix(c3(BAR.matrix), c3(BAR.matrixDry), dry).mul(float(0.85).add(inGrain.mul(0.3)));
      // the sun's run on the ground per metre of height, toward the anti-sun (east, north)
      const sh = L.U.sun.xy.negate().div(max(L.U.sun.z, 0.15));
      const shRun = max(length(sh), 0.2);
      const hide = clamp(dot(sh, inV).negate().div(shRun), 0, 1).mul(clamp(inCot.mul(0.6).div(shRun).sub(0.3), 0, 1)).mul(inGk);
      type Graze = { v: N; k: N; hide: N; px: N; solid?: [number, number] };
      const graze: Graze | undefined = o.graze === false ? undefined : { v: inV, k: inGk, hide, px: inPx };
      const grazeSolid = (k: number): Graze | undefined => (graze && o.solid ? { ...graze, solid: [o.solid.px[0] * k, o.solid.px[1] * k] } : graze);
      const nBar = vec3(inS.x.negate(), inS.y.negate(), 1);
      // the stones along the pixel's long axis, at `taps` (shares of its length), each a footprint `fw`
      const along = (taps: number[], fwTap: N): N => {
        let acc: N = vec3(0, 0, 0);
        // each lattice's fade as a tap's footprint nears its stones' size (a quarter of the cell: the mean radius)
        const fade = (cell: number): N => float(1).sub(smoothstep(cell * 0.18, cell * 0.42, fwTap));
        for (const f of taps) {
          const q = inP.add(major.mul(f));
          let s = { col: matrixCol, slope: vec2(0, 0), lit: float(1), ao: float(1) };
          for (const lt of PEBBLE) {
            const v = fade(lt.cell);
            const l = layer(q, lt, sPeb.mul(v), fwTap, sh, dry, s, undefined, grazeSolid(o.solid?.peb ?? 1));
            // (faded, the pebbles' mean colour over the matrix by their share)
            l.col = mix(l.col, c3(KIND_MEAN).mul(0.95), sPeb.mul(float(1).sub(v)).mul(0.45));
            s = l;
          }
          for (const lt of COBBLE) {
            const v = fade(lt.cell);
            const l = layer(q, lt, sCob.mul(v), fwTap, sh, dry, s, o.mark ? vec3(0, 0.6, 0) : undefined, grazeSolid(1));
            l.col = mix(l.col, c3(KIND_MEAN).mul(0.92), sCob.mul(float(1).sub(v)).mul(0.5));
            l.lit = l.lit.mul(float(1).sub(sCob.mul(float(1).sub(v)).mul(0.18)));
            s = l;
          }
          {
            const v = fade(LARGE.cell);
            s = layer(q, LARGE, sLarge.mul(v), fwTap, sh, dry, s, o.mark ? vec3(0, 0.6, 0) : undefined, grazeSolid(1));
          }
          const alb = s.col.mul(BAR.gain).mul(mix(float(1), mix(float(BAR.damp), float(BAR.wet), wet), damp));
          const n = normalize(nBar.sub(vec3(s.slope, 0)));
          acc = acc.add(alb.mul(shade(L, inDeck, n, s.lit, s.ao)));
        }
        // (the hand-over to the zone's mean finishes where the branch ends)
        return mix(acc.div(taps.length), inFlat, smoothstep(0.1, 0.2, fwTap));
      };
      If(inShore.greaterThan(0.5), () => {
        out.assign(mix(base, along([-0.25, 0.25], fw2), inBar));
      }).Else(() => {
        out.assign(mix(base, along([-0.375, -0.125, 0.125, 0.375], fwTap), inBar));
      });
    });
    return out;
  })();
}

// ---------------------------------------------------------------------------------------------------------
// the drift wood

export interface DriftPiece {
  what: string;
  centre_en_up: number[];
  axis_en: number[];
  length_m: number;
  d_m: number;
}

/** A tapered log along a gently bent axis, lying on the ground (sunk a fifth of its diameter), as triangles. */
function logInto(pos: number[], nor: number[], uvs: number[], tone: number[], tn: number, idx: number[], c: [number, number], ax: [number, number], len: number, dia: number, ground: (e: number, n: number) => number, e0: number, n0: number, seed: number): void {
  const SEG = Math.max(6, Math.round(len / 0.6));
  const SIDES = 10;
  const side: [number, number] = [-ax[1], ax[0]];
  const bend = (((seed * 7.31) % 1) - 0.5) * 0.06 * len;
  const base = pos.length / 3;
  for (let i = 0; i <= SEG; i++) {
    const s = i / SEG;
    const along = (s - 0.5) * len;
    const off = bend * (1 - (2 * s - 1) ** 2);
    const e = c[0] + ax[0] * along + side[0] * off;
    const n = c[1] + ax[1] * along + side[1] * off;
    // the butt thicker than the top; a little swelling and pinching
    const r = (dia / 2) * (1.15 - 0.45 * s) * (1 + 0.06 * Math.sin(s * 19 + seed));
    const up = ground(e, n) + r * 0.35 + 0.04 * Math.sin(s * 7.3 + seed * 3.1) * r;
    for (let k = 0; k <= SIDES; k++) {
      const a = (k / SIDES) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // the ring in (side, up)
      const ne = side[0] * ca;
      const nn = side[1] * ca;
      const nz = sa;
      pos.push(n + nn * r - n0, up + nz * r, e + ne * r - e0);
      nor.push(nn, nz, ne);
      uvs.push(k / SIDES, along);
      tone.push(tn);
    }
  }
  for (let i = 0; i < SEG; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = base + i * (SIDES + 1) + k;
      const b = a + SIDES + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
}

/** The drift wood (bend.json bar.drift) as one mesh, bleached and lit as the ground is. */
export function driftWood(pieces: DriftPiece[], L: Light, ground: (e: number, n: number) => number, e0: number, n0: number, noise: Texture): Mesh {
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const tone: number[] = [];
  const idx: number[] = [];
  pieces.forEach((pc, i) => {
    const c: [number, number] = [pc.centre_en_up[0], pc.centre_en_up[1]];
    const ax: [number, number] = [pc.axis_en[0], pc.axis_en[1]];
    // (his frame: the near logs on the upper bar silver-grey, the head's log and the pile darker, wet and old)
    const tn = /pile|head/.test(pc.what) ? 0.55 : 1;
    if (/pile/.test(pc.what)) {
      // the pile: a few pieces crossed over its middle, along and athwart its long axis
      const parts = [
        [0, 0, 0, 0.9, 1],
        [1.2, -0.6, 0.5, 0.55, 0.8],
        [-1.5, 0.8, -0.35, 0.6, 0.75],
        [0.4, 1.1, 1.3, 0.35, 0.6],
        [-0.6, -1.0, 2.0, 0.4, 0.55],
      ];
      parts.forEach(([da, ds, turn, lf, df], j) => {
        const ca = Math.cos(turn);
        const sa = Math.sin(turn);
        const a2: [number, number] = [ax[0] * ca - ax[1] * sa, ax[0] * sa + ax[1] * ca];
        const cc: [number, number] = [c[0] + ax[0] * da - ax[1] * ds, c[1] + ax[1] * da + ax[0] * ds];
        logInto(pos, nor, uvs, tone, tn * (0.85 + 0.1 * j), idx, cc, a2, pc.length_m * lf, pc.d_m * df, (e, n) => ground(e, n) + (j > 1 ? pc.d_m * 0.5 * (j - 1) : 0), e0, n0, i * 5 + j + 0.37);
      });
    } else logInto(pos, nor, uvs, tone, tn, idx, c, ax, pc.length_m, pc.d_m, ground, e0, n0, i + 0.61);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setAttribute('tone', new BufferAttribute(new Float32Array(tone), 1));
  g.setIndex(idx);
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming bend drift wood';
  const P = vec3(positionLocal.z.add(e0), positionLocal.x.add(n0), positionLocal.y);
  const nl = attribute('normal', 'vec3');
  const nReal = normalize(vec3(nl.z, nl.x, nl.y));
  const uvA = attribute('uv', 'vec2');
  // bleached cottonwood: silver-grey, its checks and grain running along it, the underside darker with the bar's dust
  const streak = texture(noise, vec2(uvA.x.mul(1.7), uvA.y.mul(0.07))).r;
  const fine = texture(noise, vec2(uvA.x.mul(5.3), uvA.y.mul(0.9))).g;
  const alb = c3([0.36, 0.34, 0.31]).mul(float(0.7).add(streak.mul(0.35)).add(fine.mul(0.15))).mul(mix(float(0.7), float(1), smoothstep(-0.6, 0.2, nReal.z)));
  m.colorNode = alb.mul(attribute('tone', 'float')).mul(lightOn(L, P, nReal, float(1)));
  const mesh = new Mesh(g, m);
  mesh.name = 'wyoming bend drift wood (modelled from his frame)';
  return mesh;
}
