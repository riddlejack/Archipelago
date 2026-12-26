"""In a rough copy a path ends where it comes to a wall that nobody could step down, and a few steps of tar among paving are paved."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/brinks-');
buildSync({ stdin: { contents: "export { ended } from './draft/stairs'; export { scraps } from './draft/ground';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs', external: ['onnxruntime-web'] });
const { ended, scraps } = await import(dir + '/b.mjs');
// a wall of four metres along x = 0
const plot = { lands: [{ half: 512 }], ground: (x) => (x < 0 ? 4 : 0) }, way = (cls, p) => ({ cls, p, w: 2, joins: [], said: new Set() });
const roads = [way('footway', [-20, 0, 30, 0]), way('footway', [-20, 9, -2, 9]), way('residential', [-20, 20, 20, 20]), way('steps', [-5, 30, 5, 30])];
ended(roads, plot, (x, z) => z < -100);
// tar: a scrap in the paving, a street across the whole of it, a scrap on a lawn
const n = 64, k = new Uint8Array(n * n).fill(4), lay = (x0, z0, x1, z1, c) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) k[z * n + x] = c; };
lay(0, 30, 64, 40, 3); lay(5, 5, 12, 9, 3); lay(30, 45, 60, 64, 1); lay(40, 50, 44, 54, 3);
scraps(k, n, (o) => k[o] === 3, 160, 0.85, () => {});
console.log(JSON.stringify([roads.map((r) => [r.cls, r.p[0], r.p[r.p.length - 2]]), k[6 * n + 6], k[35 * n + 9], k[52 * n + 42]]));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_path_ends_at_the_brink_and_no_scrap_of_tar_is_left():
    roads, scrap, street, lawn = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert [r[0] for r in roads] == ["footway", "footway", "footway", "residential", "steps"]
    assert roads[0][1] == -20 and -2 < roads[0][2] <= 0 <= roads[1][1] < 2 and roads[1][2] == 30
    assert (scrap, street, lawn) == (4, 3, 3)
