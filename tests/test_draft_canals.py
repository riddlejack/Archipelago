"""In a rough draft a street crosses a canal on an arch that leaves the water free, a houseboat floats, and a quay bends in a curve but keeps its corners."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/canals-');
buildSync({ stdin: { contents: "export { vaults, arched } from './draft/roads-arches'; export { arks } from './draft/arks'; export { eased } from './draft/quays'; export { Line } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { vaults, arched, arks, eased, Line } = await import(dir + '/b.mjs');
const N = 1024, half = 512, shore = (wide) => {
  const wet = new Uint8Array(N * N), level = new Float32Array(N * N).fill(NaN);
  for (let j = 0; j < N; j++) for (let i = half - wide / 2; i < half + wide / 2; i++) { wet[j * N + i] = 1; level[j * N + i] = 0; }
  return { wet, level };
};
// a street eight metres wide that lies 1.7 m over a canal and crosses it from x = -20 to 20
const bridge = (wide, cc = 'NL', cls = 'residential', old = true) => {
  const plot = { shore: shore(wide), kit: { cc }, old, living: 'city' }, b = { line: new Line([-20, 0, 20, 0]), side: [4, 4], open: [false, false], road: { cls }, way: {}, wet: true, deck: () => 1.7 }, v = vaults(b, plot);
  if (!v) return null;
  let low = Infinity, wall = 0;
  arched(b, v, plot, (p) => { for (const q of p) if (Math.abs(q[2]) < 3.9 && v.each.some(([a, e]) => q[0] + 20 > a + 0.6 && q[0] + 20 < e - 0.6)) low = Math.min(low, q[1]); wall++; });
  return { arches: v.each.length, from: v.each[0][0] - 20, to: v.each.at(-1)[1] - 20, crown: v.under((v.each[0][0] + v.each[0][1]) / 2), pier: v.under(1), faces: wall };
};
const house = (x, z, w, l, height) => ({ kind: 3, p: [[x - w / 2, z - l / 2, x + w / 2, z - l / 2, x + w / 2, z + l / 2, x - w / 2, z + l / 2]], props: { height, id: `${x}` } });
const float = (cc) => { const S = shore(40), plot = { shore: S, kit: { cc }, map: { building: [house(0, 0, 5, 18, 4), house(30, 0, 5, 18, 4), house(-10, 60, 6, 12, 15), house(19, 100, 8, 8, 5)] } }; arks(plot); return { left: plot.map.building.length, arks: (S.arks ?? []).map((a) => [a.x, a.z, a.far, a.wide, a.level]) }; };
// a bank that turns by 20 degrees, and one that turns by 90
const bank = (deg) => { const a = (deg * Math.PI) / 180, p = []; for (let i = -10; i <= 10; i++) p.push(i < 0 ? [i * 3, 0] : [i * 3 * Math.cos(a), i * 3 * Math.sin(a)]); const was = p.map((q) => [...q]); eased(p); let kink = 0; for (let i = 6; i < 15; i++) { const u = [p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]], v = [p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]]; kink = Math.max(kink, Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180 / Math.PI); } return { kink, moved: Math.max(...p.map((q, i) => Math.hypot(q[0] - was[i][0], q[1] - was[i][1]))) }; };
console.log(JSON.stringify({ narrow: bridge(10), broad: bridge(20), river: bridge(38), motorway: bridge(10, 'NL', 'motorway'), us: bridge(10, 'US'), nl: float('NL'), th: float('TH'), bend: bank(20), corner: bank(90) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_canals_have_arches_houseboats_and_round_bends():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    n, b = out["narrow"], out["broad"]
    assert n["arches"] == 1 and -5.5 < n["from"] < -4 and 4 < n["to"] < 5.5 and .9 < n["crown"] < 1.5 and n["faces"] > 100
    assert b["arches"] == 3
    assert out["river"] is None and out["motorway"] is None and out["us"] is None
    assert out["nl"]["left"] == 3 and out["nl"]["arks"] == [[0, 0, 9, 2.5, 0]]  # not the one ashore, not the tower, not the one that stands on the bank
    assert out["th"] == {"left": 4, "arks": []}  # houses on stilts stay
    assert out["bend"]["kink"] < 10 and out["bend"]["moved"] <= .5
    assert out["corner"]["moved"] < 1e-9
