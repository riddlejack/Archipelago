"""Lighthouses, Saint Mark's square and the cathedrals of Spain in a rough draft."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/famous-');
buildSync({ stdin: { contents: "export * from './draft/lighthouse'; export * from './draft/venice'; export * from './draft/spain'; export { Mesh } from './draft/houses-mesh';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', outfile: dir + '/b.mjs' });
const { lights, beacon, venetian, venice, spanish, spain, Mesh } = await import(dir + '/b.mjs');
const box = (x, z, q, eave, w = q, more = {}) => {
  const r = [x - q, z - w, x - q, z + w, x + q, z + w, x + q, z - w], edges = [0, 1, 2, 3].map((i) => { const a = [r[i * 2], r[i * 2 + 1]], b = [r[(i * 2 + 2) % 8], r[(i * 2 + 3) % 8]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { x: a[0], z: a[1], dx: (b[0] - a[0]) / L, dz: (b[1] - a[1]) / L, L, beside: -1e9, ga: 0, gb: 0, room: 9 }; });
  return { rings: [r], edges, x, z, area: 4 * q * w, base: 0, ground: 0, foot: -0.4, eave, rise: 0, roof: 'flat', hung: false, use: 'church', far: 0, way: [1, 0], facts: new Float32Array(72).fill(0.5), ...more };
};
const reach = (M) => { let low = 1e9, high = -1e9; for (let i = 1; i < M.P.n; i += 3) { low = Math.min(low, M.P.a[i]); high = Math.max(high, M.P.a[i]); } return [low, high, M.I.n / 3]; };
const sum = (M) => M.P.a.slice(0, M.P.n).every(Number.isFinite);
// a square like Venice's, once in Venice and once in Verona
const e = [0.9487, -0.3162], at = (u, v, q, eave, w = q, more = {}) => box(u * e[0] - v * e[1], u * e[1] + v * e[0], q, eave, w, more), square = () => [at(-5, 0, 20, 21, 12), at(0, 0, 4, 41), at(-82, 35, 6, 49), at(-82, 35, 5.8, 63, 5.8, { hung: true, foot: 56 }), at(-18, 68, 16, 25)];
const there = square(), own = there.map(() => ({ s: { props: {} } })), away = square(); venetian(there, own, 45.434567, 12.339907); venetian(away, own, 45.4386, 10.9928);
const raised = there.map((h) => { const M = new Mesh(); venice(M, h, h.venice); return [h.venice.is, ...reach(M), sum(M)]; });
// a nave with aisles in one piece round it, a sacristy beside it, and Palma's outline
const nave = box(0, 0, 30, 36, 9), round = box(0, 0, 42, 11, 14), wing = box(0, 45, 30, 9, 9), list = [nave, round, wing]; for (const h of list) h.gothic = {}; spanish(list, 'ES', 42.6, -5.56);
const W = new Mesh(); spain(W, wing, wing.spain);
const hall = [box(1, 3, 57, 35, 28)]; spanish(hall, 'ES', 39.5675, 2.6483); const P = new Mesh(); spain(P, hall[0], hall[0].spain);
const french = [box(0, 0, 30, 36, 9), box(0, 45, 30, 9, 9)]; spanish(french, 'FR', 48, 2);
const L = new Mesh(), house = box(0, 0, 8, 4.6); beacon(L, house, { x: 0, z: 0, high: 21, r: 2.4, alone: false, bands: false }, 4.6);
console.log(JSON.stringify({ raised, away: away.length === 5 && away.every((h) => !h.venice), wings: list.map((h) => h.spain?.is ?? null), wing: reach(W), palma: [hall[0].spain.is, ...reach(P), sum(P)], french: french.every((h) => !h.spain), light: reach(L), lights: typeof lights }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_famous():
    got = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    kinds = {k: (low, high, n, whole) for k, low, high, n, whole in got["raised"]}
    assert set(kinds) == {"basilica", "tower", "palace"} and got["away"]  # five pieces of the map are three buildings, and no other town has them
    assert 97 < kinds["tower"][1] < 100 and 40 < kinds["basilica"][1] < 46 and 23 < kinds["palace"][1] < 30
    assert all(n < 75000 and whole for _, _, n, whole in kinds.values())
    assert got["wings"] == [None, None, "wing"]  # what lies round the nave is its aisles
    assert 13 < got["wing"][1] < 16 and got["wing"][2] < 30000
    assert got["palma"][0] == "palma" and 60 < got["palma"][2] < 72 and got["palma"][3] < 70000 and got["palma"][4]
    assert got["french"] and got["light"][1] > 20
