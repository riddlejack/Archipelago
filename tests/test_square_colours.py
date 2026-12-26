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


GAPS = """
import { buildSync } from 'esbuild';
import { mkdtempSync } from 'fs';
const [viewer] = process.argv.slice(-1), dir = mkdtempSync('/tmp/gaps-');
buildSync({ stdin: { contents: "export { rest } from './draft/roads-rest';", resolveDir: viewer + '/src', loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: dir + '/b.mjs', logLevel: 'error' });
const { rest } = await import(dir + '/b.mjs');
const n = 80, go = (brick) => {
  const of = new Uint8Array(n * n).fill(4), y = { of, own: new Uint16Array(n * n).fill(1), solid: new Uint8Array(n * n), wet: null, tar: new Float32Array(n * n), half: 20, n };
  let got; rest({ p: [], runs: [] }, [], { rough: 0, foot: [[5, 1]], one: true, tint: [[.2, .1, .1]], setts: 5, brick }, 0, y, () => 0, () => 0, [], (t) => { got = t; });
  return got.of[40 * n + 40];
};
console.log(JSON.stringify([go([.16, .1, .08]), go(undefined)]));
"""


@pytest.mark.skipif(not shutil.which("node") or not (ROOT / "viewer/node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_no_tar_shows_between_the_bricks_of_holland():
    out = subprocess.run([shutil.which("node"), "--input-type=module", "-e", GAPS, "--", str(ROOT / "viewer")], capture_output=True, text=True, cwd=ROOT / "viewer")
    assert out.returncode == 0, out.stderr
    assert json.loads(out.stdout) == [12, 3]  # setts; old tar where blocks are cast


def test_holland_walks_on_bricks_but_not_where_none_were_seen():
    w = world(lambda s: None)
    w.data.update(near={}, mid={}, aged=True)
    w.frame = SimpleNamespace(lat=52.01, lon=4.36)
    h = paving.habit(w)
    assert h.setts == paving.BLOCKS and h.foot == ((paving.BLOCKS, 1),) and paving._hue(h, paving.BLOCKS) == h.brick
    w.data["seen_stone"] = [(shapely.box(-40, -40, 40, 40), (.135, .114, .092))]
    market, yard = shapely.box(-35, -35, 35, 35), shapely.box(60, 60, 80, 80)
    found = paving._unbricked(w, [(market, paving.BLOCKS), (yard, paving.BLOCKS)])
    assert [k for _, k in found] == [paving.SETTS, paving.BLOCKS]
    # and the brick street that comes to it does not go on over it
    w.data["manners"] = [(shapely.box(-60, -35, -35, 35), 0., 0., paving.BLOCKS, h.brick)]
    _, tint, _ = paving._stone(w)
    w.data.update(kerbs=np.zeros((0, 11), np.float32), kerb_runs=[])
    w.ground = [np.zeros((200, 200), np.float32)]
    paving.squares.lay(w, [], found, tint, .12, edge=(.2, .2, .2))
    P = w.data["squares"][0]
    at = lambda q: P[(P[:, 0] > q.bounds[0]) & (P[:, 0] < q.bounds[2]) & (P[:, 1] > q.bounds[1]) & (P[:, 1] < q.bounds[3])]
    own = lambda q: np.median(at(q.buffer(-3))[:, 5:9], 0)  # (inside the row of long stones between the two)
    assert np.allclose(own(market), (paving.SETTS, .135, .114, .092), atol=1e-3) and np.allclose(own(yard), (paving.BLOCKS, *h.brick), atol=1e-3)
    # nor if it is of bricks itself, only of other ones
    w.data["seen_stone"] = [(shapely.box(-40, -40, 40, 40), (.18, .11, .09))]
    w.data.pop("squares")
    paving.squares.lay(w, [], [(market, paving.BLOCKS)], paving._stone(w)[1], .12, edge=(.2, .2, .2))
    P = w.data["squares"][0]
    assert np.allclose(own(market), (paving.BLOCKS, .18, .11, .09), atol=1e-3)


def test_an_old_town_of_italy_is_floored_with_its_own_flags():
    """Venice lay in fans of small cubes, as Rome and Milan do: its squares are of gray trachyte, Lecce's of pale limestone, those under Etna of lava."""
    from types import SimpleNamespace as NS
    at = lambda lat, lon: paving.habit(NS(place={"cc": "IT"}, data={"near": {}}, frame=NS(lat=lat, lon=lon)))
    venice, lecce, catania, rome = at(45.434, 12.339), at(40.352, 18.17), at(37.5027, 15.0873), at(41.8986, 12.4769)
    assert all(h.hewn == h.setts == paving.STONE and h.foot == ((paving.STONE, 1),) for h in (venice, lecce, catania))
    assert catania.tint[0][0] < .12 < venice.tint[0][0] < .25 < lecce.tint[0][0]
    assert rome.hewn == paving.SETTS and paving.said_to_be("sett", venice) == paving.STONE


def test_dubrovnik_is_paved_with_the_limestone_it_stands_on():
    from types import SimpleNamespace as NS
    at = lambda cc, lat, lon: paving.habit(NS(place={"cc": cc}, data={"near": {}}, frame=NS(lat=lat, lon=lon))).tint
    assert at("HR", 42.6407, 18.1105) == ((.43, .405, .36),) and at("HR", 45.55, 18.69) != ((.43, .405, .36),)  # (Osijek lies in the plain)
