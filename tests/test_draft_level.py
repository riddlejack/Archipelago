"""How high the ground lies under and beside a draft's streets: no house's shelf reaches under one, no street has a say ten steps off, and only a real bank parts two."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/level-');
buildSync({ stdin: { contents: "export { levelAsk, levelOf, raked } from './draft/roads-ground'; export { Files, Line } from './draft/roads-net'; export { hold, shelves } from './draft/hold'; export { Field } from './draft/roads-field';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { levelAsk, levelOf, raked, Line, Files, hold, shelves, Field } = await import(dir + '/b.mjs'), n = 128;
const way = (p, half) => ({ line: new Line(p), half, cls: half > 4 ? 'secondary' : 'residential', kerbed: true, town: true, out: [0, 0], knots: [] });
const lay = async (ways, y, houses) => {
  const land = (cell) => { const h = new Float32Array(n * n), half = n * cell / 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = y((i + 0.5) * cell - half, (j + 0.5) * cell - half); return { h, n, cell, half }; };
  const { h } = await levelOf(levelAsk(ways, [], [land(1), land(4)], houses, [], 1, true));
  return (x, z) => h[Math.floor(z + 64) * n + Math.floor(x + 64)];
}, xs = Array.from({ length: 81 }, (_, i) => i - 40), most = (f) => Math.max(...xs.map(f));
const out = {}, slope = (x, z) => z * 0.17;
// a house twelve steps deep on a slope, its front where the pavement ends: the ground under the street and its pavement is as it is without the house
const street = [way([-60, 0, 60, 0], 4)], front = [[[-6, 7.4, 6, 7.4, 6, 19, -6, 19]]], alone = await lay(street, slope, []), housed = await lay(street, slope, front);
out.under = most((x) => Math.max(...[-4, -2, 0, 2, 4, 5].map((z) => Math.abs(housed(x, z + 0.5) - alone(x, z + 0.5)))));
out.against = most((x) => housed(x, 8.5) - housed(x, 6.5)); out.shelf = Math.abs(housed(0, 17.5) - housed(0, 10.5)); out.was = Math.abs(alone(0, 17.5) - alone(0, 10.5));
// a street, and three steps higher another that runs nine steps off and gives way to a broader one beside it
const both = await lay([way([-60, 0, 60, 0], 4.3), way([-60, 9, 60, 9], 3.6), way([-60, 10, 60, 10], 5)], (x, z) => (z > 4 ? Math.min(3, (z - 4) * 0.8) : 0), []);
out.heap = most((x) => both(x, 0.5));
// two broad ones side by side on an even slope go over into one another; on a bank they don't
const pair = [way([-60, -6, 60, -6], 6.5), way([-60, 6, 60, 6], 6.5)], step = (at) => Math.max(...Array.from({ length: 16 }, (_, i) => at(0.5, i - 7.5) - at(0.5, i - 8.5)));
out.even = step(await lay(pair, (x, z) => z * 0.18, [])); out.bank = step(await lay(pair, (x, z) => (z > 0 ? 4 : 0), []));
// a street along a quay with houses on its other hand: the bed of the river, seven metres down, does not draw the ground between down to it
{
  const bed = (x, z) => (z > 6 ? -7 : 0), land = (cell) => ({ h: Float32Array.from({ length: n * n }, (_, o) => bed(0, (Math.floor(o / n) + 0.5) * cell - (n * cell) / 2)), n, cell, half: (n * cell) / 2 });
  const row = Array.from({ length: 8 }, (_, i) => [[-60 + i * 15, -14, -46 + i * 15, -14, -46 + i * 15, -4, -60 + i * 15, -4]]), wet = Uint8Array.from({ length: n * n }, (_, o) => (Math.floor(o / n) - 63.5 > 6 ? 1 : 0));
  const { h } = await levelOf(levelAsk([way([-60, -30, 60, -30], 3)], [], [land(1), land(4)], row, [], 1, false, wet));
  out.quay = Math.min(...xs.map((x) => h[64 * n + x + 64]));
  // ... nor a square whose outline reaches out over the water
  const back = row.map(([r]) => [r.map((v, i) => (i % 2 ? v - 44 : v))]), square = await levelOf(levelAsk([way([-60, -30, 60, -30], 3)], [], [land(1), land(4)], back, [[[-40, -20, 40, -20, 40, 9, -40, 9]]], 1, false, wet));
  out.square = Math.min(...xs.map((x) => square.h[(64 + 4) * n + x + 64])); out.laid = square.laid[60 * n + 64];
}
// paving goes over a hump and a low step like a board, and keeps its slope; what stands a bank higher has no say, and what is marked stays
{
  const land = { h: new Float32Array(n * n), n, cell: 1, half: 64 }, mine = new Uint8Array(n * n).fill(1), y = (i, j) => i * 0.1 + 0.08 * Math.sin(i * 1.3) * Math.sin(j * 1.1) + (j > 40 ? 0.4 : 0) + (j > 80 ? 3 : 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) land.h[j * n + i] = y(i, j);
  mine[20 * n + 20] = 2;
  const kept = land.h[20 * n + 20], at = (i, j) => land.h[j * n + i];
  raked(land, mine);
  const span = Array.from({ length: 60 }, (_, i) => i + 30);
  out.waves = Math.max(...span.map((i) => Math.abs(at(i, 24) - i * 0.1))); out.step = Math.max(...span.flatMap((i) => [36, 37, 38, 39, 40, 41, 42, 43].map((j) => at(i, j + 1) - at(i, j))));
  out.cliff = Math.min(...span.map((i) => at(i, 81) - at(i, 80))); out.kept = Math.abs(at(20, 20) - kept);
}
// a street slantwise across a steep slope, on a wall: how far the ground, told in squares, comes out before that wall's face above where it ends
const slant = [way([-45, -28, 45, 28], 4)], steep = (x, z) => (x * 0.53 - z * 0.85) * 0.8, raw = { h: new Float32Array(n * n), n, cell: 1, half: 64 };
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) raw.h[j * n + i] = steep(i - 63.5, j - 63.5);
const on = { ...raw, h: Float32Array.from((await levelOf(levelAsk(slant, [], [raw, { ...raw, cell: 4, half: 256 }], [], [], 1, true))).h) }, quads = [];
const walls = shelves({ lands: [on], map: {} }, slant, new Field(slant, []), { edges: new Files(16), ray: () => Infinity }, raw.h, true, []).filter((w) => !w.up);
hold(walls, 'FR', (q) => quads.push(q));
const height = (x, z) => { const u = x + 63.5, v = z + 63.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, H = on.h, o = j * n + i; return (H[o] * (1 - f) + H[o + 1] * f) * (1 - g) + (H[o + n] * (1 - f) + H[o + n + 1] * f) * g; };
out.walls = walls.length; out.teeth = 0;
const w = walls[0], mid = w.p.length >> 1;
for (let i = mid - 3; i < mid + 3; i++) for (let t = 0; t < 4; t += 0.05) {
  const [x, z] = [w.p[i][0] + w.out[i][0] * t, w.p[i][1] + w.out[i][1] * t];
  // the highest stone over this spot, or none: there the ground is to lie no higher than the hill below the wall
  let stone = -1e9;
  for (const q of quads) for (const [a, b, c] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-6) continue; const e = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, f = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (e > -1e-6 && f > -1e-6 && e + f < 1 + 1e-6) stone = Math.max(stone, e * a[1] + f * b[1] + (1 - e - f) * c[1]); }
  if (t > 1.3) out.teeth = Math.max(out.teeth, height(x, z) - Math.max(stone, w.far[i]));
}
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_level():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    print(out)
    assert out["under"] < 0.02 and out["against"] < 1 and out["shelf"] < 0.8 < out["was"]
    assert out["heap"] < 0.4
    assert out["walls"] == 1 and out["teeth"] < 0.25
    assert out["even"] < 0.7 and out["bank"] > 3
    assert out["quay"] > -0.05
    assert out["square"] > -0.05 and out["laid"] == 1  # (it sagged)
    assert out["waves"] < 0.02 and out["step"] < 0.15 and out["cliff"] > 2.8 and out["kept"] == 0
