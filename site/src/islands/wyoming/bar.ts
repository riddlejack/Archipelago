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
import { driftShadeAt, type DriftShade } from './drift-shade';

export { BAR, COBBLE, LARGE, PEBBLE, type Lat };

/* eslint-disable @typescript-eslint/no-explicit-any */
const { Fn, If, abs, attribute, cameraPosition, positionWorld, clamp, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, modelViewMatrix, normalGeometry, normalize, positionGeometry, positionLocal, property, screenSize, select, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4 } = TSL as any;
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
 */
function layer(q: N, o: Lat, share: N, fw: N, sh: N, dry: N, under: { col: N; slope: N; lit: N; ao: N }, mark?: N): { col: N; slope: N; lit: N; ao: N } {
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
  const slope = back(dir).mul(min(k, 1.4)).negate();
  // the shadow it casts: the stone's ellipse moved toward the anti-sun by its height (0.5 r) times the sun's run
  const hm = r.mul(o.cell).mul(0.5);
  const shL = rot(sh).mul(hm).div(o.cell);
  const ts = length(ell(d.sub(shL))).div(r.mul(0.92));
  // (the shadow and the foot reach past the stone and its cell holds only its own stone: both fade over the cell's
  // last tenth, so no shadow is cut on a straight line; the other lattices' stones fill the gap)
  const fc = fract(g);
  const inCell = smoothstep(0.0, 0.1, min(min(fc.x, fc.y), min(float(1).sub(fc.x), float(1).sub(fc.y))));
  const shadow = float(1).sub(smoothstep(float(0.9).sub(aa), float(1).add(aa), ts)).mul(there).mul(float(1).sub(mk)).mul(inCell);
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
  /** (site-mjek) the drift wood's shadow and contact shade on the bar (drift-shade.ts); none: as before */
  drift?: DriftShade | null;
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
  // (site-mjek) the drift wood's shade: the sun's share kept and the sky's, laid on the stones' own (lit, ao), on the
  // zone's mean, and on the ground's colour where no bar is (by the ratio of the level face's light with it to without)
  const dS = o.drift ? driftShadeAt(o.drift, p, gx, gy) : null;
  const flat1 = shade(L, deck, nFlat, float(1), float(1));
  const flat = zone.mul(dS ? shade(L, deck, nFlat, dS.x, dS.y) : flat1);
  const baseD = dS ? base.mul(shade(L, deck, nFlat, dS.x, dS.y).div(max(flat1, vec3(1e-5, 1e-5, 1e-5)))) : base;
  const inP = property('vec2'), inX = property('vec2'), inY = property('vec2'), inBar = property('float'), inH = property('float'), inFlat = property('vec3');
  const inN = property('vec4'), inS = property('vec2'), inDeck = property('vec4'), inGrain = property('float'), inShore = property('float');
  const inDrift = property('vec2'), inBase = property('vec3');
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
    inDrift.assign(dS ?? vec2(1, 1));
    inBase.assign(baseD);
    out.assign(mix(inBase, inFlat, inBar));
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
            const l = layer(q, lt, sPeb.mul(v), fwTap, sh, dry, s);
            // (faded, the pebbles' mean colour over the matrix by their share)
            l.col = mix(l.col, c3(KIND_MEAN).mul(0.95), sPeb.mul(float(1).sub(v)).mul(0.45));
            s = l;
          }
          for (const lt of COBBLE) {
            const v = fade(lt.cell);
            const l = layer(q, lt, sCob.mul(v), fwTap, sh, dry, s, o.mark ? vec3(0, 0.6, 0) : undefined);
            l.col = mix(l.col, c3(KIND_MEAN).mul(0.92), sCob.mul(float(1).sub(v)).mul(0.5));
            l.lit = l.lit.mul(float(1).sub(sCob.mul(float(1).sub(v)).mul(0.18)));
            s = l;
          }
          {
            const v = fade(LARGE.cell);
            s = layer(q, LARGE, sLarge.mul(v), fwTap, sh, dry, s, o.mark ? vec3(0, 0.6, 0) : undefined);
          }
          const alb = s.col.mul(BAR.gain).mul(mix(float(1), mix(float(BAR.damp), float(BAR.wet), wet), damp));
          const n = normalize(nBar.sub(vec3(s.slope, 0)));
          acc = acc.add(alb.mul(dS ? shade(L, inDeck, n, s.lit.mul(inDrift.x), s.ao.mul(inDrift.y)) : shade(L, inDeck, n, s.lit, s.ao)));
        }
        // (the hand-over to the zone's mean finishes where the branch ends)
        return mix(acc.div(taps.length), inFlat, smoothstep(0.1, 0.2, fwTap));
      };
      If(inShore.greaterThan(0.5), () => {
        out.assign(mix(inBase, along([-0.25, 0.25], fw2), inBar));
      }).Else(() => {
        out.assign(mix(inBase, along([-0.375, -0.125, 0.125, 0.375], fwTap), inBar));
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

/** A log's arrays, filled by logInto: `cap` 1 on its two end discs and `capN` their outward normal (the mesh's order:
 *  north, up, east), 0 on the bark. */
interface LogBuf { pos: number[]; nor: number[]; uvs: number[]; tone: number[]; rad: number[]; idx: number[]; cap: number[]; capN: number[] }

/** A tapered log along a gently bent axis, lying on the ground (sunk a fifth of its diameter), as triangles; `rad` takes
 *  each ring's radius (the width kept on screen: driftWood). (site-t2l4) `rest`, given each ring's place and radius
 *  (east, north, r), gives the heights its axis rests at (null: on the ground, as before); `line` takes each ring's
 *  (east, north, axis height, r), for the pieces laid over it. Both ends are closed with end grain (`cap`). */
function logInto(B: LogBuf, tn: number, c: [number, number], ax: [number, number], len: number, dia: number, ground: (e: number, n: number) => number, e0: number, n0: number, seed: number, rest?: (pts: [number, number, number][]) => number[] | null, line?: number[][], old = false, sides = 16, wrap = 1, worn = false): void {
  const { pos, nor, uvs, tone, rad, idx, cap, capN } = B;
  const SEG = Math.max(6, Math.round(len / 0.6));
  // (site-t2l4, round two) 16 sides: at 10 the end grain's discs read as decagons up close (the proxy's 2.8 m look);
  // (site-mjek) 24: at 16 the ends' rims still showed their facets at 2.5 m (?driftshade=0: 16)
  const SIDES = old ? 10 : sides;
  const side: [number, number] = [-ax[1], ax[0]];
  const bend = (((seed * 7.31) % 1) - 0.5) * 0.06 * len;
  const base = pos.length / 3;
  const rings: [number, number, number][] = [];
  for (let i = 0; i <= SEG; i++) {
    const s = i / SEG;
    const along = (s - 0.5) * len;
    const off = bend * (1 - (2 * s - 1) ** 2);
    // the butt thicker than the top; a little swelling and pinching
    // (E20) `worn`: the two end rings drawn in, the ends worn round and tapered as a river leaves them
    const wornK = worn && (i === 0 || i === SEG) ? 0.8 : 1;
    rings.push([c[0] + ax[0] * along + side[0] * off, c[1] + ax[1] * along + side[1] * off, (dia / 2) * (1.15 - 0.45 * s) * (1 + 0.06 * Math.sin(s * 19 + seed)) * wornK]);
  }
  const lifted = rest?.(rings) ?? null;
  const ups: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const s = i / SEG;
    const along = (s - 0.5) * len;
    const [e, n, r] = rings[i];
    const up = (lifted ? lifted[i] : ground(e, n) + r * 0.35) + 0.04 * Math.sin(s * 7.3 + seed * 3.1) * r;
    ups.push(up);
    line?.push([e, n, up, r]);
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
      // (E20) `wrap`: whole tiles of the bark's noise round the log (seamless), about one each 35 cm of its girth
      uvs.push((k / SIDES) * wrap, along);
      tone.push(tn);
      rad.push(r);
      cap.push(0);
      capN.push(0, 0, 0);
    }
  }
  for (let i = 0; i < SEG; i++)
    for (let k = 0; k < SIDES; k++) {
      const a = base + i * (SIDES + 1) + k;
      const b = a + SIDES + 1;
      // (site-t2l4, round two) wound to face OUT: (b - a) x (a+1 - a) pointed into the log (for an axis east, to the
      // south at the ring's north point), and the material culls back faces, so every view showed the far wall's
      // inside, lit as the far side: up close the logs read hollow, and end-on the end grain stood on nothing.
      // (?drift=old: as before)
      if (old) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  if (old) return;
  // (site-t2l4) THE ENDS. The tube was open: up close (5 to 16 m) its far wall's inside showed through each end as a
  // dark ring. Each end is now a disc of end grain, its rim on the last ring (pushed out with it where the log is kept
  // wider than it is), its centre not pushed, its normal the log's way out of that end (horizontal: the rings stand
  // upright on the axis's plan line).
  for (const [i, dir] of [[0, -1], [SEG, 1]] as const) {
    const j = dir < 0 ? 1 : SEG - 1;
    let te = (rings[i][0] - rings[j][0]) * 1, tnn = (rings[i][1] - rings[j][1]) * 1;
    const tl = Math.hypot(te, tnn) || 1; te /= tl; tnn /= tl;
    const [e, n, r] = rings[i];
    const ctr = pos.length / 3;
    // (round two) the disc's uv is its own plan, (0, 0) at the centre and (cos, sin) round the rim, so the end
    // grain's rings (the shader's length(uv)) are round: with uv.x 0 to 1 across each triangle they were polygons
    pos.push(n - n0, ups[i], e - e0); nor.push(0, 0, 0); uvs.push(0, 0); tone.push(tn); rad.push(r); cap.push(1); capN.push(tnn, 0, te);
    const rim = pos.length / 3;
    for (let k = 0; k <= SIDES; k++) {
      const v = base + i * (SIDES + 1) + k;
      const a = (k / SIDES) * Math.PI * 2;
      pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
      uvs.push(Math.cos(a), Math.sin(a)); tone.push(tn); rad.push(r); cap.push(1); capN.push(tnn, 0, te);
    }
    // wound to face out of the end (the triangle's normal against the end's way)
    const P = (q: number): number[] => [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]];
    const [A, Bv, C] = [P(ctr), P(rim), P(rim + 1)];
    const u1 = [Bv[0] - A[0], Bv[1] - A[1], Bv[2] - A[2]], u2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const cx = [u1[1] * u2[2] - u1[2] * u2[1], u1[2] * u2[0] - u1[0] * u2[2], u1[0] * u2[1] - u1[1] * u2[0]];
    const out = cx[0] * tnn + cx[2] * te > 0;
    for (let k = 0; k < SIDES; k++) idx.push(...(out ? [ctr, rim + k, rim + k + 1] : [ctr, rim + k + 1, rim + k]));
  }
}

