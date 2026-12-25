"""A mapped vineyard in a rough draft: parcels with a cart track between them, their rows down the hill in Alsace and along it in Liguria."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/vines-');
buildSync({ stdin: { contents: "export * from './draft/vineyards';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { parcels, vines } = await import(dir + '/b.mjs');
const yard = (p) => ({ layer: 'land_use', kind: 3, id: 'v', p: [Float64Array.from(p)], props: { class: 'vineyard' } }), big = yard([-200, -150, 200, -150, 200, 150, -200, 150]), small = yard([0, 0, 40, 0, 40, 60, 0, 60]);
// the hill climbs eastward, one metre in four
const plot = (cc, lat, lon, month, shapes) => ({ kit: { cc, month }, frame: { lat, lon, corner: [0, 0] }, map: { land_use: shapes }, ground: (x) => x / 4 });
const size = (r) => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(a / 2); };
const alsace = plot('FR', 48.17, 7.3, 6, [big]), coast = plot('IT', 44.1, 9.7, 1, [small]), P = parcels(alsace, [big], 512);
console.log(JSON.stringify({ many: P.length, area: P.reduce((s, q) => s + size(q.p[0]), 0), most: Math.max(...P.map((q) => size(q.p[0]))), down: P.map((q) => Math.abs(q.way[0])), across: parcels(coast, [small], 512).map((q) => Math.abs(q.way[1])),
  far: parcels(alsace, [yard([900, 900, 990, 900, 990, 990, 900, 990])], 512).length, summer: vines(alsace, 512, 3), winter: vines(coast, 512, 0).kinds[0].form, none: vines(plot('FR', 48, 7, 6, []), 512, 0) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_vineyard_is_many_parcels_whose_rows_know_the_hill():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert 10 < got["many"] < 40 and got["most"] <= 72 * 124
    assert .88 * 400 * 300 < got["area"] < .98 * 400 * 300  # what is missing are the tracks between them
    assert min(got["down"]) > .99 and min(got["across"]) > .99
    assert got["far"] == 0 and got["none"] is None and got["winter"] == "stock"
    v = got["summer"]
    assert v["vines"]["kind"] == 3 and v["kinds"][0]["form"] == "trellis" and v["vines"]["along"] == 5 and len(v["vines"]["parcels"]) == got["many"]
