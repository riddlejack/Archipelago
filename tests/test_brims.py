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
buildSync({ stdin: { contents: "export * from './draft/brims'; export * from './draft/sink';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { banked, brim, mouths, shored, terraced, sink, follow } = await import(dir + '/b.mjs');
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
// a brook at 10 m along x = 0, three cells wide, that runs into a lake at 7 m past z = 10
const runs = (o) => Math.abs((o % n) - 32) < 2 && Math.floor(o / n) < 42, into = (o) => (Math.floor(o / n) >= 42 ? 7 : NaN), fall = new Float32Array(n * n).map((_, o) => (runs(o) ? 10 : NaN)), vale = new Float32Array(n * n).fill(10.3);
mouths(fall, vale, n, 1, runs, into);
// a street cut 1.5 m deep across a brook at 10 m, and a pool at 12 m with a walk at 11.2 m beside it
const land = { h: new Float32Array(n * n).fill(10.2), n, half, cell: 1 }, on = new Uint8Array(n * n), stood = new Float32Array(n * n), trod = new Uint8Array(n * n), strip = [Float64Array.from([-1.5, -30, 1.5, -30, 1.5, 20, -1.5, 20])], tub = [Float64Array.from([14, 14, 22, 14, 22, 22, 14, 22])];
for (let o = 0; o < n * n; o++) { const x = (o % n) - 31.5, z = Math.floor(o / n) - 31.5; if (Math.abs(x) < 1.5 && z < 20 && z > -30) { on[o] = 1; stood[o] = 10; land.h[o] = 9.6; } if (x > 14 && x < 22 && z > 14 && z < 22) { on[o] = 1; stood[o] = 12; land.h[o] = 10.6; } else if (x > 10 && x < 26 && z > 10 && z < 26) land.h[o] = 12.1; }
const was = land.h.slice();
for (let o = 0; o < n * n; o++) { const x = (o % n) - 31.5, z = Math.floor(o / n) - 31.5; if (Math.abs(z) < 3) { land.h[o] = 8.5; trod[o] = 1; } if (z > 10 && z < 14 && x > 10 && x < 26) { land.h[o] = 11.2; trod[o] = 1; } }
const sunk = sink([{ p: strip, runs: true, pool: false, area: 150, level: NaN, thin: 2 }, { p: tub, runs: false, pool: true, area: 64, level: 12, thin: 99 }], land, was, on, stood, trod);
const points = Float32Array.from([0, 10, 0, 0, 10, -20, 18, 12, 18]), papers = [{ level: null }, { level: 12 }];
follow(points, [0, 0, 1], papers, sunk, n, half);
console.log(JSON.stringify({ mouth: fall[at(32, 41)], up: fall[at(32, 36)], far_: fall[at(32, 5)], side: vale[at(35, 41)], hem: [fall[at(35, 41)], fall[at(32, 44)], fall[at(37, 40)]], under: points[1], beyond: points[4], pool: points[7], paper: papers[1].level, road: land.h[at(32, 32)], floor: land.h[at(50, 50)], brook: f[at(31, 32)], lower: h[at(33, 32)], upper: h[at(29, 32)], y, around: brim(back, hill(), half, n), low: hill()[at(38, 32)], high: hill()[at(25, 32)],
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


def test_a_brooks_sheet_lies_as_low_past_its_banks_as_at_its_mouth(got):
    assert all(q < 7.6 for q in got["hem"]), got["hem"]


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


def test_a_brook_comes_down_to_its_lake_in_a_valley(got):
    assert got["mouth"] == pytest.approx(7.05) and 7.5 < got["up"] < 8.6 and got["far_"] == 10 and got["side"] < 9.3


def test_water_follows_the_streets_that_were_laid_after_it(got):
    assert got["under"] < 8.3 and got["road"] == 8.5  # in a pipe beneath the street, which is not dug up
    assert got["beyond"] == 10  # and farther off as it was
    assert 11 < got["pool"] < 11.2 and got["paper"] == pytest.approx(got["pool"], abs=.01) and got["floor"] < 9.9  # the pool is as deep as before