/** (site-mjek) The sun's share at P (real) on the log `self` past the other logs (`lines`, driftWood's allLines), each
 *  as three tapered capsules; `far` 1 where the log is shaded as its average (none of it then). */
function logsShade(lines: number[][][], P: N, sun: N, self: N, far: N): N {
  const T = 6;
  const S = normalize(sun);
  let vis: N = float(1);
  lines.forEach((L, li) => {
    const n = L.length - 1;
    const at = [0, Math.round(n / 3), Math.round((2 * n) / 3), n];
    for (let q = 0; q < 3; q++) {
      const [ae, an, az, ar] = L[at[q]], [be, bn, bz, br] = L[at[q + 1]];
      const A = vec3(ae, an, az), d2 = vec3(be - ae, bn - an, bz - az);
      const e2 = (be - ae) ** 2 + (bn - an) ** 2 + (bz - az) ** 2 || 1e-9;
      const r0 = P.sub(A);
      const b = dot(S, d2).mul(T), c = dot(S, r0).mul(T), f = dot(d2, r0);
      const a1 = T * T;
      const den = max(b.mul(b).negate().add(a1 * e2), 1e-9);
      const s0 = clamp(b.mul(f).sub(c.mul(e2)).div(den), 0, 1);
      const t0 = b.mul(s0).add(f).div(e2);
      const s1 = select(t0.lessThan(0), clamp(c.negate().div(a1), 0, 1), select(t0.greaterThan(1), clamp(b.sub(c).div(a1), 0, 1), s0));
      const t1 = clamp(t0, 0, 1);
      const dist = length(r0.add(S.mul(s1.mul(T))).sub(d2.mul(t1)));
      const rr = mix(float(ar), float(br), t1);
      const w = s1.mul(T * 0.0093).add(0.012);
      const cov = clamp(rr.sub(dist).div(w).add(0.5), 0, 1).mul(step(0.5, self.sub(li).abs()));
      vis = vis.mul(float(1).sub(cov));
    }
  });
  return mix(vis, float(1), far);
}

