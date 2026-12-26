"""Landmarks built by hand in a rough draft: what viewer/tools/made.py bakes stands where the place file has it, the map's own house there goes, and a great bridge's road lies as high as it was built."""
import gzip
import json
import pathlib
import shutil
import subprocess
import sys

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
const [viewer, site] = process.argv.slice(-2), dir = mkdtempSync('/tmp/made-');
globalThis.location = { search: '', href: 'http://x/', origin: 'http://x' };
buildSync({ stdin: { contents: "export * from './draft/made'; export { Frame } from './draft/frame';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/m.mjs' });
const { read, stood, cleared, roadway, Frame } = await import(dir + '/m.mjs');
const load = (name, at) => { const b = gunzipSync(readFileSync(`${site}/tall/made/${name}.gz`)); return read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), new Frame(...at)); };
const needle = load('tower-space-needle-0', [47.6205, -122.3493]), files = {}, doc = {}, box = (x, z, q) => ({ kind: 3, p: [[x - q, z - q, x - q, z + q, x + q, z + q, x + q, z - q]], props: { height: 180 }, id: `${x}` });
const map = { building: [box(needle[0].x, needle[0].z, 9), box(60, 60, 9)] };
const under = cleared(needle, map);
stood(needle, files, doc, () => 40);
const P = files['br_position.gzb'], I = files['br_index.gzb'], m = files['br_members.gzb'];
let low = 1e9, high = -1e9, off = 0;
for (let i = 0; i < P.length; i += 3) { low = Math.min(low, P[i + 1]); high = Math.max(high, P[i + 1]); off = Math.max(off, Math.hypot(P[i] - needle[0].x, P[i + 2] - needle[0].z)); }
const gate = load('bridge-GATE', [37.8276, -122.4817]), road = roadway(gate, () => -100), at = [gate[0].x + gate[0].over[12], gate[0].z + gate[0].over[13]];
console.log(JSON.stringify({ low, high, off, most: I.reduce((a, b) => Math.max(a, b), 0), corners: P.length / 3, triangles: I.length / 3, told: needle[0].triangles, members: (m?.length ?? 0) / 12, houses: map.building.map((s) => s.props.made ?? null), under: under.length, road: road(...at), beside: road(at[0] + 200, at[1] - 20) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_it_stands_where_it_was_built(tmp_path):
    from photocopy import farspans
    gate = next(i for i, r in enumerate(farspans.table()) if r[0] == "Golden Gate Bridge")
    subprocess.run([sys.executable, str(ROOT / "viewer/tools/made.py"), str(tmp_path), "0", str(gate)], check=True, capture_output=True)
    rows = {r["id"]: r for r in json.loads((tmp_path / "tall/made/index.json").read_text(encoding="utf-8"))}
    assert rows["tower-space-needle-0"]["top"] == pytest.approx(184, abs=2) and rows[f"bridge-{gate}"]["far"] == 16000
    assert gzip.decompress((tmp_path / "tall/made/tower-space-needle-0-6.gz").read_bytes())
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN.replace("GATE", str(gate)), str(ROOT / "viewer"), str(tmp_path)], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert 38 < got["low"] < 41 and got["off"] < 25 and got["triangles"] == got["told"] and got["most"] == got["corners"] - 1
    assert max(got["high"], 0) <= 40 + 185
    assert got["houses"] == ["Space Needle", None] or got["houses"] == [None] and got["under"] == 1  # one may walk about under it
    assert got["road"] == pytest.approx(-100 + 77.12, abs=.01) and got["beside"] is None
