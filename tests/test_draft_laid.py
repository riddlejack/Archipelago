"""A rough draft's streets get back the stones OpenStreetMap names, which its map tiles fold into "paving_stones" and "unknown"."""
import json
import pathlib
import shutil
import subprocess
import sys

import numpy as np
import pytest

ROOT = pathlib.Path(__file__).parent.parent
sys.path.insert(0, str(ROOT / "viewer/tools"))
import laid  # noqa: E402

RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync, existsSync, readFileSync } from 'fs';
const [viewer, data] = process.argv.slice(-2), dir = mkdtempSync('/tmp/laid-');
buildSync({ stdin: { contents: "export { worded } from './draft/laid'; export { Frame } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
globalThis.location ??= new URL('http://here/');
globalThis.fetch = async (u) => { const p = String(u).replace(/^https?:\\/\\/here\\//, ''); return existsSync(p) ? new Response(readFileSync(p)) : new Response('', { status: 404 }); };
const { worded, Frame } = await import(dir + '/b.mjs'), frame = new Frame(48.2975, 4.9999);
const at = (lat, lon) => frame.plan(lat, lon), said = (value, between = null) => ({ value, between });
const way = (name, x, z, ...surface) => ({ props: { subtype: 'road', class: 'pedestrian', '@name': name, road_surface: JSON.stringify(surface) }, p: [Float64Array.of(x - 40, z, x + 40, z)] });
const [ax, az] = at(48.2976, 4.9995), [bx, bz] = at(48.2960, 5.0004);
const streets = [
  way('Urbain', ax, az, said('paving_stones')), way('Urbain', ax + 200, az, said('unknown')), // the same street goes on
  way('Slabs', ax, az + 20, said('paving_stones')), way('Tar', bx, bz + 1, said('asphalt')),
  way('Round', bx + 20, bz, said('paving_stones', [0, 0.4]), said('unknown', [0.4, 1])),
];
await worded(frame, streets, data + '/', 1500);
console.log(JSON.stringify(streets.map((s) => JSON.parse(s.props.road_surface).map((r) => r.value))));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_street_gets_its_own_word_back(tmp_path):
    # two streets, one on either side of the edge between two squares, and one far off
    laid.squares(np.zeros(3), np.array([48.2976, 48.2960, 10.]), np.array([4.9995, 5.0004, 10.]), np.array([False, True, False]), tmp_path / "tall/laid")
    assert len(json.loads((tmp_path / "tall/laid/index.json").read_text())) == 3
    out = subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer"), str(tmp_path)], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout
    assert json.loads(out) == [["sett"], ["sett"], ["paving_stones"], ["asphalt"], ["unhewn_cobblestone", "unknown"]]
