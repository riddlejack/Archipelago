"""Stations of shared bicycles: which the map's are, and where the viewer stands them (its own code, run by node)."""

import json
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace as S

import pytest
import shapely

from photocopy import docks

VIEWER = Path(__file__).parent.parent / "viewer"


def _of(geom, **tags):
    return S(geom=geom, name="", props={"class": "bicycle_rental", "source_tags": list(tags.items())})


def test_stations_with_docks_and_nothing_else():
    box = shapely.affinity.rotate(shapely.box(0, 0, 16, 2), 30)
    near = [_of(shapely.Point(50, 0), bicycle_rental="docking_station", network="City Wheels", capacity="27"), _of(box, bicycle_rental="docking_station", brand="City Wheels"),
            _of(shapely.Point(51, 1), bicycle_rental="docking_station"),  # the same one twice
            _of(shapely.Point(90, 0), bicycle_rental="shop", shop="bicycle", network="x", capacity="9"), _of(shapely.Point(120, 0), bicycle_rental="dropoff_point", network="x", capacity="9"),
            _of(shapely.Point(150, 0)), _of(shapely.Point(9000, 0), bicycle_rental="docking_station")]
    w = S(data={"near": {"infrastructure": near}}, grids=[S(contains=lambda x, z, m: abs(x) < 512)])
    (x, _, first), (_, _, drawn) = docks.stations(w)
    assert x == 50 and first == dict(name="City Wheels", n=27)
    long, way = drawn["lies"]
    assert long == 16 and abs(way - 1.047) < .01 and "n" not in drawn, "as long as it is drawn, 60 degrees round from south to east"


RUN = """
import { createRequire } from 'node:module';
const [,, viewer, dir] = process.argv, { build } = createRequire(viewer + '/x.js')('esbuild');
globalThis.self = globalThis; globalThis.location = new URL('http://x/');
await build({ stdin: { contents: "export { stations, paintOf } from './docks';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/d.mjs',
  plugins: [{ name: 'no workers', setup(b) { b.onResolve({ filter: /[?]worker/ }, (a) => ({ path: a.path, namespace: 'worker' })); b.onLoad({ filter: /./, namespace: 'worker' }, () => ({ contents: 'export default class {}' })); } }] });
const { stations, paintOf } = await import(dir + '/d.mjs');
// a street of 100 m to the east with a parking lane on its right, and cars in it but for a hydrant's gap at 40 to 52 m
const line = { n: 101, step: 1, len: 100, x: Array.from({ length: 101 }, (_, i) => i), z: new Array(101).fill(0) }, road = { line, w: 10, walls: 12 };
const slots = Array.from({ length: 16 }, (_, i) => 5 + i * 6).filter((x) => x < 40 || x > 52).map((x) => ({ road, side: 1, how: 'park', len: 4.8, x, z: 4 }));
const run = (z, year = 2026, n = 27) => { const r = stations({ time: { utc: year + '-05-01T00:00:00Z' }, things: [['lamp', 1, 0, 1], ['docks', 70, 0, z, { name: 'Citi Bike', n }]] }, { beside: (x, z) => ({ road, side: z > 0 ? 1 : -1, s: x, d: Math.abs(z) }) }, slots);
  return r.list.map((q) => ({ n: q.n, by: q.by && { from: q.by.from, to: q.by.to, lane: q.by.lane, side: q.by.side }, gone: [...r.gone].map((s) => s.x) })); };
console.log(JSON.stringify({ lane: run(4), walk: run(7), many: run(4, 2026, 80), before: run(4, 2009), same: paintOf('Some Town Bikes').hue === paintOf('Some Town Bikes').hue }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_they_take_the_place_of_parked_cars_only_when_mapped_in_the_street(tmp_path):
    (tmp_path / "run.mjs").write_text(RUN)
    r = subprocess.run(["node", tmp_path / "run.mjs", VIEWER, tmp_path], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    got = json.loads(r.stdout)
    lane, walk, many = got["lane"][0], got["walk"][0], got["many"][0]
    assert lane["n"] == 27 and lane["by"]["lane"] and lane["by"]["from"] < 70 < lane["by"]["to"] and lane["gone"], "in the lane, round where it is mapped"
    assert all(lane["by"]["from"] - 3 < x < lane["by"]["to"] + 3 for x in lane["gone"])
    assert not walk["by"]["lane"] and not walk["gone"], "on the pavement, and every car may stay"
    assert many["n"] < 80 and many["by"]["from"] > 50, "no longer than the kerb between the hydrant and the corner has room for"
    assert got["before"] == [] and got["same"]