/** (site-t2l4) Where a log's rings rest when it is laid over logs already placed (their `line`s): each ring on the ground
 *  (its axis a third of its radius up, as logInto lays it) or on the bark of any log under it (their two axes the
 *  two radii apart, less a bite of 8% so no light shows between), and the log, rigid, along the one straight line
 *  that clears every one of those rests and is lowest at its middle (the line of the rests' upper hull over the middle:
 *  it lies on the two rests either side of its weight, any end beyond them in the air). Null where no log is under it
 *  (on the ground as before). */
/** (site-t2l4) the height each ring's axis would rest at: on the ground, or on the bark of a log under it; `over` if any
 *  log is under it */
function restsUnder(below: number[][][], ground: (e: number, n: number) => number, pts: [number, number, number][]): { h: number[]; over: boolean } {
  let over = false;
  const h = pts.map(([e, nn, r]) => {
    let z = ground(e, nn) + r * 0.35;
    for (const L of below)
      for (let k = 0; k + 1 < L.length; k++) {
        const [ae, an, az, ar] = L[k], [be, bn, bz, br] = L[k + 1];
        const de = be - ae, dn = bn - an, l2 = de * de + dn * dn || 1;
        const t = Math.max(0, Math.min(1, ((e - ae) * de + (nn - an) * dn) / l2));
        const d = Math.hypot(e - (ae + de * t), nn - (an + dn * t)), rl = ar + (br - ar) * t, R = (rl + r) * 0.92;
        if (d >= R) continue;
        const zz = az + (bz - az) * t + Math.sqrt(R * R - d * d);
        if (zz > z) { z = zz; over = true; }
      }
    return z;
  });
  return { h, over };
}

