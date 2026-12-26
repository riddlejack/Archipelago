// Grass: tufts grown blade by blade from scanned blades and seed heads and photographed (library/make/tufts.py), stood on the ground as
// pictures, two crossed near the eye and one farther off. Each blade in a picture is still green or withered by itself.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, clamp, cos, cross, dot, float, floor, fract, int, ivec2, length, max, min, mix, normalize, oneMinus, property, select, sin, smoothstep, step, texture, textureLoad,
  time, transformNormalToView, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import type { PlantsDoc, Source } from './load';
import { LeafLight, through } from './leaf-light';
import { mulberry, noiseTexture } from './noise';
import { chance, dice } from './pick';
import { BED, GRAVEL, MOWN, ROCK, SAND } from './plant-ground';
import { ABOVE, patches, worn } from './floor';
import { FRONTS, pack, placed, scatter, share, thin, watered, hash2, type Ring, type Shared } from './plant-sward';
import { GREEN, GREY, STRAW, withered } from './grass-colour';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const PX = 512;
/** `rows` up a card, `cards` a tuft, `stretch`: how many times too broad one is drawn, so that fewer close the ground */
export const TUFTS: (Ring & { cards: number; stretch: number })[] = [
  { size: 2, per: 72, rows: [0, 0.35, 0.7, 1], band: [-2, -1, 7, 11], face: 0.12, cards: 2, stretch: 1 },
  { size: 8, per: 34, rows: [0, 0.5, 1], band: [7, 11, 30, 44], face: 0.7, cards: 1, stretch: 1.35 },
  { size: 32, per: 3.2, rows: [0, 1], band: [30, 44, 150, 230], face: 1, cards: 1, stretch: 3.8 },
];

export interface TuftDoc { id: string; name: string; tall: number; wide: number; pictures: number; seeded: number; /** the share of a picture that is grass */ cover: number; files: { colour: string; facts: string } }

/** The pictures of all kinds a world has, a layer each: colour as a share of the usual one with its outline, and which way it faces with what it is. */
export class TuftSheet {
  colour!: THREE.DataArrayTexture;
  facts!: THREE.DataArrayTexture;

  static async load(src: Source, list: TuftDoc[]): Promise<TuftSheet> {
    const s = new TuftSheet(), n = list.reduce((k, t) => k + t.pictures, 0), C = new Uint8Array(PX * PX * 4 * Math.max(1, n)), F = new Uint8Array(PX * PX * 4 * Math.max(1, n));
    let first = 0;
    await Promise.all(list.map(async (t) => {
      const at = first;
      first += t.pictures;
      const [c, f] = await Promise.all([src.bitmap(t.files.colour), src.bitmap(t.files.facts)]);
      const read = (b: ImageBitmap) => { const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; g.drawImage(b, 0, 0); return g.getImageData(0, 0, b.width, b.height).data; };
      const a = read(c), b = read(f), W = PX * t.pictures;
      for (let p = 0; p < t.pictures; p++) for (let y = 0; y < PX; y++) for (let x = 0; x < PX; x++) {
        // the picture's foot is the first row
        const o = ((at + p) * PX * PX + (PX - 1 - y) * PX + x) * 4, i = (y * W + p * PX + x) * 4, j = i + PX * W * 4;
        C[o] = a[i]; C[o + 1] = a[i + 1]; C[o + 2] = a[i + 2]; C[o + 3] = y < 2 || x < 2 || x > PX - 3 ? 0 : a[j];
        F[o] = b[i]; F[o + 1] = b[i + 1]; F[o + 2] = b[i + 2]; F[o + 3] = 255;
      }
    }));
    const make = (d: Uint8Array) => {
      const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, PX, PX, Math.max(1, n));
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    };
    s.colour = make(C);
    s.facts = make(F);
    return s;
  }
}

/** For the swards' table: each row's first picture, how tall and wide it is, and how much of that it covers. */
export function tuftRow(d: PlantsDoc, row: number): [number, number, number, number] {
  const k = d.tuft?.[row] ?? -1, list = d.tufts ?? [];
  if (k < 0 || !list[k]) return [-1, 1, 1, 0.15];
  return [list.slice(0, k).reduce((s, t) => s + t.pictures, 0), list[k].tall, list[k].wide, list[k].cover];
}

