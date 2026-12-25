"""Where water meets the land beside it in a rough draft (viewer/src/draft/brims.ts, run by node)."""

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
buildSync({ stdin: { contents: "export * from './draft/brims';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { banked, brim, shored, terraced } = await import(dir + '/b.mjs');
const n = 64, half = 32, slope = 0.2, hill = () => new Float32Array(n * n).map((_, o) => 20 - (o % n) * slope), at = (i, j) => j * n + i;
// a brook three cells wide that runs across a slope that falls to the east, and was told a meter too high
const f = new Float32Array(n * n).fill(NaN), h = hill();
for (let j = 0; j < n; j++) for (let i = 27; i < 36; i++) f[at(i, j)] = h[at(31, j)] + 1;
banked(f, h, n, (o) => (Math.abs((o % n) - 31) < 2 ? 2 : 0));
// a pool of ten by ten on the same slope
const pool = [Float64Array.from([-5, -5, 5, -5, 5, 5, -5, 5])], back = [Float64Array.from([-5, -5, -5, 5, 5, 5, 5, -5])], cut = hill(), y = brim(pool, cut, half, n);
terraced(pool, y, cut, half, n);
// a lake at 10 m, its shore half a meter to one meter too low to the west and a real drop of eight meters to the east
const lake = new Float32Array(n * n).map((_, o) => (o % n < 32 ? 9.2 : 2)), level = new Float32Array(n * n).fill(10), wet = (o) => { const i = o % n, j = Math.floor(o / n); return i > 20 && i < 40 && j > 20 && j < 40; };
shored(lake, level, n, wet, () => true);
console.log(JSON.stringify({ brook: f[at(31, 32)], lower: h[at(33, 32)], upper: h[at(29, 32)], y, around: brim(back, hill(), half, n), low: hill()[at(38, 32)], high: hill()[at(25, 32)],
  west: cut[at(25, 32)], far: cut[at(20, 32)], was: hill()[at(20, 32)], bank: Array.from(lake.slice(at(8, 30), at(21, 30))).reverse(), drop: lake[at(41, 30)] }));
"""


@pytest.fixture(scope="module")
def got(tmp_path_factory):
    if not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    at = tmp_path_factory.mktemp("brims")
    (at / "run.mjs").write_text(RUN)
    r = subprocess.run(["node", at / "run.mjs", VIEWER, at], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_a_brook_on_a_slope_lies_as_low_as_its_lower_bank(got):
    assert got["lower"] - .1 < got["brook"] < got["lower"] + .15 < got["upper"]


def test_a_pool_on_a_slope_is_as_high_as_its_lower_side_whichever_way_its_outline_runs(got):
    assert abs(got["y"] - got["low"]) < .5 and got["y"] == got["around"]


def test_and_has_a_terrace_cut_into_the_hill(got):
    assert got["west"] == pytest.approx(got["y"] + .12, abs=.01) and got["west"] < got["high"] - 1
    assert got["far"] == got["was"]


def test_low_land_beside_a_lake_gets_a_bank_that_runs_out(got):
    bank = got["bank"]
    assert bank[0] > 10.2 and all(b <= a for a, b in zip(bank, bank[1:])) and bank[-1] == pytest.approx(9.2)


def test_but_a_real_drop_stays(got):
    assert got["drop"] == 2
