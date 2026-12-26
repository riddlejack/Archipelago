"""The body of a Gothic church and the crowns of famous towers in a rough draft."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/cathedral-');
buildSync({ stdin: { contents: "export * from './draft/belfries'; export * from './draft/cathedral'; export { raiseWest } from './draft/westfront'; export { Mesh } from './draft/houses-mesh';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { belfries, belfry, dressed, raiseWest, Mesh } = await import(dir + '/b.mjs');
const box = (x, z, q, foot, eave, rise, roof, hung, w = q) => {
  const r = [x - q, z - w, x - q, z + w, x + q, z + w, x + q, z - w], edges = [0, 1, 2, 3].map((i) => { const a = [r[i * 2], r[i * 2 + 1]], b = [r[(i * 2 + 2) % 8], r[(i * 2 + 3) % 8]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x: a[0], z: a[1], dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L, L, beside: -1e9, ga: 0, gb: 0, room: 9 }; });
  return { rings: [r], edges, x, z, area: 4 * q * w, base: 0, ground: 0, foot, eave, rise, roof, hung, use: 'church', far: 0, way: [1, 0], facts: new Float32Array(72).fill(0.8) };
};
const reach = (M) => { let low = 1e9, high = -1e9; for (let i = 1; i < M.P.n; i += 3) { low = Math.min(low, M.P.a[i]); high = Math.max(high, M.P.a[i]); } return [low, high]; };
// Strasbourg as the map has it: a block, a slab that hangs in the air, a spire in five slices, a scrap as high as the whole, and a nave behind an aisle
const block = box(0, 0, 9, -0.4, 66, 0, 'flat', false), slab = box(0, 0, 6.8, 102, 104, 0, 'flat', true), slices = [5.6, 4.4, 3.3, 2.2, 1.2].map((q, i) => box(0, 0, q, 104 + 6 * i, 110 + 6 * i, 0, 'flat', true)), scrap = box(20, 30, 1.2, -0.4, 134, 0, 'flat', false);
const nave = box(0, 50, 8, -0.4, 30, 10, 'gabled', false, 28), aisle = box(14, 50, 6, -0.4, 12, 0, 'flat', false, 28);
for (const h of [block, slab, nave, aisle]) h.facts[3] = 19;
const all = [block, slab, ...slices, scrap, nave, aisle];
belfries(all, 'FR', 48.5818, 7.7511);
const M = new Mesh(), top = belfry(M, slab, slab.belfry), east = nave.edges.findIndex((e) => -e.dz > 0.9), N = new Mesh();
dressed(N, nave, east, 30, () => 30, false);
// Prague: a tower with a thin core that ends in a pyramid; and the same in France
const helm = (cc, lat, lon) => { const shaft = box(0, 0, 4.8, -0.4, 58, 0, 'flat', false), core = box(0, 0, 3.3, 20, 58, 22, 'pyramidal', true); belfries([shaft, core], cc, lat, lon); const m = new Mesh(); return { form: core.belfry?.helm?.form ?? null, y: core.belfry?.helm?.y, wide: core.belfry?.helm?.on[4], tip: belfry(m, core, core.belfry), n: m.I.n / 3 }; };
const spain = [box(0, 0, 8, -0.4, 88, 0, 'flat', false), box(0, 40, 9, -0.4, 40, 0, 'flat', false)]; belfries(spain, 'ES', 37.0, -3.0);
// a nave behind two towers: one front with three doors, the middle one the widest, over it a rose; and Delft's tower in its three stones
const pair = [-11, 11].map((z) => box(0, z, 6, -0.4, 62, 0, 'flat', false)), body = box(44, 0, 38, -0.4, 34, 10, 'gabled', false, 9); for (const h of [...pair, body]) h.facts[3] = 19;
belfries([...pair, body], 'FR', 49.2539, 4.0341);
const F = new Mesh(); if (body.west) raiseWest(F, body.west);
const kerk = [box(0, 0, 6, -0.4, 70, 0, 'flat', false), box(0, 0, 4, 70, 85, 24, 'pyramidal', true), box(0, 40, 14, -0.4, 14, 12, 'gabled', false, 34)]; for (const h of kerk) h.facts.set([0.4, 0.15, 0.1, 16]); belfries(kerk, 'NL', 52.0123, 4.3609);
const west = body.west && { doors: body.west.doors, rose: body.west.gap.rose, out: -body.west.dz, top: reach(F)[1], n: F.I.n / 3 }, delft = kerk.map((h) => [h.eave, h.facts[0], h.belfry?.dial]);
console.log(JSON.stringify({ west, delft, left: all.length, scrap: scrap.eave, foot: slab.foot, rise: slab.rise, open: slab.belfry?.open, top, bare: Math.min(...nave.gothic.bare[east]), windows: reach(N), dressing: N.I.n / 3, prague: helm('CZ', 50.0877, 14.4229), france: helm('FR', 47, 3), spain: spain[0].belfry ?? null }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_cathedral():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert got["left"] == 5 and got["scrap"] < 10  # five slices are one spire, and no scrap is as high as the whole
    assert 65 < got["foot"] < 67 and 37 < got["rise"] < 39 and got["open"] == "stone"  # what hung in the air stands on the roof, and its tip is at the true 142 m, not at the 134 of the map
    assert 133 < got["top"] < 144
    assert 12 <= got["bare"] < 13 and got["windows"][0] > 9 and got["windows"][1] > 31  # its windows begin over the aisle's roof, pinnacles stand over its eaves
    assert 1500 < got["dressing"] < 9000
    assert got["prague"]["form"] == "turrets" and got["prague"]["wide"] > 4.7 and got["prague"]["y"] == 58 and 80 < got["prague"]["tip"] < 84 and got["prague"]["n"] < 9000
    assert got["france"]["form"] is None and got["spain"] is None
    west, delft = got["west"], got["delft"]
    middle, *sides = west["doors"]
    assert west["out"] == -1 and middle["half"] > 1.3 * sides[0]["half"] and {round(d["u"]) for d in sides} == {-11, 11}  # the widest door stands in the middle
    assert 3.5 < west["rose"] < 5 and 40 < west["top"] < 50 and west["n"] < 16000
    assert .44 < delft[0][0] / 109 < .46 and .3 < delft[0][1] < .36  # brown brick up to under half of its height
    assert delft[1][2]  # and the dial over that
