"""A rough draft's kerbs don't run into a bite and out again, what is paved round a bend doesn't fold over itself, and quays leave room for streets."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/kerbs-');
buildSync({ stdin: { contents: "export { bitten, setts } from './draft/roads-kerbs'; export { Line } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { bitten, setts, Line } = await import(dir + '/b.mjs');
// the tar lies below z = 0, and in a bite `wide` across and `deep` into the pavement
const edge = (wide, deep) => {
  const p = [];
  for (let x = -10; x < -wide / 2; x++) p.push([x, 0]);
  for (let z = 0; z < deep; z++) p.push([-wide / 2, z]);
  for (let x = -wide / 2; x <= wide / 2; x++) p.push([x, deep]);
  for (let z = deep - 1; z >= 0; z--) p.push([wide / 2, z]);
  for (let x = wide / 2 + 1; x <= 10; x++) p.push([x, 0]);
  const x = p.map((q) => q[0]), z = p.map((q) => q[1]), at = (v, i) => v[Math.min(v.length - 1, Math.max(0, i))], ox = [], oz = [];
  p.forEach((_, i) => { const a = at(x, i + 1) - at(x, i - 1), b = at(z, i + 1) - at(z, i - 1), l = Math.hypot(a, b) || 1; ox.push(-b / l); oz.push(a / l); });
  bitten(x, z, ox, oz, false, 1, (a, b) => (b < 0 || (Math.abs(a) < wide / 2 && b < deep) ? -0.5 : b < 0.1 ? 0 : 0.5));
  return Math.max(...z);
};
const out = { p: [], runs: [], mats: [] };
setts([{ line: new Line([0, 0, 40, 0, 40, 40]), half: 2.5, roads: [{ r: { said: new Set() } }], seed: 0.5 }], { setts: 2, kerb: [0, 0, 0], tint: [[0, 0, 0]] }, 512, out, () => 0);
const P = []; for (let o = 0; o < out.p.length; o += 11) P.push([[out.p[o], out.p[o + 1]], [out.p[o] + out.p[o + 2] * out.p[o + 4], out.p[o + 1] + out.p[o + 3] * out.p[o + 4]]]);
console.log(JSON.stringify({ bite: edge(4, 2), alley: edge(4, 8), broad: edge(10, 2), stones: P }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_bite_is_closed_and_stones_wait_in_the_corner_of_a_bend():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert out["bite"] < .1 and out["alley"] == 8 and out["broad"] == 2  # an alley's mouth stays open, and so does a bay
    for side in (0, 1):  # neither edge ever turns back
        e = [p[side] for p in out["stones"]]
        assert all(b[0] >= a[0] - .2 and b[1] >= a[1] - .2 for a, b in zip(e, e[1:]))


BANK = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/bank-');
buildSync({ stdin: { contents: "export { yielding } from './draft/roads-decks';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { yielding } = await import(dir + '/b.mjs');
// water from z = 0 on, twenty metres of it; a street eight metres wide along its bank, and one that leads down to it
const n = 128, half = 64, go = (road) => {
  const h = new Float32Array(n * n).fill(3), wet = new Uint8Array(n * n), level = new Float32Array(n * n).fill(NaN);
  for (let j = 64; j < 84; j++) for (let i = 0; i < n; i++) { wet[j * n + i] = 1; h[j * n + i] = -2; level[j * n + i] = 0; }
  const p = Array.from({ length: 41 }, (_, i) => [i - 20, 0]), walls = [{ p, n: p.map(() => [0, -1]), low: p.map(() => 0), top: p.map(() => 3) }];
  yielding([{ cls: 'residential', w: 8, p: road, up: false, deep: false, rail: false }], { shore: { wet, level, walls, firm: null }, lands: [{ half, n, h }] });
  return { wall: walls[0].p[20][1], dry: !wet[64 * n + 64], h: h[64 * n + 64], beyond: wet[68 * n + 64] };
};
console.log(JSON.stringify({ along: go([-50, -4.5, 50, -4.5]), away: go([-50, -20, 50, -20]), down: go([0, -50, 0, -1]) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_quay_gives_way_to_the_street_along_it():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", BANK, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert 1.8 < out["along"]["wall"] < 2.4 and out["along"]["dry"] and out["along"]["h"] == 3 and out["along"]["beyond"]
    for other in ("away", "down"):  # one that keeps its distance, or ends at the water, moves nothing
        assert out[other]["wall"] == 0 and not out[other]["dry"]


TRODDEN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/kerbs-');
buildSync({ stdin: { contents: "export { trodden } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { trodden } = await import(dir + '/b.mjs');
const way = (cls, stone, long, z) => ({ props: { subtype: 'road', class: cls, road_surface: [{ value: stone, between: null }] }, p: [Float64Array.of(0, z, long, z)] }), of = (...segment) => trodden({ map: { segment } });
console.log(JSON.stringify([
  of(way('pedestrian', 'sett', 300, 0), way('pedestrian', 'paving_stones', 60, 9), way('residential', 'paving_stones', 900, 20)), // Troyes: the walked streets have the say
  of(way('pedestrian', 'paving_stones', 400, 0), way('living_street', 'sett', 200, 9)), // Bordeaux
  of(way('residential', 'sett', 300, 0), way('pedestrian', 'paving_stones', 90, 0)), // hardly a walked one: all lanes
  of(way('pedestrian', 'sett', 120, 0), way('residential', 'paved', 900, 0)), // too little told
]));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_an_old_town_is_laid_with_what_most_of_its_walked_streets_are():
    out = subprocess.run(["node", "--input-type=module", "-e", TRODDEN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout
    assert json.loads(out) == [3, 6, 3, 0]


CORNER = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/corner-');
buildSync({ stdin: { contents: "export { waysOf, knotsOf } from './draft/roads-net'; export { Field } from './draft/roads-field';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { waysOf, knotsOf, Field } = await import(dir + '/b.mjs');
const out = {};
for (const deg of [30, 40, 50, 60, 75, 90]) {
  const a = (deg * Math.PI) / 180, road = (p, w, name, i) => ({ cls: 'residential', w, p, name, joins: [], said: new Set(), kerbed: true, seed: i / 7 });
  const ways = waysOf([road([-90, 0, 90, 0], 8, 'a', 1), road([0, 0, 80 * Math.cos(a), 80 * Math.sin(a)], 5.2, 'b', 2)], () => null), f = new Field(ways, knotsOf(ways, 512));
  const near = (x, z) => Math.max(-0.2, f.read(x, z)); // (how deep inside the tar is all one)
  let jump = 0;
  // over the paving in the tip: how much the way to the tar changes in a step of 0.2 m, which can be no more than the step
  for (let x = 2; x < 40; x += 0.2) for (let z = 3; z < 20; z += 0.2) { const v = near(x, z), e = near(x + 0.2, z), s = near(x, z + 0.2); if (Math.min(v, e, s) < 1.5) jump = Math.max(jump, Math.abs(v - e), Math.abs(v - s)); }
  out[deg] = jump;
}
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_kerb_between_two_streets_has_no_jump_at_any_angle():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", CORNER, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert max(out.values()) < .5, out