function restOver(below: number[][][], ground: (e: number, n: number) => number): (pts: [number, number, number][]) => number[] | null {
  return (pts) => {
    const n = pts.length;
    const { h, over } = restsUnder(below, ground, pts);
    if (!over) return null;
    // the rests as (s, height): each ring's, and (site-t2l4, round two) each plan crossing of this log's axis with a
    // lower log's, where the two axes stand the two radii apart less the bite. The rings are 0.6 m apart and a crossing
    // between two of them was missed, so two pieces sank into the ones under them (axes 0.69 and 0.74 of their radii's
    // sum apart, the proxy's walk of ac4d4156, where 0.92 was meant).
    const R: [number, number][] = h.map((z, i) => [i / (n - 1), z]);
    for (let i = 0; i + 1 < n; i++) {
      const [pe, pn, pr] = pts[i], [qe, qn, qr] = pts[i + 1];
      const de = qe - pe, dn = qn - pn;
      for (const L of below)
        for (let k = 0; k + 1 < L.length; k++) {
          const [ae, an, az, ar] = L[k], [be, bn, bz, br] = L[k + 1];
          const fe = be - ae, fn = bn - an, den = de * fn - dn * fe;
          if (Math.abs(den) < 1e-9) continue;
          const t = ((ae - pe) * fn - (an - pn) * fe) / den, u = ((ae - pe) * dn - (an - pn) * de) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          R.push([(i + t) / (n - 1), az + (bz - az) * u + (pr + (qr - pr) * t + ar + (br - ar) * u) * 0.92]);
        }
    }
    R.sort((x, y) => x[0] - y[0]);
    // their upper hull, then its edge over s = 0.5
    const hull: [number, number][] = [];
    for (const p of R) {
      while (hull.length >= 2) {
        const a = hull[hull.length - 2], b = hull[hull.length - 1];
        if ((b[1] - a[1]) * (p[0] - a[0]) - (p[1] - a[1]) * (b[0] - a[0]) <= 0) hull.pop(); else break;
      }
      hull.push(p);
    }
    let a = hull[0], b = hull[hull.length - 1];
    for (let k = 0; k + 1 < hull.length; k++) if (hull[k][0] <= 0.5 && hull[k + 1][0] >= 0.5) { a = hull[k]; b = hull[k + 1]; break; }
    const slope = b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
    return pts.map((_, i) => a[1] + slope * (i / (n - 1) - a[0]));
  };
}

/** The drift wood's least width on screen (device px of the scene's picture). A log on the bar seen from the start view
 *  is 14 to 45 cm across 150 to 260 m off, a third of a pixel to a pixel and a half at the Dell: drawn at its own width
 *  it fell between the samples and broke into dashes and stair-steps, near-black where a shaded underside was all a
 *  sample caught (the eagle's proxy walk, November 6; bead site-8o4a). Under this width a log is drawn this wide and
 *  as much fainter (its opacity its own width over this one), so it reads as a line of its true weight, unbroken, as
 *  a camera's pixels average it; nearer than that it is drawn as it is. */
export const DRIFT_MIN_PX = 1.6;

/** The drift wood (bend.json bar.drift) as one mesh, bleached and lit as the ground is. */
/** How far a thin log's shading goes to its average (driftWood's `far`, 0 its own shading at every size); the lab's
 *  ?driftavg= (0 to 1) to compare. */
export const DRIFT_AVG = 0.5;
/** The bar's light thrown back onto the drift wood's undersides, of the sun's (its gravel and sand, about 0.4 of it, seen by
 *  half the sky an underside has). (site-t2l4, round two) 0.3 since the bark faces out: he faces a little toward the
 *  sun, so what he sees of a log is mostly its shaded side, as in his frame (dark logs with pale ends; undersides 60 to
 *  85 of 255); 0.3 holds the start view's drift at p5 61 to 65, nothing under 40. ?driftbounce=1.2 is near main's paler read. */
export const DRIFT_BOUNCE = 0.3;
/** (site-mjek) The sides round each log: at 16 the ends' rims showed their facets at 2.5 m. */
export const DRIFT_SIDES = 24;
/** The width on screen (device px) from which a log has its own shading again (driftWood's `far`). */
export const DRIFT_FAR_PX = 4;
/** (E20) Each piece's length, of the length back-projected from his frame. Jack, November 6: the logs were "enormous"
 *  next to the elk and read as "chopsticks": 8.5 to 11 m long (3.5 to 4.6 times a bull elk's 2.4 m) and 0.14 to 0.16 m
 *  across, 55 to 80 times as long as thick. Cottonwood drift on the Snake's gravel bars runs 3 to 10 m and 0.2 to 0.6 m
 *  across; at 0.6 they are 5 to 6.7 m, two to three elk long, the pile's pieces 2.3 to 5.8 m. ?driftwood=old: as frame. */
