"""Where a rough draft's streets meet they lie at one height, and a drive has no say in a street's."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/heights-');
buildSync({ stdin: { contents: "export { crossings, might } from './draft/roads-ground';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { crossings, might } = await import(dir + '/b.mjs');
const way = (cls, half, to, y) => { const p = Array.from({ length: 31 }, (_, i) => [(to[0] * i) / 30, (to[1] * i) / 30]), step = Math.hypot(...to) / 30, r = p.map(() => [-to[1] / 30 / step, to[0] / 30 / step]); return { q: { cls, half }, step, p, r, up: p.map(() => y), lean: null }; };
const fork = [way('tertiary', 4.5, [60, 6], 0), way('residential', 4, [60, -6], 1.2)];
crossings(fork);
// a street climbs from a bend on, and a lane goes straight on there
const down = Array.from({ length: 21 }, (_, i) => [0, 40 - 2 * i]), on = Array.from({ length: 20 }, (_, i) => [2 * i + 2, 0]), p = [...down, ...on];
const bend = { q: { cls: 'residential', half: 3 }, step: 2, p, r: p.map((_, i) => { const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(40, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }), up: p.map((_, i) => Math.max(0, i - 20) * 0.3), lean: null };
const lane = way('service', 1.4, [0, -60], 0);
crossings([bend, lane]);
console.log(JSON.stringify({ lane: lane.up, fork: fork.map((f) => f.up), drive: might({ cls: 'service', half: 2.25 }), street: might({ cls: 'residential', half: 3 }) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_streets_meet_at_one_height_and_a_drive_gives_way():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    a, b = out["fork"]
    assert abs(a[0] - b[0]) < .1  # as broad as each other: they meet half-way, where one lay 1.2 m over the other
    assert abs(a[0] - .6) < .15 and abs(a[-1]) < .01 and abs(b[-1] - 1.2) < .01  # and further on each is where it was
    assert max(abs(p - q) for p, q in zip(a, a[1:])) < .25
    assert out["drive"] < out["street"] - .8  # so it lifts none of the street's tar
    assert max(map(abs, out["lane"])) < .3  # and not up the arm it doesn't touch
