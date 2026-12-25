"""A draft's town past its near mile (viewer/src/draft/afield.ts, run by node): blocks for the map's outlines, and its bridges."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

VIEWER = Path(__file__).parent.parent / "viewer"

RUN = """
import { createRequire } from 'node:module';
const [,, viewer, dir] = process.argv, { buildSync } = createRequire(viewer + '/x.js')('esbuild');
globalThis.self = globalThis; globalThis.location = new URL('http://x/');
buildSync({ stdin: { contents: "export { EACH, afield, crossings } from './draft/afield'; export { doorsteps } from './draft/bare';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { EACH, afield, crossings, doorsteps } = await import(dir + '/b.mjs');
// level ground with a river 80 m wide and 6 m deep that runs north to south
const ground = (x) => Math.abs(x) < 40 ? -6 : 0, frame = { corner: [0, 0] };
const road = (z, flags) => ({ kind: 2, p: [[-90, z, 90, z]], props: { subtype: 'road', class: 'primary', ...(flags && { road_flags: JSON.stringify([{ values: ['is_bridge'], between: flags }]) }) } });
const cut = (a) => Array.from({ length: a.length / EACH }, (_, i) => Array.from(a.slice(i * EACH, (i + 1) * EACH)));
const spans = (z, flags) => cut(crossings({ ground, frame, map: { segment: [road(z, flags)] } }, 512, 1800));
// twenty near houses of 10 by 10 m, 6 to 10 m high
const S = 64, facts = new Float32Array(20 * S), near = new Float32Array(20 * 8);
for (let i = 0; i < 20; i++) { facts.set([0.4, 0.2, 0.1, 0, 0.1, 0.1, 0.1], i * S); facts[i * S + 32] = 0; facts[i * S + 33] = 6 + i * 0.2; near.set([0, 0, 0, 0, 0, 12, 10, 12], i * 8); }
const house = (id, x, p) => ({ id, kind: 3, p: [p.map((v, k) => v + (k % 2 ? 0 : x))], props: {} }), box = [0, 0, 10, 0, 10, 10, 0, 10], ell = [0, 0, 30, 0, 30, 10, 10, 10, 10, 30, 0, 30];
const town = (seen, tall = []) => cut(afield({ ground, frame }, new Set(), seen, facts, S, near, tall, 1800, 4090) ?? []);
// a house of 10 m between a street at 5 m and a park at 1 m: the survey's guess runs straight from the one to the other, from a step before the wall
const n = 64, h = new Float32Array(n * n).map((_, o) => { const x = o % n; return x < 26 ? 5 : x > 41 ? 1 : 5 - (4 * (x - 26)) / 15; });
doorsteps({ h, n, half: 32, cell: 1 }, [{ kind: 3, p: [[-4, -20, 8, -20, 8, 20, -4, 20]], props: {} }]);
console.log(JSON.stringify({ walk: Array.from(h.slice(32 * n + 20, 32 * n + 30)), park: h[32 * n + 45], bridge: spans(800, [0.2, 0.8]), none: spans(800), close: spans(100, [0.2, 0.8]),
  box: town([house(1, 2000, box)]), ell: town([house(2, 2000, ell)]), outside: town([house(3, 100, box), house(4, 5000, box)]), tower: town([house(5, 2000, box)], [{ x: 2005, z: 5, r: 20 }]) }));
"""


@pytest.fixture(scope="module")
def got(tmp_path_factory):
    if not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    at = tmp_path_factory.mktemp("beyond")
    (at / "run.mjs").write_text(RUN)
    r = subprocess.run(["node", at / "run.mjs", VIEWER, at], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_a_bridge_reaches_both_banks_on_legs(got):
    slabs = [b for b in got["bridge"] if b[4] > b[3] * 0.2 and b[5] < 1]
    legs = [b for b in got["bridge"] if b[5] >= 1]
    assert min(b[0] - b[3] for b in slabs) < -50 and max(b[0] + b[3] for b in slabs) > 50
    assert all(-0.5 < b[1] < 0.6 for b in slabs), "level with the streets at its ends, not down in the river"
    assert legs and all(b[1] == -6 and b[1] + b[5] < 0 for b in legs)


def test_only_what_the_map_calls_a_bridge_and_nothing_near(got):
    assert got["none"] == [] == got["close"]


def test_a_house_becomes_a_block_of_its_own_size_as_high_as_its_like(got):
    [b] = got["box"]
    assert abs(b[0] - 2005) < 0.1 and abs(b[2] - 5) < 0.1 and abs(b[3] * b[4] * 4 - 100) < 1
    assert 4 < b[5] + b[6] < 12


def test_a_crooked_outline_becomes_several(got):
    assert len(got["ell"]) >= 2
    assert abs(sum(b[3] * b[4] * 4 for b in got["ell"]) - 500) < 75


def test_what_is_told_elsewhere_is_left_out(got):
    assert got["outside"] == [] == got["tower"]


def test_a_pavement_does_not_tip_toward_the_door(got):
    assert all(4.4 < y <= 5.01 for y in got["walk"][:8]), "level up to the wall, where the survey only guessed"
    assert got["park"] == 1
