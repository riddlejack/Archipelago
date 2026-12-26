"""The deck of a bridge that a laser survey kept as ground is taken off it; a hill or a bank under a bridge stays."""
import json
import pathlib
import shutil
import subprocess
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import bridges
from photocopy.raster import Grid

VIEWER = pathlib.Path(__file__).parent.parent / "viewer"
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/unspanned-');
buildSync({ stdin: { contents: "export { unspanned } from './draft/bare';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { unspanned } = await import(dir + '/b.mjs');
const n = 300, half = 150, slope = (x) => .1 * x, go = (made, flags) => {
  const h = new Float32Array(n * n), land = { half, cell: 1, n, h };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = made(i + .5 - half, j + .5 - half);
  const was = h.slice(), set = unspanned(land, [{ kind: 2, p: [[0, -100, 0, 100]], props: { subtype: 'road', class: 'primary', road_flags: flags } }]);
  let off = 0, moved = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (Math.abs(j - half) < 60) off = Math.max(off, Math.abs(h[j * n + i] - slope(i + .5 - half))); if (h[j * n + i] !== was[j * n + i]) moved++; }
  return [set, moved, +off.toFixed(2)];
};
const bridge = [{ values: ['is_bridge'], between: [.1, .9] }], fin = (x) => slope(x) + (Math.abs(x - 2) < 5 ? 40 : 0);
console.log(JSON.stringify({ fin: go(fin, bridge), street: go(fin, null), hill: go((x) => slope(x) + 20 * Math.exp(-x * x / 600), bridge), bank: go((x) => (x > 3 ? 12 : 0), bridge) }));
"""


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_deck_is_no_ground():
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(VIEWER)], cwd=VIEWER, capture_output=True, text=True, check=True).stdout)
    assert out["fin"][1] > 1200 and out["fin"][2] < .3  # gone, and the slope goes on under it
    assert [out[k][1] for k in ("street", "hill", "bank")] == [0, 0, 0]


def finished(made, flags, cc="PT"):
    g, wide = Grid(150, 300), Grid(400, 100)
    way = SimpleNamespace(geom=shapely.LineString([(0, -100), (0, 100)]), props=dict(subtype="road", road_flags=flags))
    w = SimpleNamespace(grids=[g, wide], data={"near": {"segment": [way]}, "mid": {"segment": [way]}}, note=lambda *a: None, place={"cc": cc})
    w.ground = [np.asarray(made(*q.centres()), np.float32) for q in w.grids]
    was = w.ground[0].copy()
    return w, bridges.off_ground(w), was


def test_nor_in_a_finished_place():
    slope, bridge = lambda x: .1 * x, [dict(values=["is_bridge"], between=[.1, .9])]
    fin = lambda x, z: slope(x) + 40 * (np.abs(x - 2) < 5)
    w, much, was = finished(fin, bridge)
    x, z = w.grids[0].centres()
    under = (np.abs(z) < 60)
    assert much > 1200 and np.abs(w.ground[0] - slope(x))[under].max() < .3
    kept = w.data["decks_told"][0]
    assert np.allclose(kept[np.isfinite(kept)], was[np.isfinite(kept)]) and np.isfinite(kept[under & (np.abs(x - 2) < 4)]).all()  # so high the deck lies
    for made, flags in ((fin, None), (lambda x, z: slope(x) + 20 * np.exp(-x * x / 600), bridge), (lambda x, z: 12. * (x > 3), bridge), (lambda x, z: 6. * (np.abs(x) < 5), bridge)):
        w, much, was = finished(made, flags)
        assert not much and (w.ground[0] == was).all()
    w, much, was = finished(fin, bridge, "US")  # there bridges are taken out of the survey: a bank with walls
    assert not much and (w.ground[0] == was).all()