export const DRIFT_LEN_K = 0.6;
/** (E20) A log at most this many times as long as it is thick (its diameter raised to its length over this): 24, a
 *  log of 6.7 m 0.28 m across; the head's log (0.3 m) and the pile (0.45 m) are thicker already. */
export const DRIFT_SLENDER = 24;

/** (E20) Weathered cottonwood drift (Jack, November 6: the logs read as "chopsticks", they "need bark and texture"):
 *  silver-grey wood, its bark mostly gone, with long weathering streaks and dark fissures along the grain, remnant
 *  patches of darker furrowed bark (more of it underneath, where the gravel kept it), and a few dark knots. `uvA` is
 *  (whole noise tiles round the log, metres along it), `mPx` the metres one pixel spans on the log: each detail goes
 *  to its own mean as it shrinks under a couple of pixels (fissures from 6 mm a pixel, gone by 2.5 cm; the bark's
 *  furrows 1.2 to 4 cm; knots 1 to 3 cm), and all of it where the log is shaded as its average (`far`), so the
 *  wood's mean is the same at every distance (near round two's: 0.48 of the silver logs, 0.33 of the warm). */
function driftBark(noise: Texture, uvA: N, nTrue: N, nWorld: N, warm: N, mPx: N, far: N): N {
  // the drawn detail kept where the bark faces the eye: toward the silhouette the girth runs off in a pixel, the
  // pixel quads' derivatives straddle the edge, and the fissures and furrows stepped along it as dark stair-steps
  const facing = smoothstep(0.2, 0.5, abs(dot(normalize(cameraPosition.sub(positionWorld)), nWorld)));
  const keep = (a: number, b: number): N => float(1).sub(smoothstep(float(a), float(b), mPx)).mul(float(1).sub(far)).mul(facing);
  // and by the noise's own texels a pixel (512 a tile) at a sample's scale (kx round, ky along): toward a log's
  // silhouette its girth is foreshortened many times over what its depth says, the mipmap averages the noise to its
  // middle there, and the fissures' mid-value isoline lit up as a dark staircase along every top edge
  const dux = length(vec2(dFdx(uvA.x), dFdy(uvA.x))), duy = length(vec2(dFdx(uvA.y), dFdy(uvA.y)));
  const keepT = (kx: number, ky: number): N => float(1).sub(smoothstep(12, 40, max(dux.mul(kx), duy.mul(ky)).mul(512)));
  // long weathering streaks: a tile round the log's 35 cm of girth, 8 m along it
  const streak = texture(noise, vec2(uvA.x, uvA.y.mul(0.125))).r;
  // fissures: the mid-value isoline of a noise stretched about 12 to 1 along the log, wavy cracks 0.5 to 2 m long and a
  // few mm wide, drawn a pixel soft (the isoline's own screen width); about 12% of the wood in them
  const fq = texture(noise, vec2(uvA.x.mul(2), uvA.y.mul(0.17))).g;
  const fw = length(vec2(dFdx(fq), dFdy(fq))).add(1e-4);
  const fiss = float(1).sub(smoothstep(float(0.018).sub(fw), float(0.018).add(fw), fq.sub(0.5).abs()));
  const fissE = mix(float(0.12), fiss, keep(0.006, 0.025).mul(keepT(2, 0.17)));
  // remnant bark: patches a couple of metres long, more on the underside; its furrows deeper, wider and denser
  const bq = texture(noise, vec2(uvA.x, uvA.y.mul(0.05)).add(vec2(0.37, 0.61))).g;
  const patch = smoothstep(0.57, 0.63, bq.sub(nTrue.z.mul(0.05)));
  const fb = texture(noise, vec2(uvA.x.mul(3), uvA.y.mul(0.35)).add(vec2(0.5, 0.21))).r;
  const fbw = length(vec2(dFdx(fb), dFdy(fb))).add(1e-4);
  const furrow = float(1).sub(smoothstep(float(0.05).sub(fbw), float(0.05).add(fbw), fb.sub(0.5).abs()));
  const furrowE = mix(float(0.33), furrow, keep(0.012, 0.04).mul(keepT(3, 0.35)));
  // knots: one cell in a tile round and 1.3 m along, a fifth of the cells with a knot 3 to 5 cm across, longer along
  // the log, its core dark and a darker halo where the grain bends round it
  const g = vec2(uvA.x, uvA.y.div(1.3));
  const cell = floor(g);
  const h = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
  const h2 = fract(h.mul(17.31));
  const lp = fract(g).sub(0.5).sub(vec2(h2.sub(0.5), h.sub(0.5)).mul(0.5));
  const kd = length(vec2(lp.x.mul(0.35), lp.y.mul(1.3 * 0.55)));
  const knot = float(1).sub(smoothstep(0.016, 0.028, kd)).mul(0.6).add(float(1).sub(smoothstep(0.03, 0.06, kd)).mul(0.25)).mul(step(0.8, h));
  const knotE = knot.mul(keep(0.01, 0.03)).mul(float(1).sub(smoothstep(0.01, 0.03, max(dux, duy.div(1.3)))));
  const silverBase = mix(c3([0.57, 0.55, 0.51]), c3([0.39, 0.33, 0.285]), warm);
  const barkBase = mix(c3([0.31, 0.28, 0.25]), c3([0.25, 0.2, 0.17]), warm);
  const streakK = mix(float(0.82).add(streak.mul(0.36)), float(1), far);
  const silver = silverBase.mul(streakK).mul(float(1).sub(fissE.mul(0.55)));
  const bark = barkBase.mul(mix(float(0.85).add(streak.mul(0.3)), float(1), far)).mul(float(1).sub(furrowE.mul(0.5)));
  return mix(silver, bark, patch).mul(float(1).sub(knotE.mul(0.6)));
}

