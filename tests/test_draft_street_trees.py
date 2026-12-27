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
buildSync({ stdin: { contents: "export { outlasting, roomy } from './draft/trees';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { outlasting, roomy } = await import(dir + '/b.mjs');
const library = [{ id: 'quercus-robur-crowded', look: 'oak' }, { id: 'acer-rubrum', look: 'oak' }, { id: 'pinus-rigida', look: 'pine' }], k = (kind, share) => ({ kind, share });
const few = [k(64, 0.1), k(65, 0.8), k(66, 0.1)], many = [k(65, 0.5), k(66, 0.5)], shares = (l, w) => Object.fromEntries(roomy(l, w, library).map((q) => [q.kind, q.share]));
console.log(JSON.stringify({ garden: shares(few, 'garden'), wood: shares(few, 'wood'), south: shares(many, 'garden'), only: shares([k(64, 1)], 'street'),
  left: [0, 512].map((laser) => outlasting([['garden', 0, 0], ['row', 40, 0], ['row', 80, 0], ['row', 94, 0], ['mapped', 40, 60], ['row', 900, 0]].map(([is, x, z]) => ({ is, x, z, h: 12, r: 4 })), (t) => ({ garden: 0, row: 1, mapped: 2 })[t.is], { trees: [[82, 1, 9, 3]], covers: 800, laser }, 800).map((t) => [t.is, t.x, t.h, t.r])) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_what_grew_in_a_wood_stays_there_and_a_rare_pine_stays_rare():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert got["garden"] == {"65": .8, "66": .025}
    assert got["wood"] == {"64": .1, "65": .8, "66": .1}
    assert got["south"] == {"65": .5, "66": .5}  # where pines are what grows in yards, they stay
    assert got["only"] == {"64": 1}
    # a map of crowns from space misses the thin trees of a street: the mapped ones stay, small, and those of its row that have a measured one near; where a laser looked nothing else stands
    assert got["left"] == [[["row", 94, 6, 2], ["mapped", 40, 6, 2], ["row", 900, 12, 4]], [["row", 900, 12, 4]]]
