"""How high the ground lies under and beside a draft's streets: no house's shelf reaches under one, no street has a say ten steps off, and only a real bank parts two."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/level-');
buildSync({ stdin: { contents: "export { levelAsk, levelOf } from './draft/roads-ground'; export { Line } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { levelAsk, levelOf, Line } = await import(dir + '/b.mjs'), n = 128;
const way = (p, half) => ({ line: new Line(p), half, cls: half > 4 ? 'secondary' : 'residential', kerbed: true, town: true });
const lay = async (ways, y, houses) => {
  const land = (cell) => { const h = new Float32Array(n * n), half = n * cell / 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = y((i + 0.5) * cell - half, (j + 0.5) * cell - half); return { h, n, cell, half }; };
  const { h } = await levelOf(levelAsk(ways, [], [land(1), land(4)], houses, [], 1));
  return (x, z) => h[Math.floor(z + 64) * n + Math.floor(x + 64)];
}, xs = Array.from({ length: 81 }, (_, i) => i - 40), most = (f) => Math.max(...xs.map(f));
const out = {}, slope = (x, z) => z * 0.17;
// a house twelve steps deep on a slope, its front where the pavement ends: the ground under the street and its pavement is as it is without the house
const street = [way([-60, 0, 60, 0], 4)], front = [[[-6, 7.4, 6, 7.4, 6, 19, -6, 19]]], alone = await lay(street, slope, []), housed = await lay(street, slope, front);
out.under = most((x) => Math.max(...[-4, -2, 0, 2, 4, 5].map((z) => Math.abs(housed(x, z + 0.5) - alone(x, z + 0.5)))));
out.against = most((x) => housed(x, 8.5) - housed(x, 6.5)); out.shelf = Math.abs(housed(0, 17.5) - housed(0, 10.5)); out.was = Math.abs(alone(0, 17.5) - alone(0, 10.5));
// a street, and three steps higher another that runs nine steps off and gives way to a broader one beside it
const both = await lay([way([-60, 0, 60, 0], 4.3), way([-60, 9, 60, 9], 3.6), way([-60, 10, 60, 10], 5)], (x, z) => (z > 4 ? Math.min(3, (z - 4) * 0.8) : 0), []);
out.heap = most((x) => both(x, 0.5));
// two broad ones side by side on an even slope go over into one another; on a bank they don't
const pair = [way([-60, -6, 60, -6], 6.5), way([-60, 6, 60, 6], 6.5)], step = (at) => Math.max(...Array.from({ length: 16 }, (_, i) => at(0.5, i - 7.5) - at(0.5, i - 8.5)));
out.even = step(await lay(pair, (x, z) => z * 0.18, [])); out.bank = step(await lay(pair, (x, z) => (z > 0 ? 4 : 0), []));
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_level():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    print(out)
    assert out["under"] < 0.02 and out["against"] < 1 and out["shelf"] < 0.8 < out["was"]
    assert out["heap"] < 0.4
    assert out["even"] < 0.7 and out["bank"] > 3
