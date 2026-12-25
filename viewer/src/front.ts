// The front of a tower whose windows somebody laid out (kit.py `Front`): piers, bands and glass at three depths. It is all in one flat
// face: where the line of sight meets the piers' plane it goes on to the bands' and then to the glass, and what it meets on the way
// are the cheeks of the piers and the edges of the bands. The sun is followed back the same way, so a deep front has its own shadows.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, clamp, dFdx, dFdy, dot, float, floor, fract, int, ivec2, max, min, mix, normalize, oneMinus, select, sin, smoothstep, step, textureLoad, vec2, vec3 } from './nodes';
import { indoors } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the first stuff that is a front (kit.FRONTS) */
export const FRONTS = 32;
const COLS = 4;

export const frontTable = (rows: number[][]): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Float32Array(rows.length ? rows.flat() : [0, 0, 0, 0]), COLS, Math.max(1, rows.length), THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
};

const h1 = (n: N): N => fract(sin(n.mul(127.1)).mul(43758.5453));
const h2 = (a: N, b: N): N => fract(sin(a.mul(127.1).add(b.mul(311.7))).mul(43758.5453));
const off = (x: N, each: N): N => fract(x.div(each).add(0.5)).sub(0.5).mul(each);
/** The share of a pixel w wide that lies within h of zero, where gaps `of` wide repeat: the mean, once they are finer than a pixel. */
const open = (x: N, h: N, w: N, of: N): N => mix(clamp(h.sub(abs(x)).div(w).add(0.5), 0, 1), h.mul(2).div(of), smoothstep(of.mul(0.4), of.mul(1.1), w));

