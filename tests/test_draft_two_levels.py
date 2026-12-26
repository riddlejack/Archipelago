"""Two streets on two levels of one bank: a wall parts their tar, no kerb runs on inside it; and no path is painted straight down a cliff."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/levels-');
buildSync({ stdin: { contents: "export { parting, cuts, offCut } from './draft/hold'; export { cutOut } from './draft/roads-tar'; export { without, POINT } from './draft/roads-kerbs'; export { climbable } from './draft/roads-decks'; export { flights, ramped } from './draft/stairs'; export { Field } from './draft/roads-field'; export { Files, Line } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { parting, cuts, offCut, cutOut, without, POINT, climbable, flights, ramped, Field, Files, Line } = await import(dir + '/b.mjs');
// two streets seven metres apart, each eight broad; the ground north of z = 0 lies four metres higher
const way = (z) => ({ line: new Line([-40, z, 40, z]), half: 4, cls: 'residential', out: [0, 0], knots: [], kerbed: true, town: true }), ways = [way(-3.5), way(3.5)];
const n = 128, h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = j + 0.5 - 64 < 0 ? 4 : 0;
const land = { h, n, cell: 1, half: 64 }, walls = parting({ lands: [land] }, ways, new Field(ways, []), { edges: new Files(16) }), cut = cuts(walls);
const out = { walls: walls.length, z: walls[0]?.p.map((p, i) => +(p[1] + walls[0].out[i][1] * 1.05).toFixed(2)), road: walls[0]?.road[3], far: walls[0]?.far[3] };
// one sheet of tar over both, in squares of two metres
const C = 11, at = [], index = [];
for (let j = 0; j <= 8; j++) for (let i = 0; i <= 40; i++) at.push(i * 2 - 40, j * 2 - 8, ...Array(C - 2).fill(0));
for (let j = 0; j < 8; j++) for (let i = 0; i < 40; i++) { const a = j * 41 + i; index.push(a, a + 1, a + 42, a, a + 42, a + 41); }
const left = cutOut(at, index, cut, () => false), area = (l) => { let s = 0; for (let i = 0; i < l.length; i += 3) { const [a, b, c] = [l[i], l[i + 1], l[i + 2]].map((v) => [at[v * C], at[v * C + 1]]); s += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; } return s; };
out.gone = area(index) - area(left); out.long = cut.lines.length / 4;
out.inside = left.filter((v) => offCut(cut, at[v * C], at[v * C + 1]) < cut.bare - 0.05).length;
// a kerb that crosses it is parted there
const p = []; for (let z = -10; z <= 10; z++) p.push(0, z, ...Array(POINT - 2).fill(0));
out.kerbs = without({ p, runs: [[0, 21, 7]], mats: [] }, (x, z) => offCut(cut, x, z) < 1.2).runs;
// a path over a cliff of thirty metres, and one up a steep slope
const road = (cls) => ({ cls, sub: '', p: [0, -40, 0, 40], up: false, deep: false, rail: false, country: true, joins: [{ id: 'a', at: 0 }, { id: 'b', at: 80 }] }), cliff = (x, z) => (z < 0 ? 30 : 0), slope = (x, z) => z * 0.7;
out.paths = climbable([road('path')], cliff).map((r) => [r.p.length, r.joins.length]); out.slope = climbable([road('path')], slope).length; out.street = climbable([road('residential')], cliff).length;
// a footpath over the same bank of four metres gets a flight of steps there, dug to one slope; a street does not, nor a path where nothing may be dug
const bank = () => { const g = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = j + 0.5 - 64 < 0 ? 4 : 0; const at = (x, z) => { const a = Math.min(n - 1.001, Math.max(0, x + 63.5)), b = Math.min(n - 1.001, Math.max(0, z + 63.5)), i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * n + i; return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + n] * (1 - u) + g[k + n + 1] * u) * v; }; return { lands: [{ h: g, n, cell: 1, half: 64 }], ground: at }; };
const climb = (cls, shut = () => false) => { const plot = bank(), all = [{ ...road(cls), w: 2 }]; flights(all, plot, shut); let most = 0; for (let z = -39; z < 39; z += 0.5) most = Math.max(most, Math.abs(plot.ground(0, z + 1) - plot.ground(0, z))); return { cls: all.map((r) => r.cls), most, aside: plot.ground(8, -3), joins: all.flatMap((r) => r.joins.map((q) => q.id)) }; };
out.flight = climb('footway'); out.main = climb('residential'); out.kept = climb('footway', () => true);
// a drive over that bank gets a ramp, and the ground beside it goes back to what it was; not where a greater street's pavement lies
const ramp = (cls, shut = () => false) => { const plot = bank(); ramped([{ ...way(0), line: new Line([0, -40, 0, 40]), half: 2, cls, kerbed: false, roads: [{ r: road(cls), at: 0 }] }], plot, shut); let most = 0; for (let z = -39; z < 39; z += 0.5) most = Math.max(most, Math.abs(plot.ground(0, z + 1) - plot.ground(0, z))); return [most, plot.ground(8, -3)]; };
out.drives = [ramp('service'), ramp('residential'), ramp('service', () => true)];
// ... and so does one whose drop begins at the edge of such a pavement
out.edge = ramp('service', (x, z) => z < -0.3);
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_two_levels():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert out["walls"] == 1 and all(abs(z) < 0.6 for z in out["z"]) and out["road"] > 3.8 and out["far"] < 0.2
    assert 70 < out["gone"] < 130 and out["inside"] == 0
    assert len(out["kerbs"]) == 2 and all(run[2] == 7 for run in out["kerbs"])
    assert out["paths"] == [[4, 1], [4, 1]] and out["slope"] == 1 and out["street"] == 1
    flight = out["flight"]
    assert flight["cls"] == ["footway", "steps", "footway"] and flight["most"] < 0.8 and flight["aside"] == 4 and flight["joins"] == ["a", "b"]
    assert out["main"]["cls"] == ["residential"] and out["main"]["most"] > 3.9 and out["kept"]["cls"] == ["footway"]
    assert out["drives"][0][0] < 0.4 and out["drives"][0][1] == 4 and out["drives"][1][0] > 3.9 and out["drives"][2][0] > 3.9
    assert out["edge"][0] < 1.5 # (it was four)
