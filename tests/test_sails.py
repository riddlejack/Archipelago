"""Where boats sail: the viewer's own code, run by node."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest

VIEWER = Path(__file__).parent.parent / "viewer"
RUN = """
import { createRequire } from 'node:module';
const [,, viewer, dir] = process.argv, { buildSync } = createRequire(viewer + '/x.js')('esbuild');
buildSync({ stdin: { contents: "export { broadest, covered } from './broad';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/s.mjs' });
const { broadest, covered } = await import(dir + '/s.mjs'), still = { level: 12, area: 5e6 }, n = 60;
// a lake 2 km by 1, as two triangles, and dry land all round it
const on = covered(new Float32Array([500, 0, 2500, 0, 2500, 1000, 500, 0, 2500, 1000, 500, 1000]), n, 100, 3000), cells = [...on].flatMap((v, k) => (v ? [[(k % n + .5) * 100 - 3000, (Math.floor(k / n) + .5) * 100 - 3000]] : []));
console.log(JSON.stringify({
  cells, lake: broadest({ water: { bodies: [{ level: null, area: 9e9 }, still, { level: 3, area: 9e7 }, { level: 3, area: 9e8, ice: 1 }] } }),
  none: broadest({ water: { bodies: [{ level: 3, area: 1e5 }] } }), sea: broadest({ ocean: { level: 0 }, water: { bodies: [still] } }),
}));
"""


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_they_keep_to_the_lake_and_out_of_the_valley_below_it(tmp_path):
    (tmp_path / "run.mjs").write_text(RUN)
    r = subprocess.run(["node", tmp_path / "run.mjs", VIEWER, tmp_path], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    got = json.loads(r.stdout)
    assert len(got["cells"]) == 200 and all(500 < x < 2500 and 0 < z < 1000 for x, z in got["cells"])
    assert (got["lake"], got["none"], got["sea"]) == (2, -1, -1)
