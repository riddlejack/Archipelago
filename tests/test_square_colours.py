"""A wide square has the colour the satellite measured, and no lawn, shade or narrow yard has a say in it."""
import json
import pathlib
import shutil
import subprocess
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import paving
from photocopy.raster import Grid


def world(paint):
    g = Grid(100, 200)
    sat = np.full((200, 200, 3), .02)
    paint(sat)
    notes = []
    return SimpleNamespace(grids=[g], data={"sats": [sat]}, place={"cc": "NL"}, note=lambda *a: notes.append(a), notes=notes)


def test_a_wide_square_is_as_gray_as_it_was_seen():
    def paint(s):
        s[60:140, 60:140] = .14, .12, .10
        s[60:90, 60:140] = .05, .045, .04  # in the shade of the houses
        s[125:140, 60:140] = .05, .12, .03  # a lawn
    w = world(paint)
    paving.from_orbit(w, [shapely.box(-40, -40, 0, 40), shapely.box(0, -40, 40, 40), shapely.box(60, 60, 68, 90)])
    (square, colour), = w.data["seen_stone"]
    assert np.allclose(colour, (.14, .12, .10), atol=1e-3) and abs(square.area - 6400) < 200
    assert paving.town(w, paving.HABITS["NL"]) == w.data["town_stone"] and np.allclose(w.data["town_stone"], colour)
    assert w.notes


def test_a_green_or_a_dark_one_tells_nothing():
    for c in ((.05, .12, .03), (.03, .03, .03)):
        w = world(lambda s: s.__setitem__(slice(None), c))
        paving.from_orbit(w, [shapely.box(-40, -40, 40, 40)])
        assert not w.data["seen_stone"] and paving.town(w, paving.HABITS["NL"]) in paving.HABITS["NL"].tint


ROOT = pathlib.Path(__file__).parent.parent
RUN = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/orbit-');
buildSync({ stdin: { contents: "export { fromOrbit } from './draft/roads-kerbs';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { fromOrbit } = await import(dir + '/b.mjs');
// one square eighty metres wide, its north in the shade of houses and its south a lawn; another too narrow to be seen; and one whose colour is known
const half = 100, n = 200, go = (told) => {
  const own = new Uint16Array(n * n), rgb = new Float32Array(n * n * 3).fill(.02), solid = new Uint8Array(n * n), usual = [.27, .15, .11];
  for (let j = 60; j < 140; j++) for (let i = 60; i < 140; i++) { own[j * n + i] = 1; rgb.set(j < 85 ? [.05, .045, .04] : j < 125 ? [.14, .12, .1] : [.05, .12, .03], (j * n + i) * 3); }
  for (let j = 160; j < 190; j++) for (let i = 160; i < 168; i++) own[j * n + i] = 2;
  const open = [{ area: 6400, span: [0, 2], tint: usual, told }, { area: 240, span: [2, 3], tint: usual }], at = Array.from({ length: 3 }, () => [0, 0, 0, 0, 0, 5, ...usual]).flat();
  const town = fromOrbit(open, at, own, solid, half, n, { half, n, rgb });
  return { town, first: at.slice(6, 9), last: at.slice(24, 27) };
};
console.log(JSON.stringify([go(false), go(true)]));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_a_rough_draft_sees_the_same():
    free, told = json.loads(subprocess.run(["node", "--input-type=module", "-e", RUN, str(ROOT / "viewer")], cwd=ROOT / "viewer", capture_output=True, text=True, check=True).stdout)
    assert np.allclose(free["town"], (.14, .12, .10), atol=1e-3) and np.allclose(free["first"], free["town"])
    assert free["last"] == [.27, .15, .11] and told["first"] == [.27, .15, .11]