/** What a front needs of the wall it is on, and what it sets. Call it inside an If of the wall's own shader. */
export function front(at: { table: THREE.Texture; stuff: N; p: N; n: N; T: N; B: N; arc: N; foot: N; sun: N; flat: N; cloud: N; run: N }, set: { col: N; tilt: N; rough: N; metal: N; ao: N; glow: N; sunny: N }): void {
  const { p, n, T, arc } = at, row = int(at.stuff.sub(FRONTS).add(0.5)), read = (c: number): N => textureLoad(at.table, ivec2(int(c), row), int(0));
  const A = read(0).toVar(), G = read(1).toVar(), glass = read(2).toVar(), own = read(3).toVar(), upright = oneMinus(at.flat).toVar();
  const bay = A.x, storey0 = A.z, stone = vec3(set.col).toVar(), bands = select(own.x.lessThan(0), stone, own.rgb).toVar();
  const w = max(abs(dFdx(arc)), abs(dFdy(arc))).max(1e-4).toVar(), wy = max(abs(dFdx(p.y)), abs(dFdy(p.y))).max(1e-4).toVar();
  // which way the count along the wall runs
  const way = select(dFdx(arc).mul(dot(dFdx(p), T)).add(dFdy(arc).mul(dot(dFdy(p), T))).lessThan(0), float(-1), float(1)).toVar();
  const high = p.y.sub(at.foot).sub(G.x).toVar(), lobby = step(high, 0).mul(step(0.5, G.x)).toVar(), storey = select(lobby.greaterThan(0.5), G.x, storey0).toVar(), band = select(lobby.greaterThan(0.5), float(0.7), A.w).toVar();
  // a storey is counted from the middle of its window: y runs from -storey/2 to storey/2, and in a lobby the band is over the glass, not under it
  const lie = select(lobby.greaterThan(0.5), band.negate(), band).mul(0.5).toVar(), floorNo = select(lobby.greaterThan(0.5), float(-1), floor(high.div(storey))).toVar();
  const y = select(lobby.greaterThan(0.5), high.add(G.x), high.sub(floorNo.mul(storey))).sub(storey.mul(0.5)).sub(lie).toVar(), x = off(arc.sub(bay.mul(0.5)), bay).toVar(), bayNo = floor(arc.div(bay)).toVar();
  const hx = bay.sub(A.y).mul(0.5).toVar(), hy = storey.sub(band).mul(0.5).toVar(), deep = G.y, sunk = deep.mul(G.z);

  const look = normalize(cameraPosition.sub(p)).toVar(), lz = max(dot(look, n), 0.1).toVar(), l = vec2(dot(look, T).mul(way), look.y).div(lz).toVar();
  const s = vec2(dot(at.sun, T).mul(way), at.sun.y).div(max(dot(at.sun, n), 0.06)).toVar();
  const xB = x.sub(l.x.mul(sunk)).toVar(), yB = y.sub(l.y.mul(sunk)).toVar(), xG = x.sub(l.x.mul(deep)).toVar(), yG = y.sub(l.y.mul(deep)).toVar(), soft = max(w, 0.02), softY = max(wy, 0.02);
  const past = open(x, hx, w, bay).toVar(), toBand = min(past, open(xB, hx, w, bay)).toVar(), cheek = past.sub(toBand).toVar();
  const hole = min(toBand, open(yB, hy, wy, storey)).toVar(), onBand = toBand.sub(hole).toVar(), toGlass = min(hole, min(open(xG, hx, w, bay), open(yG, hy, wy, storey))).toVar(), edge = hole.sub(toGlass).toVar();
  // and what of each the sun reaches
  const sunB = open(xB.add(s.x.mul(sunk)), hx, soft, bay), sunG = min(open(xG.add(s.x.mul(deep)), hx, soft, bay), open(yG.add(s.y.mul(deep.sub(sunk))), hy, softY, storey));

  const sheets = max(G.w, 1), wide = hx.mul(2).div(sheets).toVar(), xs = xG.add(hx).toVar(), sheet = floor(xs.div(wide)).toVar();
  const bar = smoothstep(wide.mul(0.5), wide.mul(0.12), w).mul(max(clamp(float(0.03).sub(abs(off(xs, wide))).div(w).add(0.5), 0, 1), clamp(float(0.05).sub(hy.sub(abs(yG))).div(wy).add(0.5), 0, 1))).toVar();
  const id = h2(bayNo.mul(sheets).add(sheet).mul(0.731), floorNo.mul(0.377).add(at.foot.mul(0.01))).toVar(), id2 = h1(id.mul(71.3)).toVar(), each = smoothstep(wide.mul(0.9), wide.mul(0.2), max(w, wy)).toVar();
  const glance = oneMinus(clamp(dot(look, n), 0, 1)).pow(5).toVar(), up = yG.div(hy.mul(2)).add(0.5).toVar();
  const blind = step(0.62, id2).mul(step(oneMinus(up), id.mul(0.8).add(0.12))).mul(oneMinus(lobby)).mul(each).toVar(), room = blind.mul(0.42).add(oneMinus(each).mul(0.10)).mul(oneMinus(glance)).toVar();
  const pane = vec3(mix(glass.rgb.mul(0.72).add(0.02), vec3(1), glance)).toVar(), seen = mix(pane, mix(glass.rgb, vec3(0.62, 0.60, 0.55), 0.7).mul(0.55), room).toVar();

  const g = toGlass.mul(upright).toVar(), b = onBand.mul(upright).toVar(), side = cheek.add(edge).mul(upright).toVar();
  const joint = clamp(float(0.012).sub(abs(off(p.y, storey0))).div(wy).add(0.5), 0, 1).mul(smoothstep(0.3, 0.05, wy)).toVar();
  const worn = at.cloud.sub(0.5).mul(0.14).add(1).mul(oneMinus(smoothstep(0.5, 0.9, at.run).mul(0.16))).toVar();
  const wall = stone.mul(worn).mul(oneMinus(joint.mul(0.3))).toVar();
  set.col.assign(mix(mix(mix(wall, bands.mul(worn), b), mix(wall, bands, 0.35).mul(0.86), side), mix(seen, vec3(0.10, 0.10, 0.10), bar), g));
  set.metal.assign(g.mul(oneMinus(room.mul(0.8))).mul(oneMinus(bar.mul(0.6))));
  set.rough.assign(mix(float(0.82), mix(mix(float(0.05), float(0.4), room), float(0.5), bar), g));
  // in a recess there is less of the sky: least at the foot of a pier and under a band
  const corner = min(hx.sub(abs(xG)), hy.sub(yG)).max(0).toVar();
  set.ao.mulAssign(oneMinus(b.mul(smoothstep(0, 0.8, sunk)).mul(0.35)).mul(oneMinus(side.mul(0.35))).mul(oneMinus(g.mul(smoothstep(deep.mul(1.4).add(0.02), 0, corner)).mul(0.35))));
  set.tilt.assign(vec2(select(xG.greaterThan(0), float(-1), float(1)).mul(way).mul(cheek.mul(upright)).mul(2.5), 0).add(vec2(id.sub(0.5), id2.sub(0.5)).mul(0.014).mul(g).mul(each)));
  set.sunny.assign(mix(float(1), mix(sunB, sunG, g.div(g.add(b).max(1e-3))), g.add(b).clamp(0, 1)));
  // after dark four rooms in ten are lit, whole runs of a floor together, and the lobby always
  const run = h2(floor(bayNo.div(4)).mul(0.913), floorNo.mul(0.531).add(at.foot.mul(0.013))), lit = max(step(0.72, run).mul(step(0.25, id)), step(0.86, id2)).toVar();
  const warm = mix(vec3(1, 0.80, 0.55), vec3(0.86, 0.93, 1), step(0.55, h1(run.mul(37)))).toVar();
  // (from farther off the sheets run together, and the floors that are lit still stand out: with one mean for all, a tower was a tan sheet at night)
  const floors = smoothstep(storey0.mul(1.1), storey0.mul(0.4), max(w.mul(0.5), wy)).toVar(), afar = mix(float(0.24), step(0.72, run).mul(0.62).add(0.07), floors);
  set.glow.assign(warm.mul(max(mix(afar, lit.mul(id.mul(0.7).add(0.45)), each), lobby)).mul(indoors).mul(g).mul(oneMinus(bar)).mul(up.mul(0.5).add(0.45)).mul(0.55));
}
