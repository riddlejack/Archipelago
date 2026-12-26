"""Church towers in a rough draft: what the map tells twice is raised once, nothing hangs in the air, and a marble church is marble."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/belfries-');
buildSync({ stdin: { contents: "export * from './draft/belfries'; export * from './draft/marble'; export { Mesh } from './draft/houses-mesh';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { belfries, belfry, marbled, inlaid, Mesh } = await import(dir + '/b.mjs');
const box = (x, z, q, foot, eave, rise, roof, hung, use = 'church') => {
  const r = [x - q, z - q, x - q, z + q, x + q, z + q, x + q, z - q], edges = [0, 1, 2, 3].map((i) => { const a = [r[i * 2], r[i * 2 + 1]], b = [r[(i * 2 + 2) % 8], r[(i * 2 + 3) % 8]]; return { x: a[0], z: a[1], dx: (b[0] - a[0]) / (2 * q), dz: (b[1] - a[1]) / (2 * q), L: 2 * q, beside: -1e9 }; });
  return { rings: [r], edges, x, z, area: 4 * q * q, base: 0, ground: 0, foot, eave, rise, roof, hung, use, far: 0, way: [1, 0], facts: new Float32Array(72).fill(0.8) };
};
// a great church: a shaft, on it a stage with a spire, the spire once more as a plain shaft and as a slice, and the nave
const shaft = box(0, 0, 8, -0.4, 60, 0, 'pyramidal', false), stage = box(0, 0, 6, 70, 95, 60, 'pyramidal', true), again = box(0, 0, 6, -0.4, 155, 0, 'flat', false, 'civic'), slice = box(0, 0, 3, 110, 112, 0, 'flat', true), nave = box(0, 40, 20, -0.4, 30, 9, 'gabled', false);
nave.facts[3] = 19;
const all = [shaft, stage, again, slice, nave];
belfries(all, 'DE', 50.9413, 6.9583);
const M = new Mesh(), top = belfry(M, stage, stage.belfry), P = M.P.a;
let low = 1e9, wide = 0, high = 0;
for (let i = 0; i < M.P.n; i += 3) { low = Math.min(low, P[i + 1]); high = Math.max(high, P[i + 1]); wide = Math.max(wide, Math.abs(P[i]), Math.abs(P[i + 2])); }
const hood = box(0, 0, 5, -0.4, 9, 6, 'gabled', false); belfries([hood], 'DE', 50.55, 6.24);
const far = box(0, 0, 3, -0.4, 40, 8, 'pyramidal', false); belfries([far], 'JP', 35, 135);
const drum = box(0, 0, 8, 40, 55, 20, 'dome', true), house = box(0, 60, 8, -0.4, 12, 3, 'gabled', false, 'house'); marbled([drum, house], 43.7731, 11.2564);
const N = new Mesh(); inlaid(N, drum, drum.edges[0], 40, 55, () => 55, false);
console.log(JSON.stringify({ left: all.length, again: again.eave, slice: all.includes(slice), open: stage.belfry.open, foot: stage.foot, flat: shaft.roof, low, high, top, wide, triangles: M.I.n / 3, invented: nave.towered, gray: nave.facts[0],
  hooded: hood.hooded, japan: far.belfry ?? null, marble: drum.marble?.how, house: house.marble ?? null, white: drum.facts[0], inlay: N.I.n / 3 }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_churchs_towers():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert not got["slice"] and got["again"] <= 71 and got["left"] == 4  # the same tower told twice is raised once
    assert got["open"] == "stone" and got["flat"] == "flat"
    assert 58 <= got["low"] < 61  # its stage comes down to what bears it, ten metres lower than the map has it
    assert 153 < got["top"] <= got["high"] + .1 < 160 and got["wide"] < 7.6
    assert 500 < got["triangles"] < 12000
    assert got["invented"] and got["gray"] < .5  # no second tower on the nave, and limestone that is gray
    assert got["hooded"] and got["japan"] is None
    assert got["marble"] == "framed" and got["house"] is None and got["white"] < .7 and 60 < got["inlay"] < 1500
