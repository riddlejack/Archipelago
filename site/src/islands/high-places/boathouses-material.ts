// What the water's edge is made of, drawn from each face's own measures (uv in metres): weathered boards with
// their seams, grain and knots; shingle in courses and corrugated sheet; dressed stone in blocks with its joints,
// run-off and the dark of the waterline; round timber; the quay's paving. One material for the whole edge.
// Per vertex: `part` (below), `tint` (linear), `habit` (x how silvered the wood is, y the eave's height over the
// wall's foot, z the piece's own seed).
import * as THREE from 'three/webgpu';
import { abs, attribute, clamp, dot, float, floor, fract, fwidth, max, min, mix, normalWorld, positionWorld, sin, smoothstep, step, uv, vec2, vec3 } from 'three/tsl';
import { srgb, type Env } from './light';

/** 1 upright boards, 2 shingle, 4 corrugated sheet, 5 dressed stone, 6 plain, 7 planks lying along u, 8 round
 *  timber, 10 the quay's paving, 11 glass, 12 the pebbles under the water at the wall's foot */
export const PART = { BOARD: 1, SHINGLE: 2, SHEET: 4, STONE: 5, PLAIN: 6, PLANK: 7, PILE: 8, PAVE: 10, GLASS: 11, PEBBLE: 12 } as const;

const hash = (p: any) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));

