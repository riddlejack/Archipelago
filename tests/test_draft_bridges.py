"""What kind of bridge a draft builds: by the map's words alone, and that each kind closes into a body that stands."""
import json
import pathlib
import shutil
import subprocess

import pytest

ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/bridges-');
buildSync({ stdin: { contents: "export { kindOf, raise } from './draft/bridges'; export { Line } from './draft/roads-net';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs' });
const { kindOf, raise, Line } = await import(dir + '/b.mjs');
const b = { length: 40, road: false, rail: false, wet: true, old: false, small: true }, as = (t, o) => kindOf(t, { ...b, ...o })?.as ?? null, kinds = {
  lucerne: as({ covered: 'yes', surface: 'wood', bridge: 'yes', 'bridge:structure': 'beam' }, { length: 200 }), vermont: as({ bridge: 'covered' }, { road: true }), station: as({ covered: 'yes', bridge: 'yes', 'bridge:material': 'steel' }, { wet: false }),
  named: as({ bridge: 'yes', surface: 'wood', 'bridge:name': 'West Arlington Covered Bridge' }, { road: true, wet: false }), street: as({ bridge: 'yes', name: 'Covered Bridge Road' }, { road: true }), rome: as({ start_date: '134', bridge: 'yes' }, { length: 120, old: true }), avignon: as({ material: 'stone', bridge: 'yes' }), aqueduct: as({ bridge: 'aqueduct', historic: 'aqueduct' }, { length: 270 }), planks: as({ surface: 'wood', bridge: 'yes' }), stone_rail: as({ material: 'stone', bridge: 'yes' }, { rail: true }),
  regensburg: as({ 'bridge:structure': 'humpback', bridge: 'yes' }, { length: 312 }), golden: as({ 'bridge:structure': 'suspension', bridge: 'yes' }, { length: 1900, road: true }), modern: as({ bridge: 'yes', surface: 'asphalt' }, { road: true }), steel_arch: as({ 'bridge:structure': 'arch', 'bridge:material': 'steel', bridge: 'yes' }, { length: 300, road: true, old: true }) };
// a deck 5 metres over a river 30 wide, its banks a metre under the road
const plot = { kit: { cc: 'FR' } }, line = new Line([-20, 0, 20, 0]), under = (x) => Math.abs(x) < 15 ? { low: -7, water: -5 } : { low: -1, water: null }, out = {};
for (const [name, k, way] of [['arches', { as: 'arches', span: 14, width: null, brick: false }, { half: 3 }], ['covered', { as: 'covered', span: 8.5, width: 3, brick: false }, null], ['barn', { as: 'covered', span: 30, width: null, brick: false }, { half: 2.6 }], ['timber', { as: 'timber', span: 8, width: null, brick: false }, null]]) {
  let n = 0, bad = 0, low = 0, high = 0, dark = 0;
  const span = { line, side: [3.6, 3.6], open: [false, false], road: { cls: 'residential' }, deck: () => 0, way, wet: true }, got = raise(k, span, plot, (p, water, stuff, tone, size = 0) => { n++; for (const c of p) { if (!c.every(Number.isFinite)) bad++; low = Math.min(low, c[1]); high = Math.max(high, c[1]); } if (!Number.isInteger(size) || size > 255 || !tone.every((v) => v >= 0 && v <= 255)) bad++; if (Math.max(...tone) < 40) dark++; }, under);
  out[name] = { n, bad, low, high, wide: got && got[0], dark };
}
const flat = raise({ as: 'arches', span: 14, width: null, brick: false }, { line, side: [3, 3], open: [false, false], road: { cls: 'residential' }, deck: () => 0, way: { half: 3 }, wet: true }, plot, () => 0, () => ({ low: -1.2, water: null }));
console.log(JSON.stringify({ kinds, out, flat }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").exists(), reason="needs node and the viewer's packages")
def test_bridges():
    r = subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr[-2000:]
    d = json.loads(r.stdout.splitlines()[-1])
    assert d["kinds"] == dict(lucerne="covered", vermont="covered", station=None, named="covered", street=None, rome="arches", avignon="arches", aqueduct="arches", planks="timber", stone_rail=None, regensburg="arches", golden=None, modern=None, steel_arch=None)
    for name, o in d["out"].items():
        assert o["n"] > 60 and not o["bad"] and o["wide"], (name, o)
        assert o["low"] <= -6.9 if name != "barn" else o["low"] < -.7, (name, o)  # its feet are in the bed (a barn's on its two banks)
    assert d["out"]["covered"]["high"] > 3.5 and d["out"]["barn"]["high"] > 5.5 and d["out"]["timber"]["high"] < 1.2
    assert d["out"]["covered"]["wide"] == 1.5 or d["out"]["covered"]["wide"] == 3.6
    assert d["flat"] is None  # no room for an arch: the slab stays
