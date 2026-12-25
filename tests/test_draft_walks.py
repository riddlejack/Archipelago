"""A first view that walks on toward the shops of its street stops before a wall and keeps an elbow's room beside one."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/walks-');
buildSync({ stdin: { contents: "export { framing } from './draft/framing';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { framing } = await import(dir + '/b.mjs');
// a house 20 m north of the visitor, 30 m wide, and one along the walk whose corner comes within half a metre of it
const house = (id, p) => ({ layer: 'building', kind: 3, id, p: [p], props: { height: 9 } });
const plot = { map: { building: [house('a', [-15, -30, 15, -30, 15, -20, -15, -20]), house('b', [0.5, -12, 9, -12, 9, -9, 0.5, -9])] }, kit: { cc: 'ES' }, ground: () => 0, living: 'city' };
const f = framing(plot, [], { alt: 40, az: 180 }, () => false), v = { x: 0, z: 0, yaw: 0, y: 1.62 };
console.log(JSON.stringify([4, 8.8, 14, 18, 19.5, 26, -10].map((s) => f.stuck(v, s))));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_nobody_walks_into_a_wall():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert out == [False, True, False, False, True, True, False]
