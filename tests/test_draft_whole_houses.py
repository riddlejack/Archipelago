"""A house that lies across the edge of two tiles of the map is one house, whatever its outline is."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/whole-');
buildSync({ stdin: { contents: "export { inTile, glued, within, turn } from './draft/plot';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { inTile, glued, within, turn } = await import(dir + '/b.mjs');
const E = 4096, M = 64, unit = 0.34, big = (r) => Math.abs(turn(r)) / 2;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// as a tile holds it: cut at the tile's margin, in whole numbers
const cut = (ring, x0, y0) => {
  let q = ring.map((v, i) => v - (i & 1 ? y0 : x0));
  for (const [k, at, sign] of [[0, -M, 1], [0, E + M, -1], [1, -M, 1], [1, E + M, -1]]) {
    const out = [];
    for (let i = 0; i < q.length; i += 2) { const j = (i + 2) % q.length, a = (q[i + k] - at) * sign, b = (q[j + k] - at) * sign; if (a >= 0) out.push(q[i], q[i + 1]); if (a * b < 0) { const t = a / (a - b); out.push(q[i] + (q[j] - q[i]) * t, q[i + 1] + (q[j + 1] - q[i + 1]) * t); } }
    q = out;
  }
  return q.map(Math.round);
};
const turned = (r, a, x, y) => r.flatMap((_, i) => i & 1 ? [] : [x + (r[i] * Math.cos(a) - r[i + 1] * Math.sin(a)) / unit, y + (r[i] * Math.sin(a) + r[i + 1] * Math.cos(a)) / unit]);
const shapes = {
  long: [[0, 0, 53, 0, 53, 10, 0, 10]], bent: [[0, 0, 60, 0, 60, 40, 48, 40, 48, 12, 0, 12]], fork: [[0, 0, 70, 0, 70, 10, 12, 10, 12, 30, 70, 30, 70, 42, 0, 42]],
  yard: [[0, 0, 80, 0, 80, 70, 0, 70], [20, 20, 20, 50, 60, 50, 60, 20]],
};
const said = {};
for (const [name, rings] of Object.entries(shapes)) for (const corner of [false, true]) {
  let worst = 0, off = 0, count = new Set();
  for (let go = 0; go < 60; go++) {
    const a = rnd() * 6.28, x = E - (rnd() * 50 + 5) / unit * Math.cos(a), y = (corner ? E : E / 2) - rnd() * 40 / unit * Math.sin(a), whole = rings.map((r) => turned(r, a, x, y)), runs = [];
    for (const tx of [0, 1]) for (const ty of corner ? [0, 1] : [0]) for (const r of whole) { const c = cut(r, tx * E, ty * E); if (c.length >= 6) for (const q of inTile(c, E)) runs.push({ ring: q.ring, p: Float64Array.from(q.p, (v, i) => (v + (i & 1 ? ty : tx) * E) * unit) }); }
    const got = glued(runs), want = whole.map((r) => r.map((v) => v * unit)), size = (l) => l.reduce((s, r, i) => s + (i ? -1 : 1) * big(r), 0);
    count.add(got.length); worst = Math.max(worst, Math.abs(size(got) / size(want) - 1));
    let bad = 0; const xs = want[0].filter((_, i) => !(i & 1)), ys = want[0].filter((_, i) => i & 1);
    for (let k = 0; k < 400; k++) { const px = Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), py = Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys)); if (within(got, px, py) !== within(want, px, py)) bad++; }
    off = Math.max(off, bad / 400);
  }
  said[name + (corner ? ' at a corner' : '')] = { rings: [...count], worst, off };
}
console.log(JSON.stringify(said));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_house_across_tiles_is_one_house():
    said = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    for name, got in said.items():
        assert got["rings"] == [2 if name.startswith("yard") else 1], (name, got)
        assert got["worst"] < 0.03 and got["off"] < 0.03, (name, got)