/**
 * (site-6ya6) Where the drift wood lies, as circles (east, north, radius) for the sage's placement to keep clear: a log
 * a row of circles along its axis, its radius and a hand more; the pile one circle over its spread. Sized as driftWood
 * sizes them (`old`: round two's sizes, ?driftwood=old).
 */
export function driftClear(pieces: DriftPiece[], old: boolean): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const pc of pieces) {
    const len = pc.length_m * (old ? 1 : DRIFT_LEN_K);
    const d = old ? pc.d_m : Math.max(pc.d_m, len / DRIFT_SLENDER);
    const [ce, cn] = pc.centre_en_up;
    if (/pile/.test(pc.what)) {
      out.push([ce, cn, len * 0.62]);
      continue;
    }
    const al = Math.hypot(pc.axis_en[0], pc.axis_en[1]) || 1;
    const ax = pc.axis_en[0] / al, an = pc.axis_en[1] / al;
    const r = d / 2 + 0.12, step = Math.max(0.15, r * 0.8);
    for (let t = -len / 2; t <= len / 2 + 1e-6; t += step) out.push([ce + ax * t, cn + an * t, r]);
  }
  return out;
}

export function driftWood(pieces: DriftPiece[], L: Light, ground: (e: number, n: number) => number, e0: number, n0: number, noise: Texture, avg = DRIFT_AVG): Mesh {
  const B: LogBuf = { pos: [], nor: [], uvs: [], tone: [], rad: [], idx: [], cap: [], capN: [] };
  const { pos, nor, uvs, tone, rad, idx, cap, capN } = B;
  const warm: number[] = [];
  // (site-t2l4) ?drift=old: the pile's pieces lifted along their whole length and the ends open, as before
  const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  const OLD = qs.get('drift') === 'old';
  // (round two) the lab's ?driftbounce= and ?driftfar= (the width in px from which a log has its own shading again)
  const num = (k: string, d: number): number => (qs.has(k) && Number.isFinite(Number(qs.get(k))) ? Number(qs.get(k)) : d);
  const bounceK = OLD ? 0.2 : num('driftbounce', DRIFT_BOUNCE), farPx = OLD ? 4 : num('driftfar', DRIFT_FAR_PX);
  // (E20) ?driftwood=old: round two's sizes (as back-projected from his frame) and its plain streaked grey, as before
  const OLDWOOD = OLD || qs.get('driftwood') === 'old';
  const lenK = OLDWOOD ? 1 : DRIFT_LEN_K;
  // whole tiles of the bark's noise round a log of diameter d (about one each 35 cm of girth)
  const wrapOf = (d: number): number => (OLDWOOD ? 1 : Math.max(1, Math.round((Math.PI * d) / 0.35)));
  // (site-mjek) the sides round each log (?driftshade=0: 16, as before; ?driftsides= the lab's)
  const sides = Math.max(6, Math.round(num('driftsides', qs.get('driftshade') === '0' ? 16 : DRIFT_SIDES)));
  // every log's axis, (east, north, height, radius) per ring, for its shade on the bar (drift-shade.ts)
  const allLines: number[][][] = [];
  // each vertex's log (its index in allLines), for the logs' shade on each other
  const lid: number[] = [];
  const own = (from: number): void => {
    for (let k = from; k < pos.length / 3; k++) lid.push(allLines.length);
  };
  const rest: { piece: number; len: number; maxLift: number; resting: number }[] = [];
  // (for checks: each pile piece's axis, (east, north, height, radius) per ring, the mesh's userData.lines)
  const pileLines: number[][][] = [];
  pieces.forEach((pc, i) => {
    const c: [number, number] = [pc.centre_en_up[0], pc.centre_en_up[1]];
    const ax: [number, number] = [pc.axis_en[0], pc.axis_en[1]];
    // (his frame: the near logs on the upper bar silver-grey, the head's log and the pile darker, wet and old, a
    // rusty brown with pale ends and root wads, not black)
    const old = /pile|head/.test(pc.what);
    const tn = old ? 0.72 : 1;
    const n0v = pos.length / 3;
    // (E20) its size: shortened to DRIFT_LEN_K about its centre, no more than DRIFT_SLENDER times as long as thick
    const lenM = pc.length_m * lenK;
    const dM = OLDWOOD ? pc.d_m : Math.max(pc.d_m, lenM / DRIFT_SLENDER);
    if (/pile/.test(pc.what)) {
      // the pile: a few pieces crossed over its middle, along and athwart its long axis
      const parts = [
        [0, 0, 0, 0.9, 1],
        [1.2, -0.6, 0.5, 0.55, 0.8],
        [-1.5, 0.8, -0.35, 0.6, 0.75],
        [0.4, 1.1, 1.3, 0.35, 0.6],
        [-0.6, -1.0, 2.0, 0.4, 0.55],
      ];
      // (site-t2l4) each piece rests where it lies: on the ground, or on the bark of the pieces laid before it where it
      // crosses them (restOver), rigid. It was lifted by half a diameter for each piece under it ALONG ITS WHOLE LENGTH,
      // so pieces 3 to 5 stood 0.23 to 0.68 m off the bar beyond the crossing (the driftwood's proxy walk).
      const lines: number[][][] = [];
      parts.forEach(([da, ds, turn, lf, df], j) => {
        const ca = Math.cos(turn);
        const sa = Math.sin(turn);
        const a2: [number, number] = [ax[0] * ca - ax[1] * sa, ax[0] * sa + ax[1] * ca];
        // (E20) the pile's layout drawn in with its pieces' lengths
        const cc: [number, number] = [c[0] + (ax[0] * da - ax[1] * ds) * lenK, c[1] + (ax[1] * da + ax[0] * ds) * lenK];
        const line: number[][] = [];
        if (OLD) logInto(B, tn * (0.85 + 0.1 * j), cc, a2, pc.length_m * lf, pc.d_m * df, (e, n) => ground(e, n) + (j > 1 ? pc.d_m * 0.5 * (j - 1) : 0), e0, n0, i * 5 + j + 0.37, undefined, line, true);
        else {
          const v0 = pos.length / 3;
          logInto(B, tn * (0.85 + 0.1 * j), cc, a2, lenM * lf, dM * df, ground, e0, n0, i * 5 + j + 0.37, j > 0 ? restOver(lines, ground) : undefined, line, false, sides, wrapOf(dM * df), !OLDWOOD);
          own(v0);
          allLines.push(line);
        }
        // how far each piece's axis stands over where it would rest (for checks: the mesh's userData.rest)
        const { h } = restsUnder(lines, ground, line.map(([e, n, , r]) => [e, n, r] as [number, number, number]));
        const lift = line.map(([, , z, r], k) => z - h[k] - 0.04 * r);
        rest.push({ piece: j + 1, len: +(lenM * lf).toFixed(2), maxLift: +Math.max(...lift).toFixed(3), resting: +(lift.filter((v) => v < 0.02).length / lift.length).toFixed(2) });
        lines.push(line);
        pileLines.push(line.map((v) => v.map((x) => +x.toFixed(3))));
      });
    } else {
      const line: number[][] = [];
      const v0 = pos.length / 3;
      logInto(B, tn, c, ax, lenM, dM, ground, e0, n0, i + 0.61, undefined, line, OLD, sides, wrapOf(dM), !OLDWOOD);
      own(v0);
      allLines.push(line);
    }
    for (let k = n0v; k < pos.length / 3; k++) warm.push(old ? 1 : 0);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setAttribute('tone', new BufferAttribute(new Float32Array(tone), 1));
  g.setAttribute('rad', new BufferAttribute(new Float32Array(rad), 1));
  // (site-mjek) with each vertex's log beside it (the 'lid': WebGPU takes eight vertex buffers)
  const shadeEach = !OLD && qs.get('driftshade') !== '0';
  g.setAttribute('warm', new BufferAttribute(new Float32Array(warm.flatMap((v, k) => [v, shadeEach ? lid[k] : 0])), 2));
  g.setAttribute('cap', new BufferAttribute(new Float32Array(cap), 1));
  g.setAttribute('capN', new BufferAttribute(new Float32Array(capN), 3));

  g.setIndex(idx);
  const m = new MeshBasicNodeMaterial();
  m.name = 'wyoming bend drift wood';
  // the width kept on screen (DRIFT_MIN_PX): each ring pushed out along its own normal to half that width where its
  // radius is less, by its depth in view and the picture's height in pixels (screenSize: the scene's own target, so
  // the governor's scale is counted); `uLens` 2 tan(fov / 2), the camera's, set at each draw
  const uLens = uniform(1);
  const r = attribute('rad', 'float');
  const depth = max(modelViewMatrix.mul(vec4(positionGeometry, 1)).z.negate(), float(0.05));
  const rKept = max(r, depth.mul(uLens).div(screenSize.y).mul(DRIFT_MIN_PX * 0.5));
  m.positionNode = positionGeometry.add(normalGeometry.mul(rKept.sub(r)));
  const cover = varying(r.div(rKept), 'v_driftCover');
  m.opacityNode = cover;
  m.transparent = true;
  // a thin log is shaded as its average: lit top, shaded underside and the grain's streaks fall within
  // two or three pixels there, and drawn apart they step and dash along it (the lit and the dark side taking turns as
  // the line crosses the pixel rows); so its normal turns toward the sky and its streaks even out as it thins (`far`:
  // all its average at DRIFT_MIN_PX across, its own shading again from 4 px)
  const acrossPx = varying(r.mul(2).mul(screenSize.y).div(depth.mul(uLens)), 'v_driftPx');
  const far = float(1).sub(smoothstep(float(DRIFT_MIN_PX), float(farPx), acrossPx)).mul(Math.max(0, Math.min(1, avg)));
  const P = vec3(positionLocal.z.add(e0), positionLocal.x.add(n0), positionLocal.y);
  const nl = attribute('normal', 'vec3');
  // (site-t2l4) on an end's disc, the end's way out (its rim's own normal is the bark's, for the width kept)
  const capA = attribute('cap', 'float');
  const nlC = mix(nl, attribute('capN', 'vec3'), capA);
  const nTrue = normalize(vec3(nlC.z, nlC.x, nlC.y));
  const nReal = normalize(mix(nTrue, vec3(0, 0, 1), far));
  const uvA = attribute('uv', 'vec2');
  // bleached cottonwood: silver-grey, its checks and grain running along it, the underside darker with the bar's dust;
  // the pile and the head's log a weathered brown (his frame: lit tops 158 to 180 of 255 beside a bar of 140 to 175, the
  // shaded undersides 60 to 85)
  const streak = texture(noise, vec2(uvA.x.mul(1.7), uvA.y.mul(0.07))).r;
  const fine = texture(noise, vec2(uvA.x.mul(5.3), uvA.y.mul(0.9))).g;
  const wood = mix(c3([0.5, 0.48, 0.44]), c3([0.34, 0.29, 0.25]), attribute('warm', 'vec2').x);
  const grain = mix(float(0.7).add(streak.mul(0.35)).add(fine.mul(0.15)), float(0.95), far);
  const underK = mix(float(0.7), float(1), smoothstep(-0.6, 0.2, nReal.z));
  const albBark = OLDWOOD ? wood.mul(grain).mul(underK) : driftBark(noise, uvA, nTrue, normalize(nlC), attribute('warm', 'vec2').x, varying(depth.mul(uLens).div(screenSize.y), 'v_driftMpx'), far).mul(underK);
  // (site-t2l4) end grain: paler than the bark (his frame: the pile's "pale ends"), its rings a centimetre apart and
  // faint, its weathered rim darker; one even tone where the log is thin on screen
  const rho = length(uvA), rings = sin(rho.mul(r.mul(628))).mul(0.5).add(0.5);
  const endC = mix(c3([0.84, 0.8, 0.72]), c3([0.78, 0.69, 0.57]), attribute('warm', 'vec2').x);
  const albEnd = endC.mul(mix(float(0.93).add(rings.mul(0.07)), float(0.96), far)).mul(mix(float(1), float(0.78), smoothstep(0.78, 1, rho)));
  const alb = mix(albBark, albEnd, capA);
  // and the sunlit bar's light thrown back up into the shaded sides and undersides (his frame: undersides 60 to 85 of
  // 255 beside lit tops of 158 to 180; with the hemisphere's fill alone they fell to 5 to 30, near black, on the pile's
  // raised pieces: the proxy's walk of 61538ade); DRIFT_BOUNCE of the sun's light, all of it facing down, half sideways
  const bounce = L.U.sunE.mul(bounceK / Math.PI).mul(float(0.5).sub(nTrue.z.mul(0.5)));
  // (site-mjek) THE LOGS' SHADE ON EACH OTHER: the sun's ray from each point of a log against each other log (its axis
  // as three straight pieces, tapered capsules; Ericson's closest points of two segments), with the sun's penumbra; gone
  // where the log is thin on screen (`far`: shaded as its average). ?driftshade=0: none, as before
  const sunLit = shadeEach ? logsShade(allLines, P, L.U.sun, attribute('warm', 'vec2').y, far) : float(1);
  m.colorNode = alb.mul(attribute('tone', 'float')).mul(lightOn(L, P, nReal, sunLit).add(bounce));
  const mesh = new Mesh(g, m);
  mesh.name = 'wyoming bend drift wood (modelled from his frame)';
  mesh.userData.rest = rest;
  mesh.userData.lines = pileLines;
  // (site-mjek) every log's axis, for drift-shade.ts (none under ?drift=old)
  mesh.userData.allLines = OLD ? [] : allLines;
  mesh.onBeforeRender = (_r: unknown, _s: unknown, camera: { projectionMatrix: { elements: number[] } }) => {
    uLens.value = 2 / camera.projectionMatrix.elements[5];
  };
  return mesh;
}
