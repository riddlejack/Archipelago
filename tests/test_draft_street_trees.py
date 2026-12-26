"""Which of a kit's trees a rough draft plants among houses."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/trees-');
buildSync({ stdin: { contents: "export { roomy } from './draft/trees';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { roomy } = await import(dir + '/b.mjs');
const library = [{ id: 'quercus-robur-crowded', look: 'oak' }, { id: 'acer-rubrum', look: 'oak' }, { id: 'pinus-rigida', look: 'pine' }], k = (kind, share) => ({ kind, share });
const few = [k(64, 0.1), k(65, 0.8), k(66, 0.1)], many = [k(65, 0.5), k(66, 0.5)], shares = (l, w) => Object.fromEntries(roomy(l, w, library).map((q) => [q.kind, q.share]));
console.log(JSON.stringify({ garden: shares(few, 'garden'), wood: shares(few, 'wood'), south: shares(many, 'garden'), only: shares([k(64, 1)], 'street') }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_what_grew_in_a_wood_stays_there_and_a_rare_pine_stays_rare():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert got["garden"] == {"65": .8, "66": .025}
    assert got["wood"] == {"64": .1, "65": .8, "66": .1}
    assert got["south"] == {"65": .5, "66": .5}  # where pines are what grows in yards, they stay
    assert got["only"] == {"64": 1}
