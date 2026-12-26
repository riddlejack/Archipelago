"""What the map leaves hanging in the air is let down to what lies below it; what a neighbor or a column carries stays."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/borne-');
buildSync({ stdin: { contents: "export { borne } from './draft/borne';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { borne } = await import(dir + '/b.mjs');
const box = (x, z, r, from, told) => ({ rings: [[x - r, z - r, x + r, z - r, x + r, z + r, x - r, z + r]], x, z, from, told });
const go = (...all) => { borne(all); return all.map((q) => q.from); };
console.log(JSON.stringify({
  lantern: go(box(0, 0, 10, 0, 40), box(0, 0, 3, 42.5, 48), box(0, 0, 1, 48, 60)), // the drum of a lantern over a dome, and its tip
  bridge: go(box(-10, 0, 5, 0, 30), box(10, 0, 5, 0, 30), box(-3, 0, 2, 8, 12), box(1, 0, 2, 8, 12), box(4, 0, 1, 8, 12)), // between two towers
  column: go(box(0, 0, 0.5, 0, 9), box(0, 0, 1.2, 9, 9.4)),
  cloud: go(box(0, 0, 2, 40, 44)), // far too high to be let down
  station: go(box(0, 0, 12, 3.1, 18)),
}));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_only_what_nothing_carries_is_let_down():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert out == {"lantern": [0, 40, 48], "bridge": [0, 0, 8, 8, 8], "column": [0, 9], "cloud": [40], "station": [0]}
