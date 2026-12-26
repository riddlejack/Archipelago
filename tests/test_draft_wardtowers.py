"""The towers of a town's wall, and those of churches that the map only outlines, in a rough draft."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/wards-');
buildSync({ stdin: { contents: "export * from './draft/wardtowers'; export * from './draft/steeples'; export { Mesh } from './draft/houses-mesh';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs', logLevel: 'error' });
const { ward, warded, wardtower, crowned, steeple, Mesh } = await import(dir + '/b.mjs');
const box = (x, z, q, eave, more = {}) => ({ rings: [[x - q, z - q, x - q, z + q, x + q, z + q, x + q, z - q]], edges: [], x, z, area: 4 * q * q, base: 0, ground: 0, foot: -0.4, eave, rise: 0, roof: 'gabled', use: 'church', far: 0, kit: { pitch: 0.9 }, facts: new Float32Array(72).fill(0.5), ...more });
const top = (M) => { let high = -1e9; for (let i = 1; i < M.P.n; i += 3) high = Math.max(high, M.P.a[i]); return [high, M.P.a.slice(0, M.P.n).every(Number.isFinite), M.I.n / 3]; };
const street = [{ ax: 0, az: -20, bx: 0, bz: 20 }], gate = ward(0, 0, 49, 'DE', 30, 49.4, street), blind = ward(0, 0, 49, 'DE', 30, 49.4, [{ ax: 9, az: -20, bx: 9, bz: 20 }]), italian = ward(0, 0, 49, 'IT', 30, 43.8, []);
const raise = (w, h = box(0, 0, 3.5, 27)) => { const M = new Mesh(); wardtower(M, h, w, () => 0.3); return top(M); };
const kinds = {}; for (const cc of ['PE', 'IT', 'GB']) { const h = box(0, 0, 9, 12); crowned([h], cc); const M = new Mesh(); steeple(M, h, 0, 0, 1, 0, 2.6, 17, 26, true, () => 0.7); kinds[cc] = [h.crown, ...top(M)]; }
const dom = box(0, 0, 8, 80, { belfry: {} }), small = box(150, 0, 9, 12); crowned([dom, small], 'NL');
console.log(JSON.stringify({ own: warded(0, 0, 49, [[60, 0, 20]]), church: warded(0, 0, 49, [[14, 0, 20]]), gate: !!gate.way, blind: !!blind.way, toothed: [gate.toothed, italian.toothed], tall: [raise(gate), raise(blind), raise(italian)], kinds, small: small.crown }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_towers():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert got["own"] and not got["church"]  # a tower that stands by itself is the wall's, one at a nave is the church's
    assert got["gate"] and not got["blind"]  # the street goes through one, and past the other
    assert got["toothed"] == [False, True]
    assert all(27 < high < 33 and whole and n < 20000 for high, whole, n in got["tall"])
    assert [got["kinds"][c][0] for c in ("PE", "IT", "GB")] == ["open", "low", "spire"]
    assert all(whole for _, _, whole, _ in got["kinds"].values()) and got["kinds"]["GB"][1] > got["kinds"]["IT"][1] + 4
    assert got["small"] == "stump"  # nothing hides a famous tower down the street