export function tuftShape(ring: typeof TUFTS[number]): THREE.BufferGeometry {
  const n = Math.round(ring.per * ring.size ** 2), r = mulberry(ring.size * 7 + 1), at = scatter(n, r), R = ring.rows, vs = R.length * 2 * ring.cards;
  const p = new Float32Array(n * vs * 3), b = new Float32Array(n * vs * 3), q = new Float32Array(n * vs * 4), idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = [r(), r(), r(), r()], o = i * vs;
    for (let v = 0; v < vs; v++) {
      p.set(at.subarray(i * 3, i * 3 + 3), (o + v) * 3);
      q.set(h, (o + v) * 4);
      b.set([R[(v >> 1) % R.length], (v & 1) - 0.5, Math.floor(v / (R.length * 2))], (o + v) * 3);
    }
    for (let c = 0; c < ring.cards; c++) for (let s = 0; s < R.length - 1; s++) { const a = o + (c * R.length + s) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  return pack({ position: [p, 3], blade: [b, 3], rnd: [q, 4] }, idx);
}

/** The pictures hold their scans' own green, on the mean. The ground has that already, as it was seen here: taken twice it is a green no grass has. */
export const EVEN = [1.007, 0.916, 2.10] as const;
export function tuftMaterial(ring: typeof TUFTS[number], S: Shared, sheet: TuftSheet): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), { ground, sky } = S;
  m.userData.snow = 'twigs';
  const vGreen = varyingProperty('vec3', 'vTuftGreen') as N, vStraw = varyingProperty('vec4', 'vTuftStraw') as N, vHead = varyingProperty('vec3', 'vTuftHead') as N;
  const vUV = varyingProperty('vec4', 'vTuftUV') as N, vSide = varyingProperty('vec3', 'vTuftSide') as N, vAlong = varyingProperty('vec4', 'vTuftAlong') as N, vUp = varyingProperty('vec4', 'vTuftUp') as N;
  m.positionNode = Fn(() => {
    const { xz, r, rank } = placed(ring), blade = attribute('blade', 'vec3') as N, t = blade.x, across = blade.y, card = blade.z;
    // the class is asked a step to one side, so that one kind of ground frays into the next
    const row = int(ground.classNode(ground.frayed(xz, r.xy.sub(0.5)))).toVar();
    const T = (k: number) => textureLoad(S.table, ivec2(row, int(k)), int(0)).toVar();
    const A = T(0), B = T(1), C = T(2), D = T(3);
    const n1 = texture(noiseTexture(), xz.div(37)).level(0).toVar(), n2 = texture(noiseTexture(), xz.div(7.3).add(0.4)).level(0).toVar();
    const fed = ground.siteNode(xz).feed.toVar();
    const loose = step(row.toFloat().sub(GRAVEL).abs(), 0.5).toVar(); // among stones grass comes up where silt has settled
    fed.subAssign(loose.mul(smoothstep(0.62, 0.42, n2.b)).mul(0.22));
    watered(row, A, B, C, fed);
    A.y.mulAssign(mix(float(1), smoothstep(0.5, 0.66, n2.b).mul(2.2), loose.mul(oneMinus(smoothstep(0.8, 1, fed)))));

    // tussocks stand apart, each a tuft or three; a turf is closed
    const cell = mix(float(0.24), float(0.52), A.w), line = floor(xz.y.div(cell)), shift = hash2(vec2(line, 17)).x, id = vec2(floor(xz.x.div(cell).add(shift)), line).toVar(), h = hash2(id).toVar();
    const hub = vec2(id.x.sub(shift), line).add(h.xy.mul(0.9).add(0.05)).mul(cell).toVar();
    // (they gather and leave gaps, as each came up from its neighbor's seed: one to every square of a net was a planted field)
    hub.addAssign(texture(noiseTexture(), hub.div(5.3)).level(0).rg.sub(0.5).mul(smoothstep(0.35, 0.7, A.w)).mul(1.15));
    const young = step(0.62, r.z).mul(smoothstep(0.35, 0.6, A.w)).toVar(); // seedlings between them
    const root2 = mix(xz, hub, A.w.mul(mix(float(0.85), float(0.1), young))).toVar();
    // crops stand in rows
    const lane = floor(root2.x.div(max(B.w, 0.05))).add(0.5).mul(B.w).add(r.y.sub(0.5).mul(0.05));
    root2.x.assign(mix(root2.x, lane, step(0.01, B.w)));
    const site = ground.siteNode(root2), lush = max(smoothstep(14, 1.5, site.water).mul(step(row.toFloat().sub(GRAVEL).abs(), 0.5).oneMinus()), smoothstep(0.2, 0.9, fed).mul(0.8)).toVar();
    const g = ground.groundNode(root2), root = vec3(root2.x, g.y, root2.y).toVar(), up = g.up.toVar();
    const to = S.eye.sub(root).toVar(), dist = max(length(to), 0.2).toVar();
    if (ring.size > 16) root.y.addAssign(dist.mul(mix(float(-0.0012), float(0.0014), smoothstep(-0.12, 0.02, to.y.div(dist))))); // far ground is drawn that much off its true height (over the brink of a hill that is looked up at, lower: there grass would stand on air)

    // On stones grass takes hold in patches, thickest where the picture from above saw some green, and toward its rim it is short and sparse: one tuft here and one there is a lawn's weeds
    const under = ground.colourNode(root2).toVar(), held = smoothstep(0.03, 0.17, under.g.sub(max(under.r, under.b)).div(max(under.g, 0.01))).mul(loose).toVar();
    A.y.assign(mix(A.y.mul(mix(float(1), float(0.4), loose)), float(0.62).mul(smoothstep(0.34, 0.56, n2.b.mul(0.5).add(n2.g.mul(0.5)))).add(0.05), held));
    A.w.assign(mix(A.w, float(0.3), held));
    A.x.mulAssign(mix(float(1), held.mul(0.35).add(0.55), loose));

    // how tall it is here, and how broad with that
    const even = smoothstep(0.3, 0.05, A.x), mown = step(row.toFloat().sub(MOWN).abs(), 0.5).toVar();
    const fine = texture(noiseTexture(), root2.div(1.1)).level(0).toVar(), bare = worn(n2, fine).mul(mown).toVar(); // where a lawn is walked on it is thin and low
    const seeded = step(r.w, B.y.mul(mix(float(1.2), float(5), n2.r)).min(0.8)).toVar();
    const high = A.x.mul(1.3).mul(mix(mix(float(0.55), float(1.3), n1.g), float(1), even)).mul(mix(mix(float(0.7), float(0.34), A.w), mix(float(1.3), float(1.65), A.w), mix(r.x, h.x.mul(h.x), A.w.mul(0.85)))).mul(mix(float(1), float(0.55), young)).mul(lush.mul(0.45).add(1)).toVar();
    high.assign(mix(high, A.x.mul(1.05).mul(bare.mul(-0.3).add(1)), mown));
    // (where the mower turns tall grass is run over, bent and cut now and then: it comes down to the lawn over a pace or two, or it stood there as a wall)
    // (each asks to one side and the other, some near and some farther off, so that they come down one by one the nearer they stand)
    const lawn = (x: N): N => step(ground.classNode(x).toFloat().sub(MOWN).abs(), 0.5), beside = (turn: N, far: N): N => { const d = vec2(cos(turn.mul(6.2832)), sin(turn.mul(6.2832))).mul(far).toVar(); return max(lawn(root2.add(d)), lawn(root2.sub(d))); };
    high.mulAssign(oneMinus(beside(r.y, r.x.mul(0.6).add(0.2)).mul(0.62)).mul(oneMinus(beside(r.w.add(0.31), r.x.mul(1.3).add(0.5)).mul(0.45))).max(mown));
    // where people come to look, tall grass is trodden down before them: shin high for five metres, knee high for twelve
    for (let i = 0; i < FRONTS; i++) {
      const v = S.front.element(i), to = root2.sub(v.xy), far = length(to).toVar(), within = smoothstep(0.62, 0.80, dot(to, v.zw).div(far.max(0.1))).max(smoothstep(2.5, 1.5, far));
      high.assign(mix(high, high.min(mix(float(0.24), float(0.52), smoothstep(4, 9, far)).mul(r.x.mul(0.5).add(0.75))), within.mul(smoothstep(16, 11, far)).mul(smoothstep(0.42, 0.62, A.x))));
    }
    const wide = D.z.mul(mix(high.div(D.y).clamp(0.3, 1.7), float(1.4), mown)).mul(ring.stretch).toVar();
    // (seen along the ground such rows run together. Whoever looks down on them, from a height or at a slope, sees between them, and a meadow was corduroy: there each is a tuft no wider than
    // it grew, stands as it likes, and the ground between is turf from above, terrain.ts)
    const square = smoothstep(0.07, 0.24, dot(to, up).div(dist)).mul(ABOVE).toVar();

    // how much of the sward stands here: as many as close it, and none once they are too low to be made out
    const patchy = mix(float(0.55), float(1.4), n1.r).mul(mix(float(0.7), float(1.25), n2.g));
    const full = A.y.mul(mix(patchy, float(1), even)).mul(lush.mul(0.5).add(1)).mul(bare.mul(-0.45).add(1)).toVar();
    // (and where they stand apart, a row of them is a pale dash on bare earth, from wherever it is seen)
    if (ring.size > 2) wide.mulAssign(mix(float(1), float(1 / ring.stretch).mul(mix(float(1), float(0.72), mown)), max(square, smoothstep(0.6, 0.25, full))));
    // (a tuft a hand high is as wide as that: a low broad card, seen from above, is a stroke)
    const low = smoothstep(0.30, 0.14, high).mul(square).toVar();
    wide.assign(mix(wide, wide.min(high.mul(1.7)), low));
    // (in dry country they stand where one stood before and held the soil: in drifts some paces wide, with bare ground of the same width between)
    const drift = smoothstep(0.49, 0.60, n2.r.mul(0.65).add(n1.r.mul(0.35))).toVar();
    const tuft = max(step(h.z, full.mul(mix(float(0.15), float(2.7), drift))), young.mul(mix(float(0.03), float(0.95), drift))).mul(mix(float(0.55), float(1.35), h.x));
    const close = mix(float(1.15), float(1.0), smoothstep(0.1, 0.6, A.w)).mul(ring.cards > 1 ? step(0.01, B.w).mul(0.3).add(1) : 1.2).mul(mown.mul(0.8).add(1)).div(D.w.max(0.04)).div(wide.mul(max(wide.div(ring.stretch), 0.24))).div(ring.per);
    const dens = mix(full, tuft, smoothstep(0.35, 0.75, A.w)).mul(close).mul(site.free).mul(smoothstep(0.35, 0.62, up.y)).mul(step(0.05, site.water)).mul(step(0, D.x)).toVar();
    // (short grass seen from higher up than anybody stands is its own top and nothing else, which the ground has: tufts on that were scratches)
    dens.mulAssign(oneMinus(square.mul(smoothstep(0.24, 0.10, high)).mul(smoothstep(0.25, 0.5, full)).mul(smoothstep(6, 26, dist.add(n2.g.sub(0.5).mul(9))))));
    // (and cut grass is blades only for the first few paces, and then the fleece the ground wears, terrain.ts)
    dens.mulAssign(oneMinus(mown.mul(smoothstep(4, 11, dist.add(n2.g.sub(0.5).mul(3)))).mul(ABOVE)));
    // (and any closed sward from far above: the few tufts still standing there were bright specks on it)
    dens.mulAssign(oneMinus(square.mul(smoothstep(0.3, 0.7, full)).mul(smoothstep(60, 130, dist))));
    if (ground.tide) { // (the class was asked a step to one side, and out there it may be the sea's bed)
      const shore = step(abs(row.toFloat().sub(ROCK)), 0.5).add(step(abs(row.toFloat().sub(SAND)), 0.5)).add(loose).min(1);
      dens.mulAssign(step(0.5, abs(ground.classNode(root2).toFloat().sub(BED))));
      dens.mulAssign(mix(float(1), smoothstep(ground.tide[0], ground.tide[1], g.y), shore));
    }
    const seen = high.mul(S.px).div(dist).toVar(), keep = dens.mul(share(ring, dist)).mul(smoothstep(1.2, 4, seen));
    const shown = clamp(keep.sub(rank).div(0.08), 0, 1).toVar(), tall = high.mul(mix(float(0.5), float(1), shown)).toVar();

    // which way it stands, how it leans, and the wind
    const turn = r.y.mul(6.2832).add(card.mul(1.5708)), any = vec2(cos(turn), sin(turn)), sEye = normalize(vec2(to.z, to.x.negate()));
    const flip = select(dot(any, sEye).lessThan(0), float(-1), float(1)), side2 = normalize(mix(any.mul(flip), sEye, oneMinus(square.mul(0.94)).mul(ring.face))).toVar(), out2 = vec2(side2.y.negate(), side2.x).toVar(); // toward whoever looks
    const gust = S.gust(root2).toVar(), blow = length(sky.wind).add(0.01), push = clamp(blow.div(11), 0.03, 1);
    const flutter = sin(time.mul(r.z.mul(3).add(3.5)).add(r.x.mul(6.28)).add(root2.x)).mul(0.03).mul(push.add(0.25));
    // looked down on, a picture lies back, or it would be seen edge on
    const down = clamp(to.y.div(dist), 0, 1), lie = out2.mul(down.mul(down.mul(0.6).add(0.4)).mul(-0.75).sub(down.mul(low).mul(0.7)));
    const lean = lie.add(any.yx.mul(r.z.sub(0.5).mul(0.5).add(flutter))).add(sky.wind.div(blow).mul(gust.mul(push).mul(0.55))).toVar();
    const bend = t.mul(t).mul(0.65).add(t.mul(0.35)), rise = oneMinus(dot(lean, lean).min(1).mul(0.36).mul(t));
    const along = normalize(vec3(lean.x, 1, lean.y).add(up.mul(0.0))).toVar(), side = vec3(side2.x, 0, side2.y).toVar();
    // its foot follows the slope
    const foot = side.sub(up.mul(dot(side, up))).toVar();
    if (ring.size > 16) { // a far tuft stands for a row of them paces long, and where the ground curves its ends would hang over it: each end asks for its own ground
      const end = across.mul(wide).toVar(), there = ground.groundNode(root2.add(foot.xz.mul(end))).y.sub(g.y).toVar(), most = abs(end).mul(1.2).toVar();
      foot.y.assign(select(abs(end).lessThan(0.05), foot.y, clamp(there, most.negate(), most).div(select(end.lessThan(0), end.min(-0.05), end.max(0.05)))));
    }
    const P = vec3(lean.x.mul(bend), t.mul(rise).sub(0.03), lean.y.mul(bend)).mul(tall).add(foot.mul(across.mul(wide)));

    // colour: what was seen here from above is some green leaves and some straw; both in such shares that their mean is what was seen
    under.mulAssign(float(0.24).div(dot(under, vec3(0.3, 0.6, 0.1)).max(0.24))); // (no grass is as light as the paving or the sand a coarse picture mixed it with: on those it glittered white)
    const lum = dot(under, vec3(0.3, 0.6, 0.1)).toVar();
    under.assign(mix(under, vec3(0.65, 1.02, 0.31).mul(min(lum, 0.10)), smoothstep(0.62, 0.84, under.b.div(max(max(under.r, under.g), 0.004))).mul(oneMinus(loose)))); // (gray is neither leaf nor straw: it is the path beside it, in the same square of the picture)
    const green = vec3(0.65, 1.02, 0.31).mul(min(lum, 0.12)), base = max(mix(under, green, max(C.x, lush.mul(0.55)).mul(mix(float(1), float(0.45), loose))), vec3(0.004)).toVar();
    // in dry country tussock differs from tussock, straw beside grey-green
    base.assign(mix(base, vec3(0.90, 1.06, 0.62).mul(min(lum, 0.13)).mul(1.15), C.z.mul(smoothstep(0.38, 0.62, mix(n1.b, h.x, 0.45))).mul(oneMinus(lush)).mul(oneMinus(B.z)).mul(0.7)));
    base.mulAssign(mix(vec3(1), patches(n2, fine), mown));
    const wild = smoothstep(0.24, 0.45, A.x).mul(oneMinus(B.z)).toVar(), stand = n1.b.mul(0.55).add(n2.b.mul(0.45)).toVar(); // tall grass is many kinds, each in stands of its own: some still green, some red
    const alive = mix(vec3(...GREEN), vec3(...GREY), C.z.mul(1.2).min(1)).toVar();
    const dry = max(withered(base, alive), B.z).mul(oneMinus(lush.mul(0.6))).mul(oneMinus(smoothstep(0.50, 0.64, stand).mul(wild).mul(0.55))).toVar();
    const some = clamp(dry.add(mix(r.w, h.y, A.w.mul(0.6)).sub(0.5).mul(0.55).mul(smoothstep(0, 0.3, dry)).mul(smoothstep(1, 0.7, dry))), 0.02, 0.97).toVar();
    const ratio = vec3(...STRAW).div(alive).toVar(), leaf = base.div(mix(vec3(1), ratio, dry)).toVar();
    const tone = mix(float(0.74), float(1.28), r.x).mul(mix(float(0.84), float(1.18), h.x)).toVar();
    tone.assign(mix(tone, float(1), max(loose.mul(0.65), mown.mul(0.55)))); // (nor does one tuft of a lawn stand out from the next)
    // (seen from above green and withered blades lie side by side as fine as dust, and make the one colour that was measured from there: told apart, whole tufts of either were confetti)
    const calm = square.mul(full.min(1)).mul(0.88).toVar(), one = base.mul(tone.mul(0.95).add(0.12)).toVar(); // (in lightness they do differ: without that a meadow from a few meters up was paint)
    vGreen.assign(mix(leaf.mul(tone), one, calm));
    // (part of the red seen from above was the earth's: withered grass is straw wherever it grows; on dark earth no more than twice as light as that, or it was hail)
    const straw = mix(leaf.mul(ratio), vec3(...STRAW).mul(lum.mul(9).clamp(0.35, 1).mul(0.8)), dry.mul(0.6)).mul(mix(vec3(1), vec3(0.86, 0.62, 0.46), smoothstep(0.47, 0.34, stand).mul(wild).mul(0.75))).toVar();
    vStraw.assign(vec4(mix(straw.mul(tone), one, calm), some));
    // tall grasses of hot country redden as they ripen, one stand before the next
    const rust = smoothstep(0.30, 0.48, A.x).mul(smoothstep(0.36, 0.66, mix(n2.g, h.y, 0.6)));
    vHead.assign(mix(leaf.mul(vec3(1.6, 1.25, 1.5)), straw.mul(mix(vec3(1.02, 0.96, 0.74), vec3(0.96, 0.78, 0.55), rust)), smoothstep(0, 0.45, some)).mul(tone));
    const picture = D.x.add(seeded.mul(2)).add(step(0.5, fract(r.z.mul(7.7).add(card.mul(0.5)))));
    vUV.assign(vec4(select(r.x.greaterThan(0.5), across, across.negate()).add(0.5), t, picture, seen));
    vSide.assign(side.mul(select(r.x.greaterThan(0.5), float(1), float(-1))));
    vAlong.assign(vec4(along, square.mul(full.min(1))));
    // (deep in a closed sward it is dark, and at the foot of a tussock that stands alone in dry country)
    vUp.assign(vec4(up, max(full, A.w.mul(C.z).mul(1.4).min(0.8)).min(1)));
    return select(shown.lessThan(0.004), vec3(root.x, root.y.sub(3), root.z), root.add(P));
  })();

  const pCol = property('vec3', 'tuftCol'), pNor = property('vec3', 'tuftNor'), pAO = property('float', 'tuftAO'), pDead = property('float', 'tuftDead');
  m.colorNode = Fn(() => {
    const uv = vUV.xy.toVar(), layer = int(vUV.z.add(0.5)).toVar();
    const a = texture(sheet.colour, uv).depth(layer).bias(chance.on ? -1.1 : -0.4).toVar(), f = texture(sheet.facts, uv).depth(layer).bias(chance.on ? -1.1 : -0.4).toVar(); // (blades are finer than a dot: the frames of a view, not the picture's small sizes, take their mean)
    // what it is: a stem or a head, or a leaf that withers when its turn comes
    const leafy = smoothstep(0.14, 0.26, f.b), turn = clamp(f.b.sub(0.3).div(0.7), 0, 1), dead = smoothstep(-0.03, 0.03, vStraw.w.sub(oneMinus(turn))).toVar();
    // (a small copy of the picture holds the mean of many blades' turns, and by that mean all of them were green or all withered: from ten meters on a field that is a third straw was a green band. There each has its share of both)
    dead.assign(mix(dead, vStraw.w, smoothstep(190, 45, vUV.w)));
    // (the scan's blades were alive: of the withered ones, and of stems and heads, only light and dark are theirs)
    const own = a.rgb.mul(a.rgb).mul(4).mul(vec3(...EVEN)).toVar(), pale = max(dead, oneMinus(leafy));
    const col = mix(vHead, mix(vGreen, vStraw.rgb, dead), leafy).mul(mix(own, vec3(dot(own, vec3(0.3, 0.6, 0.1))), pale)).toVar();
    // in the picture its own leaves shade its foot; the neighbours do the rest
    const deep = smoothstep(0.02, 0.62, uv.y).toVar();
    // (the light of the sky goes in from above and round from blade to blade: under cloud, where there is no other, a sward is as light as the ground it was measured as)
    // (from above there is no dark foot to make up for its lit tips, and the ground beside it is turf as it was measured)
    pAO.assign(mix(mix(float(1.5), deep.mul(1.45).add(0.45), vUp.w), deep.mul(0.35).add(1.05), vAlong.w));
    // (and where a tuft is a few dots high its dark foot is all one sees of it: on turf that was a dash)
    col.mulAssign(mix(mix(float(1), deep.mul(0.74).add(0.45), vUp.w), mix(deep.mul(0.80).add(0.56), float(1.08), smoothstep(46, 14, vUV.w)), vAlong.w));
    // (a turf too low to be made out is a skin again, as light as the ground it hands over to, and with as much of the sky on it)
    col.mulAssign(mix(mix(vec3(1.06, 1.06, 1.14), vec3(1.06, 1.06, 1.06), dead), vec3(1), smoothstep(1.4, 9, vUV.w).max(vAlong.w).max(oneMinus(vUp.w))));
    const n = f.xy.mul(2).sub(1).toVar(), out = normalize(cross(vSide, vAlong.xyz));
    pNor.assign(normalize(vSide.mul(n.x).add(vAlong.xyz.mul(n.y)).add(out.mul(max(oneMinus(dot(n, n)), 0.01).sqrt()))));
    pNor.assign(normalize(mix(pNor, vUp.xyz, vAlong.w.mul(0.65)))); // (looked down on, a sward takes the light as the turf under it does: by the way each card stands, half of them were black strokes)
    pDead.assign(max(dead, oneMinus(leafy)));
    const lit = thin(sky, S.eye, pNor, vUp.xyz, col, oneMinus(pDead.mul(0.88)), mix(float(0.45), float(0.8), smoothstep(60, 12, vUV.w)), float(1));
    pCol.assign(lit.col);
    pNor.assign(lit.normal);
    // thinner than a pixel it is as faint as it is thin: some frames draw it and some do not (pick.ts)
    const edge = chance.on ? mix(float(0.5), dice(5).mul(0.9).add(0.05), smoothstep(700, 260, vUV.w)) : clamp(vUV.w.div(900), 0.18, 0.5);
    // (a small tuft far off is still a tuft: its foot, where all its blades meet, lets no ground through)
    return vec4(pCol, step(edge, a.a.mul(oneMinus(uv.y).mul(smoothstep(170, 40, vUV.w)).mul(1.1).add(1))));
  })();
  m.alphaTest = 0.5;
  m.userData.tufts = sheet; // for take.ts
  m.normalNode = transformNormalToView(pNor);
  m.roughnessNode = mix(float(0.74), float(0.92), pDead);
  m.metalnessNode = float(0);
  m.setupLightingModel = () => new LeafLight(sky, through(pCol).mul(oneMinus(pDead)).mul(0.6), 0.15) as never; // (in a sward each blade has others before it wherever the light comes in low)
  m.aoNode = pAO;
  return m;
}