export function edgeMaterial(env: Env) {
  const part = attribute('part', 'float');
  const tint = attribute('tint', 'vec3');
  const habit = attribute('habit', 'vec3');
  const m = uv();
  const p = positionWorld;
  const is = (k: number) => float(1).sub(step(0.5, abs(part.sub(k))));
  const fu = fwidth(m.x), fv = fwidth(m.y);
  const seed = habit.z;

  // boards a hand wide: `a` across them, `b` along. Each its own shade; a dark seam; grain in long streaks; knots;
  // silvered where the weather reaches, brown under the eave; damp and green at the foot.
  const boards = (a: any, b: any, fa: any, under: any, foot: any) => {
    const BW = 0.155;
    const x = a.div(BW).add(seed.mul(31.0));
    const id = floor(x), f = fract(x);
    const each = hash(vec2(id, floor(seed.mul(57.0))));
    const seamD = min(f, float(1).sub(f)).mul(BW);
    const far = float(1).sub(smoothstep(0.3, 0.85, fa.div(BW)));
    const seam = float(1).sub(smoothstep(0.004, fa.mul(1.4).add(0.009), seamD)).mul(far);
    const grain = env.n(vec2(a.mul(21.0).add(id.mul(1.7)), b.mul(1.25).add(each.mul(9.0)))).r;
    const knot = smoothstep(0.84, 0.9, env.n(vec2(a.mul(19.0).add(id.mul(3.3)), b.mul(7.5))).b);
    const blotch = env.n(vec2(a, b).mul(0.33).add(seed.mul(40.0))).g;
    const silver = mix(srgb(0x74776f), srgb(0xa5a69d), each);
    const amt = clamp(habit.x.mul(mix(0.3, 1.0, under)).mul(mix(0.6, 1.25, blotch)), 0, 1);
    let c: any = mix(tint.mul(mix(0.74, 1.2, each)), silver, amt);
    c = c.mul(mix(0.78, 1.1, grain)).mul(mix(float(1), float(0.6), knot.mul(far)));
    c = mix(c, c.mul(vec3(0.5, 0.6, 0.46)), foot.mul(0.85));
    return c.mul(mix(float(1), float(0.36), seam)).mul(mix(float(0.9), float(1), far));
  };
  const drop = habit.y.sub(m.y); // metres under the eave
  const wallBoards = boards(m.x, m.y, fu, smoothstep(0.05, 1.0, drop), float(1).sub(smoothstep(0.0, 0.75, m.y.add(env.n(m.mul(1.4)).a.mul(0.3)))));
  const planks = boards(m.y, m.x, fv, float(1), float(0));

  // shingle: courses a hand and a half deep, each shingle its own width's shade, the butt's shadow on the course below
  const CH = 0.21;
  const row = floor(m.y.div(CH)), rf = fract(m.y.div(CH));
  const sx = m.x.div(0.13).add(hash(vec2(row, 1.7)).mul(7.0));
  const sEach = hash(vec2(floor(sx), row));
  const sFar = float(1).sub(smoothstep(0.3, 0.9, fv.div(CH)));
  const sGap = float(1).sub(smoothstep(0.004, fu.mul(1.4).add(0.01), min(fract(sx), float(1).sub(fract(sx))).mul(0.13)));
  const moss = smoothstep(0.55, 0.82, env.n(m.mul(0.45).add(seed.mul(13.0))).g);
  let shingle: any = tint.mul(mix(0.7, 1.22, sEach)).mul(mix(0.86, 1.1, env.n(vec2(m.x.mul(3.0), m.y.mul(0.45))).r));
  shingle = shingle.mul(mix(float(1), float(0.5), smoothstep(0.7, 1.0, rf).mul(sFar))).mul(mix(float(1), float(0.6), sGap.mul(sFar)));
  shingle = mix(shingle, srgb(0x4c5a30).mul(mix(0.5, 0.9, sEach)), moss.mul(0.45));

  // corrugated sheet: ribs down the slope, the sheets' laps, rust coming down from them
  const RIB = 0.1;
  const rFar = float(1).sub(smoothstep(0.25, 0.7, fu.div(RIB)));
  const rib = sin(m.x.mul((Math.PI * 2) / RIB)).mul(0.5).add(0.5);
  const lapV = float(1).sub(smoothstep(0.012, fv.mul(1.5).add(0.02), fract(m.y.div(1.9)).mul(1.9)));
  const lapU = float(1).sub(smoothstep(0.012, fu.mul(1.5).add(0.02), fract(m.x.div(0.9)).mul(0.9)));
  const rust = smoothstep(0.56, 0.84, env.n(vec2(m.x.mul(1.3).add(seed.mul(9.0)), m.y.mul(0.22))).b);
  let sheet: any = tint.mul(mix(float(1), mix(float(0.66), float(1.16), rib), rFar)).mul(mix(0.9, 1.08, env.n(m.mul(0.8)).g));
  sheet = mix(sheet, srgb(0x5c4332).mul(mix(0.7, 1.0, rib)), rust.mul(0.55));
  sheet = sheet.mul(mix(float(1), float(0.55), max(lapV, lapU.mul(0.6))));

  // dressed stone: courses a foot high, each block its own length's tone and warmth, pillowed to its joints, the
  // joints dark; rain's run-off down from the coping
  const SH = 0.34, SL = 0.78;
  const sr = floor(m.y.div(SH));
  const bx = m.x.div(SL).add(hash(vec2(sr, 9.1)).mul(5.0));
  const bid = vec2(floor(bx), sr);
  const bEach = hash(bid), bWarm = hash(bid.add(3.7));
  const fy = fract(m.y.div(SH));
  const dTop = float(1).sub(fy).mul(SH), dBot = fy.mul(SH);
  const jd = min(min(fract(bx), float(1).sub(fract(bx))).mul(SL), min(dTop, dBot));
  const jw = max(fu, fv);
  const jFar = float(1).sub(smoothstep(0.3, 0.9, jw.div(SH)));
  const joint = float(1).sub(smoothstep(0.007, jw.add(0.012), jd));
  const relief = env.n(m.mul(5.0).add(bEach.mul(20.0))).b, fine = env.n(m.mul(23.0)).a;
  const tooled = env.n(vec2(m.x.mul(2.5).add(bEach.mul(7.0)), m.y.mul(46.0))).g;
  const run = smoothstep(0.55, 0.85, env.n(vec2(m.x.mul(0.9), m.y.mul(0.12))).r);
  let stone: any = tint.mul(mix(0.68, 1.16, bEach)).mul(mix(vec3(1.07, 1.0, 0.88), vec3(0.93, 1.0, 1.06), bWarm));
  stone = stone.mul(mix(0.84, 1.1, relief)).mul(mix(0.9, 1.07, fine)).mul(mix(float(1), mix(float(0.9), float(1.08), tooled), jFar));
  // each block's upper arris catches the sky, its lower one lies in the joint's shadow
  stone = stone.mul(mix(float(1), float(1.16), float(1).sub(smoothstep(0.012, 0.05, dTop)).mul(jFar))).mul(mix(float(1), float(0.76), float(1).sub(smoothstep(0.012, 0.07, dBot)).mul(jFar)));
  stone = mix(stone, tint.mul(0.24), joint.mul(jFar)).mul(mix(float(1), float(0.7), run.mul(0.7)));

  // round timber: grain up it, checks, the head bleached
  const pg = env.n(vec2(m.x.mul(28.0).add(seed.mul(50.0)), m.y.mul(1.1))).r;
  const check = smoothstep(0.8, 0.86, env.n(vec2(m.x.mul(55.0), m.y.mul(0.45).add(seed.mul(20.0)))).g);
  let pile: any = mix(tint, srgb(0x9a9b92), smoothstep(0.5, 1.9, p.y).mul(habit.x)).mul(mix(0.68, 1.16, pg)).mul(mix(float(1), float(0.55), check));

  // the quay's top: the ground's own yard, so the two read as one from above
  const grit = env.n(p.xz.mul(3.1)).b;
  const patch = env.n(p.xz.mul(0.011)).g.mul(0.4).add(env.n(p.xz.mul(0.05).add(3.7)).r.mul(0.6));
  const pave = mix(srgb(0x8f8a7c), srgb(0xb3ac9c), grit).mul(mix(0.85, 1.0, patch)).mul(mix(0.84, 1.1, env.n(p.xz.mul(13.0)).a)).mul(mix(0.9, 1.06, env.n(p.xz.mul(1.3)).r));

  // the bank's pebbles through clear shallow water: pale, each a few fingers across, greener and dimmer as it deepens
  const pb = env.n(p.xz.mul(17.0)), pb2 = env.n(p.xz.mul(5.0).add(4.1));
  const pebble = mix(srgb(0x86877a), srgb(0xb4b3a4), smoothstep(0.3, 0.7, pb.r)).mul(mix(0.84, 1.08, pb2.g)).mul(mix(float(0.85), float(1), smoothstep(0.35, 0.5, pb.b)))
    .mul(mix(vec3(0.82, 0.9, 0.84), vec3(0.4, 0.58, 0.52), smoothstep(0.0, 0.25, p.y.negate())));

  const plain = tint.mul(mix(0.9, 1.07, env.n(m.mul(9.0)).g));
  let albedo: any = plain;
  albedo = mix(albedo, wallBoards, is(PART.BOARD));
  albedo = mix(albedo, shingle, is(PART.SHINGLE));
  albedo = mix(albedo, sheet, is(PART.SHEET));
  albedo = mix(albedo, stone, is(PART.STONE));
  albedo = mix(albedo, planks, is(PART.PLANK));
  albedo = mix(albedo, pile, is(PART.PILE));
  albedo = mix(albedo, pave, is(PART.PAVE));
  // the waterline: everything that stands in the lake is dark and a little green for a hand or two above it
  const lap = p.y.add(env.n(p.xz.mul(2.3)).r.mul(0.14));
  const wet = float(1).sub(smoothstep(0.03, 0.3, lap));
  albedo = mix(albedo, albedo.mul(vec3(0.4, 0.5, 0.38)), wet.mul(0.9));
  albedo = mix(albedo, pebble, is(PART.PEBBLE));
  // under an eave the wall is in its shadow
  const ao = mix(float(1), mix(float(0.58), float(1), smoothstep(0.0, 0.6, drop)), is(PART.BOARD));
  const glass = mix(vec3(0.02, 0.03, 0.04), (env.uSky as any).mul(0.45), smoothstep(0.0, 0.7, m.y).mul(0.6));
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.colorNode = mix(env.shade(albedo, normalWorld, ao), glass, is(PART.GLASS));
  return mat;
}
