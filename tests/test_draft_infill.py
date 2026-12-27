"""Houses nobody has mapped: a draft makes them up only where something is seen to stand."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/infill-');
buildSync({ stdin: { contents: "export * from './draft/infill';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { infill } = await import(dir + '/b.mjs');
// four lanes 60 m apart; along the first, houses that stand 8 m back from it; the rest is bare on the map
const box = (id, x, z, w, d) => ({ layer: 'building', kind: 3, id, p: [Float64Array.from([x, z, x + w, z, x + w, z + d, x, z + d])], props: { id, '@geometry_source': 'Google Open Buildings' } });
const plot = () => ({ living: 'city', seed: 1, frame: { corner: [0, 0] }, kit: { houses: [{ where: 'street', row: true, share: 1, use: 'home', wide: 7, deep: 10 }] }, map: {
  building: [-90, -30, 30, 90].flatMap((z) => Array.from({ length: 40 }, (_, i) => box(`${z}/${i}`, i * 10 - 200, z + (z === -90 ? 11 : 3), z === -90 ? 9.5 : i % 2 ? 0.1 : 9.5, 10))),
  segment: [-90, -30, 30, 90].map((z) => ({ layer: 'segment', kind: 2, id: `lane ${z}`, p: [Float64Array.from([-200, z, 200, z])], props: { subtype: 'road', class: 'living_street' } })) } });
const n = 260, half = 520, seen = (is) => { const h = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (is(i * 4 - half + 2, j * 4 - half + 2)) h[j * n + i] = 6; return { n, half, h }; };
const run = (risen) => { const p = plot(), many = infill(p, risen); return { many, made: p.map.building.filter((s) => s.id.startsWith('building/infill')).map((s) => { const q = s.p[0]; let x = 0, z = 0; for (let i = 0; i < q.length; i += 2) { x += (2 * q[i]) / q.length; z += (2 * q[i + 1]) / q.length; } return [x, z]; }) }; };
const town = (x, z) => Math.abs(x) < 200 && Math.abs(z) < 120, near = (x, z) => town(x, z) && plot().map.building.some(({ p: [q] }) => x > q[0] - 3 && x < q[2] + 3 && z > q[1] - 3 && z < q[5] + 3);
console.log(JSON.stringify({ blind: run(null), all: run(seen(town)), known: run(seen(near)), empty: run(seen(() => false)), west: run(seen((x, z) => town(x, z) && x < 0)) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_houses_are_made_up_only_where_something_is_seen_to_stand_and_never_before_a_mapped_one():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert got["blind"]["many"] == got["empty"]["many"] == 0  # no picture of heights, or an empty one
    assert got["known"]["many"] == 0  # all that stands there is on the map
    assert got["all"]["many"] > 40 and got["all"]["many"] == len(got["all"]["made"])
    assert not [p for p in got["all"]["made"] if -200 < p[0] < 195 and -88 < p[1] < -79]  # between the first lane and its houses
    assert got["west"]["many"] and all(x < 4 for x, _ in got["west"]["made"])
