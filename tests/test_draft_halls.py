"""The town halls of Italy's free towns in a rough draft: windows of two or three lights and none behind the tower, a foot of stone in Siena, an open chapel, every face outward."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/halls-');
buildSync({ stdin: { contents: "export { raise } from './draft/houses-raise'; export { Mesh } from './draft/houses-mesh'; export { bodied, castled, towered, shaft } from './draft/palaces'; export { hides, floorsOf, wayOf } from './draft/moots'; export { HALLS, recall } from './draft/moots-known'; export { Frame } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { bodied, raise, Mesh, castled, towered, shaft, hides, floorsOf, wayOf, HALLS, recall, Frame } = await import(dir + '/b.mjs');
const box = (x, z, w, d) => [x, z, x, z + d, x + w, z + d, x + w, z], own = { family: 'town house', use: 'house', where: 'centre', share: 1, facts: Array.from({ length: 72 }, (_, i) => (i === 3 ? 16 : 0.3)), items: [], front: [0, 0, 0, 0, 0], side: [0, 0, 0, 0, 0], back: [0, 0, 0, 0, 0], bay: 3, storey: 3.2 };
const lot = (name, ring, told, more = {}) => ({ rings: [ring], x: (ring[0] + ring[4]) / 2, z: (ring[1] + ring[5]) / 2, area: (ring[4] - ring[0]) * (ring[5] - ring[1]), s: { props: { '@name': name, class: more.cls ?? '', height: told } }, seed: 7, far: 0, use: 'civic', told, floors: 0, from: 0, rise: 0, roof: null, part: false, group: name, ...more });
const town = (lat, lon) => built([lot('Palazzo Pubblico', box(0, -20, 44, 20), 25), lot('Torre', box(0.5, -7, 7, 7), 80, { part: true, use: 'church', group: 'T' }), lot('Palazzo Vecchio', box(200, 0, 40, 40), 38), lot('', box(202, 2, 8, 8), 94, { part: true, use: 'church', group: 'Palazzo Vecchio', from: 38 }), lot('', box(2, -5.5, 4, 4), 88, { part: true, use: 'church', group: 'T', from: 70 }), lot('Cappella', box(-1, 0.2, 7, 9), 6, { part: true, use: 'church', cls: 'chapel' }), lot('Cappella', box(-1, 0.2, 7, 9), 10, { part: true, use: 'church', cls: 'chapel', from: 6, roof: 'gabled' })], lat + 0.012, lon); // (a street away from the halls that are known one by one)
// each of those: a block where it stands, its towers, and what lies before its door
const famous = (hall) => {
  const f = new Frame(...hall.at), way = ((hall.fronts?.[0].faces ?? 315) * Math.PI) / 180, turned = ([x, z], w, d) => [[-w, -d], [-w, d], [w, d], [w, -d]].flatMap(([u, o]) => [x + (Math.cos(way) * u - Math.sin(way) * o) / 2, z + (Math.sin(way) * u + Math.cos(way) * o) / 2]);
  const of = (name, at, w, d, told, more) => { const l = lot(name, turned(at, w, d), told, more); return Object.assign(l, { x: at[0], z: at[1], area: w * d }); };
  const more = recall([], f).map((s) => ({ ...lot('', s.p[0], s.props.height), x: s.p[0].reduce((a, b, i) => a + (i & 1 ? 0 : b), 0) / (s.p[0].length / 2), z: s.p[0].reduce((a, b, i) => a + (i & 1 ? b : 0), 0) / (s.p[0].length / 2), area: 90, s }));
  return built([of('Palazzo Pubblico', [0, 0], 36, 30, 20), ...(hall.bells ?? []).map((b) => of('Torre', f.plan(...b.at), 7, 7, b.tip, { part: true, group: 'T' })), ...more], ...hall.at, f);
};
const built = (all, lat, lon, frame = new Frame(lat, lon)) => {
  const kit = { cc: 'IT', rc: 'IT-52', houses: [own] };
  towered(all, { old: true, kit, frame }, 14);
  const made = all.map((l) => {
    const p = l.rings[0], k = castled(own, kit, l.fort), edges = Array.from({ length: p.length / 2 }, (_, q) => q * 2).map((i) => { const j = (i + 2) % p.length, L = Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); return { x: p[i], z: p[i + 1], dx: (p[j] - p[i]) / L, dz: (p[j + 1] - p[i + 1]) / L, L, face: 3, beside: -1e9, ga: 0, gb: 0, room: 9, gap: 20, shops: 0, shop: 0 }; });
    return { rings: l.rings, edges, x: l.x, z: l.z, area: l.area, base: 0, ground: 0, eave: l.fort.is === 'tower' ? shaft(l.fort, l.area) : l.told - 0.45, rise: 0, foot: l.from || -0.4, hung: l.from > 0, floors: 0, roof: 'flat', kit: k, facts: Float32Array.from(k.facts), seed: 7, far: 0, use: k.use, dome: '', fort: l.fort, open: false, afloat: null, stacks: 0, way: [1, 0] };
  });
  for (const h of made) if (h.fort.is === 'body') hides(h, made);
  const M = new Mesh(); for (const h of made) raise(M, h);
  let wrong = 0; const glass = [], P = M.P.a, N = M.N.a, I = M.I.a, K = M.K.a;
  for (let t = 0; t < M.I.n; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], u = [0, 1, 2].map((q) => P[b + q] - P[a + q]), v = [0, 1, 2].map((q) => P[c + q] - P[a + q]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n); if (l > 1e-5 && (n[0] * N[a] + n[1] * N[a + 1] + n[2] * N[a + 2]) / l < 20) wrong++;
    if (K[I[t]] === 11) glass.push([P[a], P[a + 1], P[a + 2]]);
  }
  const front = glass.filter((q) => q[2] > -1 && q[2] < 0.01);
  return { tips: all.map((l) => l.fort.tip), forts: all.map((l) => l.fort?.is), houses: M.count, walls: M.rows.n / 16 - 1, wrong, triangles: M.I.n / 3, left: Math.min(...front.map((q) => q[0])), high: Math.max(...front.map((q) => q[1])), low: Math.min(...front.map((q) => q[1])), stone: M.facts.a[3 + M.facts.n / M.count] };
};
const wing = lot('', box(20, 20, 13, 13), 27); wing.s.props.height = null; // (a wing nobody measured)
const vecchio = bodied(lot('Palazzo Vecchio', box(0, 0, 78, 78), 0), [lot('Torre di Arnolfo', box(0, 0, 8.7, 8.7), 94), wing], true);
console.log(JSON.stringify({ vecchio, famous: HALLS.map((h) => ({ want: h.bells?.[0].tip, ...famous(h) })), siena: town(43.3186, 11.3317), florence: town(43.7698, 11.2556), rows: floorsOf(0, 24.6), hut: floorsOf(0, 7).floors, plain: wayOf(44.49, 11.34) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_halls():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    print(out)
    siena, florence = out["siena"], out["florence"]
    assert siena["forts"] == florence["forts"] == ["body", "tower", "body", "tower", "chapel"]  # the chapel's two parts are one hall, and the stage on the tower is of its own crown
    assert siena["tips"] == [0, 88, 0, 94, 10]  # (and a tower that stands on its hall's roof is one too: Florence)
    assert siena["houses"] == 9 and florence["houses"] == 5  # brick on a foot of its own stone and with heads of white stone on its towers, and stone all over
    assert siena["wrong"] == florence["wrong"] == 0
    assert siena["walls"] <= 8  # those of the towers: what hangs on a house's wall, machines and washing, asks for a row
    assert siena["left"] > 7.5 and siena["high"] < 23.6 and siena["low"] > 9  # none behind the tower or in the corbels, and none of these in the foot
    assert abs(out["rows"]["first"] - 9.3) < 0.4 and out["rows"]["floors"] == 2 and out["hut"] == 1 and out["plain"] == "plain"
    assert 36 < out["vecchio"] < 43  # told from its tower's 94 meters, not from the wing
    assert siena["triangles"] < 110000
    assert {k for h in out["famous"] for k in h["forts"]} >= {"body", "tower", "fan", "basin", "giant"}
    for hall in out["famous"]:
        assert hall["wrong"] == 0, hall  # clocks, giants, lanterns, steps and fountains too
        assert hall.get("want") is None or hall["want"] in hall["tips"], hall
