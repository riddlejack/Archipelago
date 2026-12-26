"""The deck of a bridge that a laser survey kept as ground is taken off it; a hill or a bank under a bridge stays."""
import json
import pathlib
import shutil
import subprocess

import pytest

VIEWER = pathlib.Path(__file__).parent.parent / "viewer"
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/unspanned-');
buildSync({ stdin: { contents: "export { unspanned } from './draft/bare';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { unspanned } = await import(dir + '/b.mjs');
const n = 300, half = 150, slope = (x) => .1 * x, go = (made, flags) => {
  const h = new Float32Array(n * n), land = { half, cell: 1, n, h };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = made(i + .5 - half, j + .5 - half);
  const was = h.slice(), set = unspanned(land, [{ kind: 2, p: [[0, -100, 0, 100]], props: { subtype: 'road', class: 'primary', road_flags: flags } }]);
  let off = 0, moved = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (Math.abs(j - half) < 60) off = Math.max(off, Math.abs(h[j * n + i] - slope(i + .5 - half))); if (h[j * n + i] !== was[j * n + i]) moved++; }
  return [set, moved, +off.toFixed(2)];
};
const bridge = [{ values: ['is_bridge'], between: [.1, .9] }], fin = (x) => slope(x) + (Math.abs(x - 2) < 5 ? 40 : 0);
console.log(JSON.stringify({ fin: go(fin, bridge), street: go(fin, null), hill: go((x) => slope(x) + 20 * Math.exp(-x * x / 600), bridge), bank: go((x) => (x > 3 ? 12 : 0), bridge) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_deck_is_no_ground():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(VIEWER)], cwd=VIEWER, capture_output=True, text=True, check=True).stdout)
    assert out["fin"][1] > 1200 and out["fin"][2] < .3  # gone, and the slope goes on under it
    assert [out[k][1] for k in ("street", "hill", "bank")] == [0, 0, 0]
