"""Which streets of a rough draft have a pavement."""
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
buildSync({ stdin: { contents: "export { walkable } from './draft/roads'; export { Files } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs', logLevel: 'silent' });
const { walkable, Files } = await import(dir + '/b.mjs');
const road = (name, z, x0 = -200, x1 = 200, sub = '') => ({ name, cls: sub ? 'footway' : 'residential', sub, seed: z, w: 6, p: Float64Array.from([x0, z, x1, z]) });
const house = (x, z, w) => ({ kind: 3, p: [Float64Array.from([x, z, x + w, z, x + w, z + w, x, z + w])] });
// along the first street stand houses close by, along the second a few, and none along the third and fourth; beside the fourth the map has a pavement; shops on the fifth
const drive = [road('dense', -400), road('thin', -200), road('bare', 0), road('mapped', 200), road('shops', 400), road('dense', -400, 200, 400)];
const building = [...Array.from({ length: 27 }, (_, i) => [house(i * 15 - 200, -390, 11), house(i * 15 - 200, -420, 11), house(i * 15 - 200, -370, 11)]).flat(), ...Array.from({ length: 27 }, (_, i) => house(i * 15 - 200, -190, 13))];
const shops = new Files(24); for (let x = -200; x < 200; x += 30) shops.put([x, 408], x, 408);
const run = (living, worn) => { const f = walkable({ living, map: { building } }, [...drive, road('', 205, -200, 200, 'sidewalk')], drive, shops, worn); return drive.map((r) => f(r)); };
console.log(JSON.stringify({ city: run('city', false), village: run('country', false), poor: run('country', true) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_street_has_a_pavement_where_people_live_or_trade_or_the_map_has_one():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    # dense, thin, bare, mapped, shops, and what goes on of the first
    assert got["city"] == [True, True, False, True, True, True]
    assert got["village"] == [True, False, False, True, False, True]
    assert got["poor"] == [False, False, False, True, False, False]
