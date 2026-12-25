"""The near ground is let down under a road, and cut down to it where it climbs away from the road's edge (paving-sums.ts)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

VIEWER = Path(__file__).parent.parent / "viewer"

RUN = """
import { createRequire } from 'node:module';
const [,, viewer, dir] = process.argv, { buildSync } = createRequire(viewer + '/x.js')('esbuild');
buildSync({ stdin: { contents: "export { paved } from './paving-sums';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { paved } = await import(dir + '/b.mjs');
// a bank that climbs by `lean` from the edge of a road of six meters, which runs askew to the ground's squares
const n = 64, half = 32, cell = 1, edge = 3.2, C = Math.cos(0.5), S = Math.sin(0.5), off = (x, z) => x * C + z * S, at = (o) => off((o % n) + 0.5 - half, Math.floor(o / n) + 0.5 - half);
const run = (lean) => {
  const h = new Float32Array(n * n);
  for (let o = 0; o < n * n; o++) h[o] = at(o) * 0.02 + (at(o) > edge ? (at(o) - edge) * lean + 0.2 * Math.abs(Math.sin(o * 7.3)) * Math.sign(lean) : 0); // (a bank is lumpy)
  const P = [], index = [];
  for (let k = 0; k <= 4; k++) for (const x of [-edge, 0, edge]) P.push(x * C - (k * 10 - 20) * S, x * S + (k * 10 - 20) * C, -9999, k * 10, x, x, edge, edge - Math.abs(x), 0, 0, 99);
  for (let k = 0; k < 4; k++) for (const c of [0, 1]) { const a = k * 3 + c; index.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  const got = paved({ sheets: [{ cx: 0, cz: 0, half, cell, n, h }], sink: [0], ring: { cx: 0, cz: 0, half }, n, road: { points: new Float32Array(P).buffer, index: new Uint32Array(index).buffer, doc: { points: P.length / 11, at: '', index: '', streets: [[0, 0, 0, 0, 6, 1, 0]] } }, kerbs: null, squares: null, paint: null });
  const s = got.sunk[0], ground = (x, z) => { const u = x + half - 0.5, v = z + half - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i; return (s[k] * (1 - a) + s[k + 1] * a) * (1 - b) + (s[k + n] * (1 - a) + s[k + n + 1] * a) * b; };
  const p = got.road.flatMap((r) => Array.from(r.lists.position)), high = (from, to) => { let y = 9; for (let i = 0; i < p.length; i += 3) if (off(p[i], p[i + 2]) > from && off(p[i], p[i + 2]) < to) y = Math.min(y, p[i + 1]); return y; }, mid = high(-1, 1), rim = high(3, 4);
  let above = -9;
  for (let t = -15; t < 15; t += 0.1) for (let u = 0; u < edge; u += 0.1) above = Math.max(above, ground(u * C - t * S, u * S + t * C) - (mid + ((rim - mid) * u) / edge));
  return { above, far: Math.max(...s.map((v, i) => Math.abs(v - h[i]) * (Math.abs(at(i)) > edge + 2 ? 1 : 0))) };
};
// a drive two meters wide, told in long triangles, over a hill that bends by a foot from one pace to the next
const drive = () => {
  const h = new Float32Array(n * n), lies = (x, z) => 0.2 * Math.sin(x * 1.7) * Math.cos(z * 1.3) + x * 0.2;
  for (let o = 0; o < n * n; o++) h[o] = lies((o % n) + 0.5 - half, Math.floor(o / n) + 0.5 - half);
  const P = [], index = [];
  for (let k = 0; k <= 4; k++) for (const x of [-1, 1]) P.push((k * 5 - 10) * C - x * S, (k * 5 - 10) * S + x * C, -9999, k * 5, x, x, 1, 0, 0, 0, 99);
  for (let k = 0; k < 4; k++) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
  const got = paved({ sheets: [{ cx: 0, cz: 0, half, cell, n, h }], sink: [0], ring: { cx: 0, cz: 0, half }, n, road: { points: new Float32Array(P).buffer, index: new Uint32Array(index).buffer, doc: { points: P.length / 11, streets: [[0, 0, 0, 1, 1, 1, 0]] } }, kerbs: null, squares: null, paint: null });
  const s = got.sunk[0]; let through = 0, all = 0;
  for (const r of got.road) for (let i = 0; i < r.index.length; i += 3) for (let a = 0.02; a < 1; a += 0.04) for (let b = 0.02; a + b < 1; b += 0.04) {
    const v = r.lists.position, [p, q, t] = [0, 1, 2].map((k) => r.index[i + k] * 3), [x, y, z] = [0, 1, 2].map((k) => v[p + k] * (1 - a - b) + v[q + k] * a + v[t + k] * b), i0 = Math.floor(x + half - 0.5), j0 = Math.floor(z + half - 0.5), e = x + half - 0.5 - i0, f = z + half - 0.5 - j0, k = j0 * n + i0;
    all++; if ((s[k] * (1 - e) + s[k + 1] * e) * (1 - f) + (s[k + n] * (1 - e) + s[k + n + 1] * e) * f > y + 0.002) through++;
  }
  return { through: through / all };
};
console.log(JSON.stringify({ drive: drive(), level: run(0), bank: run(0.35), wall: run(2) }));
"""


@pytest.fixture(scope="module")
def got(tmp_path_factory):
    if not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir():
        pytest.skip("needs node and the viewer's packages")
    at = tmp_path_factory.mktemp("bed")
    (at / "run.mjs").write_text(RUN)
    r = subprocess.run(["node", at / "run.mjs", VIEWER, at], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_no_tooth_of_a_bank_stands_out_of_the_tar(got):
    assert got["level"]["above"] < 0 and got["bank"]["above"] < 0.005


def test_the_land_two_paces_off_stays_as_it_was(got):
    assert all(got[k]["far"] == 0 for k in ("level", "bank", "wall"))


def test_the_ground_of_a_hill_does_not_come_through_a_drive(got):
    assert got["drive"]["through"] < 0.003
