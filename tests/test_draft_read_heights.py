"""Heights that a machine read off pictures from above are the walls' in Germany, Austria and Switzerland, and the roof's top everywhere else and wherever somebody typed them."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/read-');
buildSync({ stdin: { contents: "export { ofWalls } from './draft/houses';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { ofWalls } = await import(dir + '/b.mjs');
console.log(JSON.stringify(Object.fromEntries(['DE', 'AT', 'CH', 'US', 'NO', 'FR'].map((cc) => [cc, [12.714167594909668, 5.473143577575684, 7, 7.5, 6.71].map((h) => ofWalls(h, cc))]))));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_whose_heights_are_the_walls():
    said = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    for cc in ("DE", "AT", "CH"):
        assert said[cc] == [True, True, False, False, False], cc
    for cc in ("US", "NO", "FR"):
        assert not any(said[cc]), cc
